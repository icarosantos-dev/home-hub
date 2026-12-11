import { mutationSchema, SYNC_TABLES, type Mutation } from '../../../shared/schemas/sync';
import type { SyncRow } from './read-changes';
import {
  BUMP_COUNTER_BY_DELETED_ITEMS_SQL,
  BUMP_COUNTER_SQL,
  DELETE_ITEM_SQL,
  DELETE_LIST_ITEMS_SQL,
  DELETE_LIST_SQL,
  DELETE_TRANSACTION_SQL,
  READ_CURRENT_SQL,
  READ_EPOCH_SQL,
  READ_LIST_OWNERS_SQL,
  READ_MEMBERS_SQL,
  UPSERT_ACCOUNT_SQL,
  UPSERT_CARD_SQL,
  UPSERT_CATEGORY_SQL,
  UPSERT_TAG_SQL,
  UPSERT_TRANSACTION_SQL,
  UPSERT_ITEM_SQL,
  UPSERT_LIST_SQL,
} from './tables';

type SyncTable = (typeof SYNC_TABLES)[number];

/** Who is writing: always taken from the session, never from the request body (SEG-06). */
export interface Actor {
  householdId: string;
  userId: string;
}

/** Answer for one mutation of POST /api/sync (docs/05). */
export type MutationResult =
  | { id: string; status: 'applied' }
  | { id: string; status: 'ignored'; current: SyncRow | null }
  | { id: string; status: 'rejected'; error: { code: string }; current: SyncRow | null };

/** Whole answer of POST /api/sync. */
export interface ApplyOutcome {
  results: MutationResult[];
  epoch: string;
}

type Verdict =
  | { kind: 'write' }
  | { kind: 'applied' }
  | { kind: 'ignored' }
  | { kind: 'rejected'; code: string };

interface Target {
  table: SyncTable;
  recordId: string;
}

interface Plan {
  mutationId: string;
  target: Target | null;
  verdict: Verdict;
  statements: D1PreparedStatement[];
  /** Index, inside `statements`, of the one whose changed-row count tells applied from ignored. */
  keyIndex: number;
  current: SyncRow | null;
  /** True for an upsert whose references are checked by its SQL, so that writing nothing means a refusal. */
  checksReferences?: boolean;
}

interface ListState {
  ownedByHousehold: boolean;
  deleted: boolean;
  fixed: boolean;
}

interface References {
  epoch: string;
  lists: Map<string, ListState>;
  members: Set<string>;
}

interface Parsed {
  raw: unknown;
  mutationId: string;
  mutation: Mutation | null;
}

const REFERENCE_NOT_FOUND = 'REFERENCE_NOT_FOUND';
const VALIDATION_ERROR = 'VALIDATION_ERROR';
const WRITE_FAILED = 'WRITE_FAILED';
const MAX_TARGET_ID_LENGTH = 64;

/** Whether a value names one of the synced tables. */
function isSyncTable(value: unknown): value is SyncTable {
  return SYNC_TABLES.some((table) => table === value);
}

/** Which record a raw mutation is about, if it can be told without trusting the rest of its shape. */
function targetOf(raw: unknown): Target | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { table, record, recordId } = raw as Record<string, unknown>;
  const fromRecord =
    typeof record === 'object' && record !== null ? (record as Record<string, unknown>).id : null;
  const candidate = typeof recordId === 'string' ? recordId : fromRecord;
  if (!isSyncTable(table) || typeof candidate !== 'string') return null;
  return candidate.length > MAX_TARGET_ID_LENGTH ? null : { table, recordId: candidate };
}

/** Validates one raw mutation; an invalid one is kept (with its id) so it can be rejected alone. */
function parseOne(raw: unknown): Parsed {
  const mutationId = (raw as { id: string }).id;
  const result = mutationSchema.safeParse(raw);
  return { raw, mutationId, mutation: result.success ? result.data : null };
}

/** Normalizes a client timestamp to the stored format and never lets it be later than the server clock. */
function clampToNow(timestamp: string, now: Date): string {
  const time = Math.min(new Date(timestamp).getTime(), now.getTime());
  return new Date(time).toISOString();
}

/** List ids and member ids a batch points to, so they can be read together in one query each. */
function referencedIds(parsed: Parsed[]): { listIds: string[]; memberIds: string[] } {
  const listIds = new Set<string>();
  const memberIds = new Set<string>();
  for (const { mutation } of parsed) {
    if (mutation === null) continue;
    if (mutation.table === 'shopping_lists') {
      listIds.add(mutation.op === 'upsert' ? mutation.record.id : mutation.recordId);
    } else if (mutation.table === 'shopping_items' && mutation.op === 'upsert') {
      listIds.add(mutation.record.list_id);
      if (mutation.record.checked_by !== null) memberIds.add(mutation.record.checked_by);
    }
  }
  return { listIds: [...listIds], memberIds: [...memberIds] };
}

/** Reads the epoch, who owns the lists the batch cites and which cited members belong to the household. */
async function readReferences(db: D1Database, actor: Actor, parsed: Parsed[]): Promise<References> {
  const { listIds, memberIds } = referencedIds(parsed);
  const [epochResult, listsResult, membersResult] = await db.batch([
    db.prepare(READ_EPOCH_SQL).bind(actor.householdId),
    db.prepare(READ_LIST_OWNERS_SQL).bind(JSON.stringify(listIds)),
    db.prepare(READ_MEMBERS_SQL).bind(actor.householdId, JSON.stringify(memberIds)),
  ]);
  const lists = new Map<string, ListState>();
  for (const row of (listsResult?.results ?? []) as {
    id: string;
    household_id: string;
    kind: string;
    deleted_at: string | null;
  }[]) {
    lists.set(row.id, {
      ownedByHousehold: row.household_id === actor.householdId,
      deleted: row.deleted_at !== null,
      fixed: row.kind === 'fixed',
    });
  }
  const members = new Set((membersResult?.results as { id: string }[]).map((row) => row.id));
  return { epoch: (epochResult?.results[0] as { epoch: string }).epoch, lists, members };
}

/** The two statements every write starts with: bump the counter, then write with the new number. */
function bump(db: D1Database, actor: Actor): D1PreparedStatement {
  return db.prepare(BUMP_COUNTER_SQL).bind(actor.householdId);
}

/** Statements of a list upsert. */
function listUpsertStatements(
  db: D1Database,
  actor: Actor,
  mutation: Extract<Mutation, { table: 'shopping_lists'; op: 'upsert' }>,
  now: Date,
): D1PreparedStatement[] {
  const { record } = mutation;
  return [
    bump(db, actor),
    db
      .prepare(UPSERT_LIST_SQL)
      .bind(
        record.id,
        actor.householdId,
        actor.userId,
        new Date(record.created_at).toISOString(),
        now.toISOString(),
        actor.householdId,
        actor.userId,
        clampToNow(record.client_updated_at, now),
        record.name,
        record.kind,
        record.fixed_key,
        actor.householdId,
      ),
  ];
}

/** Statements of an item upsert. */
function itemUpsertStatements(
  db: D1Database,
  actor: Actor,
  mutation: Extract<Mutation, { table: 'shopping_items'; op: 'upsert' }>,
  now: Date,
): D1PreparedStatement[] {
  const { record } = mutation;
  return [
    bump(db, actor),
    db
      .prepare(UPSERT_ITEM_SQL)
      .bind(
        record.id,
        actor.householdId,
        actor.userId,
        new Date(record.created_at).toISOString(),
        now.toISOString(),
        actor.householdId,
        actor.userId,
        clampToNow(record.client_updated_at, now),
        record.list_id,
        record.name,
        record.name_key,
        record.quantity,
        record.unit,
        record.note,
        record.checked_at,
        record.checked_by,
        record.cleared_at,
        record.list_id,
        actor.householdId,
        record.checked_by,
        record.checked_by,
        actor.householdId,
        actor.householdId,
      ),
  ];
}

/** Statements of an account upsert. */
function accountUpsertStatements(
  db: D1Database,
  actor: Actor,
  mutation: Extract<Mutation, { table: 'accounts'; op: 'upsert' }>,
  now: Date,
): D1PreparedStatement[] {
  const { record } = mutation;
  return [
    bump(db, actor),
    db
      .prepare(UPSERT_ACCOUNT_SQL)
      .bind(
        record.id,
        actor.householdId,
        actor.userId,
        new Date(record.created_at).toISOString(),
        now.toISOString(),
        actor.householdId,
        actor.userId,
        clampToNow(record.client_updated_at, now),
        record.name,
        record.type,
        record.opening_balance_cents,
        record.opening_date,
        record.color,
        record.sort_order,
        record.archived_at,
        actor.householdId,
      ),
  ];
}

/** Statements of a category upsert. */
function categoryUpsertStatements(
  db: D1Database,
  actor: Actor,
  mutation: Extract<Mutation, { table: 'categories'; op: 'upsert' }>,
  now: Date,
): D1PreparedStatement[] {
  const { record } = mutation;
  return [
    bump(db, actor),
    db
      .prepare(UPSERT_CATEGORY_SQL)
      .bind(
        record.id,
        actor.householdId,
        actor.userId,
        new Date(record.created_at).toISOString(),
        now.toISOString(),
        actor.householdId,
        actor.userId,
        clampToNow(record.client_updated_at, now),
        record.name,
        record.kind,
        record.icon,
        record.color,
        record.sort_order,
        record.archived_at,
        actor.householdId,
      ),
  ];
}

/** Statements of a tag upsert. */
function tagUpsertStatements(
  db: D1Database,
  actor: Actor,
  mutation: Extract<Mutation, { table: 'tags'; op: 'upsert' }>,
  now: Date,
): D1PreparedStatement[] {
  const { record } = mutation;
  return [
    bump(db, actor),
    db
      .prepare(UPSERT_TAG_SQL)
      .bind(
        record.id,
        actor.householdId,
        actor.userId,
        new Date(record.created_at).toISOString(),
        now.toISOString(),
        actor.householdId,
        actor.userId,
        clampToNow(record.client_updated_at, now),
        record.name,
        record.name_key,
        record.color,
        record.archived_at,
        actor.householdId,
      ),
  ];
}

/** Statements of a card upsert; the payment account is checked inside the SQL itself (SEG-06). */
function cardUpsertStatements(
  db: D1Database,
  actor: Actor,
  mutation: Extract<Mutation, { table: 'credit_cards'; op: 'upsert' }>,
  now: Date,
): D1PreparedStatement[] {
  const { record } = mutation;
  const { householdId, userId } = actor;
  return [
    bump(db, actor),
    db
      .prepare(UPSERT_CARD_SQL)
      .bind(
        record.id,
        householdId,
        userId,
        new Date(record.created_at).toISOString(),
        now.toISOString(),
        householdId,
        userId,
        clampToNow(record.client_updated_at, now),
        record.name,
        record.closing_day,
        record.due_day,
        record.payment_account_id,
        record.limit_cents,
        record.color,
        record.sort_order,
        record.archived_at,
        record.payment_account_id,
        householdId,
        householdId,
      ),
  ];
}

/** Statements of a transaction upsert; the ids it points to are checked inside the SQL itself (SEG-06). */
function transactionUpsertStatements(
  db: D1Database,
  actor: Actor,
  mutation: Extract<Mutation, { table: 'transactions'; op: 'upsert' }>,
  now: Date,
): D1PreparedStatement[] {
  const { record } = mutation;
  const { householdId, userId } = actor;
  return [
    bump(db, actor),
    db
      .prepare(UPSERT_TRANSACTION_SQL)
      .bind(
        record.id,
        householdId,
        userId,
        new Date(record.created_at).toISOString(),
        now.toISOString(),
        householdId,
        userId,
        clampToNow(record.client_updated_at, now),
        record.kind,
        record.amount_cents,
        record.reported_balance_cents,
        record.date,
        record.account_id,
        record.to_account_id,
        record.card_id,
        record.invoice_month,
        record.invoice_corrected,
        record.category_id,
        record.tag_ids,
        record.member_id,
        record.description,
        record.notes,
        record.status,
        record.account_id,
        householdId,
        record.to_account_id,
        record.to_account_id,
        householdId,
        record.card_id,
        record.card_id,
        householdId,
        record.category_id,
        record.category_id,
        householdId,
        record.kind,
        record.member_id,
        householdId,
        record.tag_ids,
        householdId,
        householdId,
      ),
  ];
}

/** Statements of a delete: for a list also its items, each with its own sequence number. */
function deleteStatements(
  db: D1Database,
  actor: Actor,
  mutation: Extract<Mutation, { op: 'delete' }>,
  now: Date,
): D1PreparedStatement[] {
  const deletedAt = now.toISOString();
  const common = [
    deletedAt,
    deletedAt,
    actor.userId,
    actor.householdId,
    mutation.recordId,
    actor.householdId,
  ];
  if (mutation.table === 'shopping_items') {
    return [bump(db, actor), db.prepare(DELETE_ITEM_SQL).bind(...common)];
  }
  if (mutation.table === 'transactions') {
    return [bump(db, actor), db.prepare(DELETE_TRANSACTION_SQL).bind(...common)];
  }
  const { householdId } = actor;
  return [
    bump(db, actor),
    db.prepare(DELETE_LIST_SQL).bind(...common),
    db
      .prepare(DELETE_LIST_ITEMS_SQL)
      .bind(
        deletedAt,
        deletedAt,
        actor.userId,
        householdId,
        mutation.recordId,
        householdId,
        mutation.recordId,
        householdId,
        deletedAt,
      ),
    db
      .prepare(BUMP_COUNTER_BY_DELETED_ITEMS_SQL)
      .bind(mutation.recordId, householdId, deletedAt, householdId, householdId),
  ];
}

/** Records what a list upsert or delete does to the lists the later mutations of the batch may cite. */
function trackLists(references: References, mutation: Mutation): void {
  if (mutation.table !== 'shopping_lists') return;
  if (mutation.op === 'upsert') {
    if (!references.lists.has(mutation.record.id)) {
      references.lists.set(mutation.record.id, {
        ownedByHousehold: true,
        deleted: false,
        fixed: mutation.record.kind === 'fixed',
      });
    }
    return;
  }
  const state = references.lists.get(mutation.recordId);
  if (state?.ownedByHousehold && !state.fixed) state.deleted = true;
}

/** Decides what an item upsert may do given its list and the member who checked it. */
function judgeItemUpsert(
  record: { list_id: string; checked_by: string | null },
  references: References,
): Verdict {
  const list = references.lists.get(record.list_id);
  if (list === undefined || !list.ownedByHousehold) {
    return { kind: 'rejected', code: REFERENCE_NOT_FOUND };
  }
  if (record.checked_by !== null && !references.members.has(record.checked_by)) {
    return { kind: 'rejected', code: REFERENCE_NOT_FOUND };
  }
  return list.deleted ? { kind: 'ignored' } : { kind: 'write' };
}

/** Tables whose records are put away and never deleted (FIN-01, FIN-06, FIN-07, FIN-11). */
const ARCHIVE_ONLY_TABLES: ReadonlySet<SyncTable> = new Set<SyncTable>([
  'accounts',
  'categories',
  'credit_cards',
  'tags',
]);

/**
 * Fills a plan for a delete. A record that is only archived is answered as `ignored`: `rejected` would put it in
 * "Não enviadas" and block the logout.
 */
function planDelete(
  db: D1Database,
  actor: Actor,
  mutation: Extract<Mutation, { op: 'delete' }>,
  plan: Plan,
  now: Date,
): void {
  if (ARCHIVE_ONLY_TABLES.has(mutation.table)) plan.verdict = { kind: 'ignored' };
  else plan.statements = deleteStatements(db, actor, mutation, now);
}

/** Builds what to do for one mutation: a verdict and, when it will be written, its statements. */
function planOne(
  db: D1Database,
  actor: Actor,
  parsed: Parsed,
  references: References,
  now: Date,
): Plan {
  const { mutation, mutationId, raw } = parsed;
  const plan: Plan = {
    mutationId,
    target: targetOf(raw),
    verdict: { kind: 'write' },
    statements: [],
    keyIndex: 1,
    current: null,
  };
  if (mutation === null) {
    plan.verdict = { kind: 'rejected', code: VALIDATION_ERROR };
    return plan;
  }
  if (mutation.op === 'delete') {
    planDelete(db, actor, mutation, plan, now);
  } else if (mutation.table === 'shopping_lists') {
    plan.statements = listUpsertStatements(db, actor, mutation, now);
  } else if (mutation.table === 'accounts') {
    plan.statements = accountUpsertStatements(db, actor, mutation, now);
  } else if (mutation.table === 'categories') {
    plan.statements = categoryUpsertStatements(db, actor, mutation, now);
  } else if (mutation.table === 'tags') {
    plan.statements = tagUpsertStatements(db, actor, mutation, now);
  } else if (mutation.table === 'credit_cards') {
    plan.statements = cardUpsertStatements(db, actor, mutation, now);
    plan.checksReferences = true;
  } else if (mutation.table === 'transactions') {
    plan.statements = transactionUpsertStatements(db, actor, mutation, now);
    plan.checksReferences = true;
  } else {
    plan.verdict = judgeItemUpsert(mutation.record, references);
    if (plan.verdict.kind === 'write') {
      plan.statements = itemUpsertStatements(db, actor, mutation, now);
    }
  }
  trackLists(references, mutation);
  return plan;
}

/** Sets applied or ignored from the number of rows the key statement changed. */
function settle(plan: Plan, changes: number): void {
  plan.verdict = changes > 0 ? { kind: 'applied' } : { kind: 'ignored' };
}

/** Writes each mutation alone, so one that fails in the database is rejected without losing the others. */
async function writeOneByOne(db: D1Database, writing: Plan[]): Promise<void> {
  for (const plan of writing) {
    try {
      const results = await db.batch(plan.statements);
      settle(plan, results[plan.keyIndex]?.meta.changes ?? 0);
    } catch {
      plan.verdict = { kind: 'rejected', code: WRITE_FAILED };
    }
  }
}

/** Writes every plan in one batch (one transaction); if the batch fails, falls back to one by one. */
async function writeAll(db: D1Database, plans: Plan[]): Promise<void> {
  const writing = plans.filter((plan) => plan.verdict.kind === 'write');
  if (writing.length === 0) return;
  try {
    const results = await db.batch(writing.flatMap((plan) => plan.statements));
    let offset = 0;
    for (const plan of writing) {
      settle(plan, results[offset + plan.keyIndex]?.meta.changes ?? 0);
      offset += plan.statements.length;
    }
  } catch {
    await writeOneByOne(db, writing);
  }
}

/** Adds the server's version of the record to every mutation that was not applied (one read per table). */
async function attachCurrent(db: D1Database, actor: Actor, plans: Plan[]): Promise<void> {
  const notApplied = plans.filter(
    (plan) => plan.target !== null && plan.verdict.kind !== 'applied',
  );
  for (const table of SYNC_TABLES) {
    const wanted = notApplied.filter((plan) => plan.target?.table === table);
    if (wanted.length === 0) continue;
    const ids = wanted.map((plan) => (plan.target as Target).recordId);
    const found = await db
      .prepare(READ_CURRENT_SQL[table])
      .bind(actor.householdId, JSON.stringify(ids))
      .all<SyncRow>();
    const byId = new Map(found.results.map((row) => [row.id, row]));
    for (const plan of wanted) plan.current = byId.get((plan.target as Target).recordId) ?? null;
  }
}

/**
 * A transaction the server neither wrote nor has was refused by the checks of its SQL: an account, a category or a
 * member that is not the household's. It is answered as rejected, with no hint of what exists elsewhere (SEG-06).
 */
function refuseUnresolvedReferences(plans: Plan[]): void {
  for (const plan of plans) {
    if (plan.checksReferences && plan.verdict.kind === 'ignored' && plan.current === null) {
      plan.verdict = { kind: 'rejected', code: REFERENCE_NOT_FOUND };
    }
  }
}

/** The answer for one plan. */
function toResult(plan: Plan): MutationResult {
  const { mutationId: id, verdict, current } = plan;
  if (verdict.kind === 'rejected') {
    return { id, status: 'rejected', error: { code: verdict.code }, current };
  }
  if (verdict.kind === 'ignored') return { id, status: 'ignored', current };
  return { id, status: 'applied' };
}

/**
 * Applies a batch of client mutations for one household (SYNC-01): validates each one alone, checks the ids it
 * points to, writes everything in one transaction (or one by one if that fails) and answers every mutation.
 * Costs about 4 D1 queries for a clean batch of 10, far below the 50 of the free plan.
 */
export async function applyMutations(
  db: D1Database,
  actor: Actor,
  rawMutations: unknown[],
  now: Date,
): Promise<ApplyOutcome> {
  const parsed = rawMutations.map(parseOne);
  const references = await readReferences(db, actor, parsed);
  // Each mutation sees the server clock one millisecond later than the previous one, so a phone whose clock is
  // ahead (every time clamped to "now") still keeps its edits of one record in order inside a batch.
  const plans = parsed.map((item, position) =>
    planOne(db, actor, item, references, new Date(now.getTime() + position)),
  );
  await writeAll(db, plans);
  await attachCurrent(db, actor, plans);
  refuseUnresolvedReferences(plans);
  return { results: plans.map(toResult), epoch: references.epoch };
}
