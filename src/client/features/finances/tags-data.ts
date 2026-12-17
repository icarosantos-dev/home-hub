import { cleanName } from '../../../shared/names';
import { parseTagIds, tagId, tagKey, type Tag } from '../../../shared/tags';
import { db, type HomeHubDatabase } from '../../lib/db/database';
import { saveRecord } from '../../lib/db/outbox';
import { editedSinceTheRule } from './recurring-data';

/** What the form of a tag saves (FIN-07). */
export type TagDraft = Pick<Tag, 'name' | 'color'>;

/** Puts a tag away: it leaves the suggestions and the reports, and what cites it keeps citing it (FIN-07). */
export async function archiveTag(
  id: string,
  now: Date,
  database: HomeHubDatabase = db,
): Promise<void> {
  await saveRecord('tags', { id, archived_at: now.toISOString() }, now, database);
}

/** Brings an archived tag back, with everything that still cites it (FIN-07). */
export async function unarchiveTag(
  id: string,
  now: Date,
  database: HomeHubDatabase = db,
): Promise<void> {
  await saveRecord('tags', { id, archived_at: null }, now, database);
}

/** The id of the tag that answers to a name, created or brought back if needed. An existing one keeps its color. */
async function ensureTarget(
  householdId: string,
  draft: TagDraft,
  now: Date,
  database: HomeHubDatabase,
): Promise<string> {
  const key = tagKey(draft.name);
  const id = tagId(householdId, key);
  const existing = await database.tags.get(id);
  if (existing === undefined) {
    await saveRecord('tags', { id, ...draft, name_key: key, archived_at: null }, now, database);
  } else if ((existing.archived_at ?? null) !== null) {
    await unarchiveTag(id, now, database);
  }
  return id;
}

/** Makes every live record of a table that cites one tag cite another instead, once and in the same position. */
async function moveCitations(
  table: 'recurring_rules' | 'transactions',
  from: string,
  to: string,
  now: Date,
  database: HomeHubDatabase,
): Promise<void> {
  const records = await database[table].toArray();
  for (const record of records) {
    if ((record.deleted_at ?? null) !== null) continue;
    const cited = parseTagIds(String(record.tag_ids ?? '[]'));
    if (!cited.includes(from)) continue;
    const moved = [...new Set(cited.map((id) => (id === from ? to : id)))];
    await saveRecord(table, { id: record.id, tag_ids: JSON.stringify(moved) }, now, database);
  }
}

/**
 * The planned months a person has edited, among the ones of the rules that cite a tag. Moving the tag changes those
 * rules, which would make these edits look older than their rule and let generation undo them.
 */
async function editedMonthsOfRulesCiting(id: string, database: HomeHubDatabase): Promise<string[]> {
  const rules = await database.recurring_rules.toArray();
  const citing = new Map(
    rules
      .filter((rule) => parseTagIds(String(rule.tag_ids ?? '[]')).includes(id))
      .map((rule) => [rule.id, rule]),
  );
  const records = await database.transactions.toArray();
  return records
    .filter((record) => {
      const rule = citing.get(String(record.recurring_rule_id));
      const live = record.status === 'planned' && (record.deleted_at ?? null) === null;
      return rule !== undefined && live && editedSinceTheRule(record, rule);
    })
    .map((record) => record.id);
}

/**
 * Saves the name and color of a tag (FIN-07). The id of a tag comes from its key, so a new name (beyond case and
 * accents) is another tag: the records that cited the old one move to it and the old one is put away. If that name
 * already has a tag, this joins the two. It all happens in one local transaction.
 */
export async function editTag(
  householdId: string,
  id: string,
  draft: TagDraft,
  now: Date,
  database: HomeHubDatabase = db,
): Promise<void> {
  const { tags, transactions, recurring_rules: rules, outbox } = database;
  // Everything or nothing: a rename cut in the middle would leave the spending split between two tags.
  await database.transaction('rw', [tags, transactions, rules, outbox], async () => {
    const stored = await tags.get(id);
    if (stored === undefined) return;
    const name = cleanName(draft.name);
    if (tagKey(name) === stored.name_key) {
      await saveRecord('tags', { id, name, color: draft.color }, now, database);
      return;
    }
    const target = await ensureTarget(householdId, { ...draft, name }, now, database);
    const edited = await editedMonthsOfRulesCiting(id, database);
    await moveCitations('recurring_rules', id, target, now, database);
    await moveCitations('transactions', id, target, now, database);
    // Saved again after their rule, so they are still newer than it.
    for (const month of edited) await saveRecord('transactions', { id: month }, now, database);
    await archiveTag(id, now, database);
  });
}
