import { SYNC_TABLES } from '../../shared/schemas/sync';
import type {
  ChangesPage,
  MutationResult,
  PullOutcome,
  PushMutation,
  PushOutcome,
  ServerRow,
} from '../lib/api/sync';

type Table = (typeof SYNC_TABLES)[number];

/** Columns the Worker writes only when a row is created, so an update keeps what the row had (FIN-14). */
const WRITE_ONCE_COLUMNS = ['installment_group_id', 'installment_number', 'installment_count'];

/** The write-once columns a stored row has, to lay over an update of it. */
function writeOnceColumnsOf(existing: ServerRow | undefined): Record<string, unknown> {
  if (existing === undefined) return {};
  const stored = existing as unknown as Record<string, unknown>;
  return Object.fromEntries(
    WRITE_ONCE_COLUMNS.filter((column) => column in stored).map((column) => [
      column,
      stored[column],
    ]),
  );
}

/** Whether an update would take an installment off its card, which the Worker does not write (FIN-14). */
function leavesItsCard(existing: ServerRow, record: Record<string, unknown>): boolean {
  const stored = existing as unknown as Record<string, unknown>;
  return (stored.installment_group_id ?? null) !== null && (record.card_id ?? null) === null;
}

/** Whether an update would make a confirmed transaction planned again, which the Worker does not write (FIN-17). */
function undoesAPayment(existing: ServerRow, record: Record<string, unknown>): boolean {
  const stored = existing as unknown as Record<string, unknown>;
  return stored.status === 'confirmed' && record.status === 'planned';
}

/** Whether an update confirms a transaction still planned, which the Worker writes whatever the clocks say (FIN-18). */
function confirmsAPlannedOne(existing: ServerRow, record: Record<string, unknown>): boolean {
  const stored = existing as unknown as Record<string, unknown>;
  return stored.status === 'planned' && (record.confirmed_at ?? null) !== null;
}

/**
 * A small stand-in for the Worker's /api/sync, with the same rules that matter to the client: a counter, an epoch,
 * "the most recent edit wins", deletes that are final, and pages cut by sequence number. It lets tests play
 * several devices, a dropped network, 429/503 answers, a restore and an old app (docs/12).
 */
export class FakeSyncServer {
  epoch = 'epoca-1';
  counter = 0;
  pageSize = 200;
  online = true;
  /** Answers to give, in order, instead of working (e.g. 503, 429, 500). */
  failures: number[] = [];
  /** Answer 401 to everything while true. */
  signedOut = false;
  /** Record ids whose write fails in the database: answered as rejected WRITE_FAILED, nothing applied. */
  readonly failingWrites = new Set<string>();
  /** Answer 426 to everything while true. */
  outdated = false;
  readonly rows = Object.fromEntries(
    SYNC_TABLES.map((table) => [table, new Map<string, ServerRow>()]),
  ) as Record<Table, Map<string, ServerRow>>;
  readonly posts: PushMutation[][] = [];
  readonly gets: number[] = [];

  /** The two calls the sync engine makes, bound to this server. */
  api = {
    getSync: (since: number) => Promise.resolve(this.handleGet(since)),
    postSync: (mutations: PushMutation[]) => Promise.resolve(this.handlePush(mutations)),
  };

  /** Simulates a restore from a backup: a new epoch and a counter that went back. */
  restore(counter: number): void {
    this.epoch = `epoca-${this.epoch}-restaurada`;
    this.counter = counter;
  }

  /** What another device would do: sends mutations straight to the server. */
  applyFromOtherDevice(mutations: PushMutation[]): MutationResult[] {
    return this.apply(mutations);
  }

  /** The row the server holds for a record, or undefined. */
  row(table: Table, id: string): ServerRow | undefined {
    return this.rows[table].get(id);
  }

  /** The failure to give instead of a real answer, if any. */
  private pendingFailure():
    { kind: 'offline'; status?: number } | { kind: 'unauthorized' } | { kind: 'outdated' } | null {
    if (!this.online) return { kind: 'offline' };
    if (this.signedOut) return { kind: 'unauthorized' };
    if (this.outdated) return { kind: 'outdated' };
    const status = this.failures.shift();
    return status === undefined ? null : { kind: 'offline', status };
  }

  /** GET /api/sync. */
  private handleGet(since: number): PullOutcome {
    this.gets.push(since);
    const failure = this.pendingFailure();
    if (failure !== null) return failure;
    if (since > this.counter) return { kind: 'resync' };
    const all = SYNC_TABLES.flatMap((table) =>
      [...this.rows[table].values()].map((row) => ({ table, row })),
    )
      .filter(({ row }) => row.server_seq > since)
      .sort((a, b) => a.row.server_seq - b.row.server_seq);
    const page = all.slice(0, this.pageSize);
    const hasMore = all.length > page.length;
    const changes = Object.fromEntries(SYNC_TABLES.map((table) => [table, [] as ServerRow[]]));
    for (const { table, row } of page) changes[table]?.push(structuredClone(row));
    const cursor = hasMore ? (page.at(-1)?.row.server_seq as number) : this.counter;
    const body: ChangesPage = { cursor, epoch: this.epoch, changes, hasMore };
    return { kind: 'ok', page: body };
  }

  /** POST /api/sync. */
  private handlePush(mutations: PushMutation[]): PushOutcome {
    this.posts.push(structuredClone(mutations));
    const failure = this.pendingFailure();
    if (failure !== null) return failure;
    return { kind: 'ok', results: this.apply(mutations), epoch: this.epoch };
  }

  /** Applies mutations with the server's rules. */
  private apply(mutations: PushMutation[]): MutationResult[] {
    return mutations.map((mutation) => {
      const rows = this.rows[mutation.table];
      const recordId = mutation.recordId ?? (mutation.record?.id as string);
      const existing = rows.get(recordId);
      if (this.failingWrites.has(recordId)) {
        return {
          id: mutation.id,
          status: 'rejected',
          error: { code: 'WRITE_FAILED' },
          current: existing === undefined ? null : structuredClone(existing),
        };
      }
      /** The answer for a mutation the server leaves as it was. */
      const ignored = (): MutationResult => ({
        id: mutation.id,
        status: 'ignored',
        current: existing === undefined ? null : structuredClone(existing),
      });
      if (mutation.op === 'delete') {
        if (existing === undefined || existing.deleted_at) return ignored();
        this.counter += 1;
        rows.set(recordId, { ...existing, deleted_at: 'deleted', server_seq: this.counter });
        return { id: mutation.id, status: 'applied' };
      }
      const record = mutation.record as Record<string, unknown>;
      const stale =
        existing !== undefined &&
        (Boolean(existing.deleted_at) ||
          (!confirmsAPlannedOne(existing, record) &&
            (record.client_updated_at as string) <= (existing.client_updated_at as string)) ||
          leavesItsCard(existing, record) ||
          undoesAPayment(existing, record));
      if (stale) return ignored();
      this.counter += 1;
      rows.set(recordId, {
        ...structuredClone(record),
        ...writeOnceColumnsOf(existing),
        id: recordId,
        household_id: 'h1',
        deleted_at: null,
        server_seq: this.counter,
      } as unknown as ServerRow);
      return { id: mutation.id, status: 'applied' };
    });
  }
}
