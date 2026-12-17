import type { Transaction } from '../../../shared/transactions';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { tagId } from '../../../shared/tags';
import { HomeHubDatabase } from '../../lib/db/database';
import { saveRecord } from '../../lib/db/outbox';
import { createTransaction, editTransaction, type TransactionDraft } from './transactions-data';

const HOUSEHOLD = 'h1';
const NOW = new Date('2026-03-15T12:00:00.000Z');
const LATER = new Date('2026-03-15T12:05:00.000Z');
const TRIP = tagId(HOUSEHOLD, 'viagem');
const WORKS = tagId(HOUSEHOLD, 'reforma');

/** An expense draft with the given tag names. */
function draft(tagNames: string[], keptTagIds: string[] = []): TransactionDraft {
  return {
    kind: 'expense',
    amount_cents: 2_590,
    date: '2026-03-15',
    account_id: 'a1',
    to_account_id: null,
    category_id: 'c1',
    member_id: 'u1',
    description: null,
    card_id: null,
    invoice_month: null,
    invoice_corrected: 0,
    tag_names: tagNames,
    kept_tag_ids: keptTagIds,
  };
}

let database: HomeHubDatabase;
let number = 0;

/** The tables and ids the outbox holds, in the order they will be sent. */
async function queue() {
  return (await database.outbox.toArray()).map((entry) => `${entry.table}:${entry.recordId}`);
}

describe('FIN-07: tags saved with a transaction', () => {
  beforeEach(() => {
    number += 1;
    database = new HomeHubDatabase(`transactions-data-${number}`);
  });
  afterEach(() => database.delete());

  it('creates a new tag with the id of its key, and sends it before the transaction that cites it', async () => {
    await createTransaction(draft(['  Viagem ']), HOUSEHOLD, NOW, database);

    const [transaction] = await database.transactions.toArray();
    expect(transaction?.tag_ids).toBe(JSON.stringify([TRIP]));
    expect(await database.tags.get(TRIP)).toMatchObject({
      id: TRIP,
      name: 'Viagem',
      name_key: 'viagem',
      archived_at: null,
    });
    expect(await queue()).toEqual([`tags:${TRIP}`, `transactions:${transaction?.id}`]);
  });

  it('gives the tag a color from the shared palette', async () => {
    await createTransaction(draft(['Viagem']), HOUSEHOLD, NOW, database);

    const tag = await database.tags.get(TRIP);
    expect(tag?.color).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('reuses a tag that already exists, whatever the case or accents typed, without writing it again', async () => {
    await createTransaction(draft(['Viagem']), HOUSEHOLD, NOW, database);
    await database.outbox.clear();

    await createTransaction(draft(['VIAGEM']), HOUSEHOLD, LATER, database);

    expect(await database.tags.count()).toBe(1);
    expect(await database.tags.get(TRIP)).toMatchObject({ name: 'Viagem' });
    expect(await queue()).toHaveLength(1);
  });

  it('keeps several tags in the order they were chosen', async () => {
    await createTransaction(draft(['Reforma', 'Viagem']), HOUSEHOLD, NOW, database);

    const [transaction] = await database.transactions.toArray();
    expect(transaction?.tag_ids).toBe(JSON.stringify([WORKS, TRIP]));
  });

  it('brings an archived tag back when it is typed again', async () => {
    await createTransaction(draft(['Viagem']), HOUSEHOLD, NOW, database);
    await saveRecord('tags', { id: TRIP, archived_at: NOW.toISOString() }, NOW, database);

    await createTransaction(draft(['viagem']), HOUSEHOLD, LATER, database);

    expect(await database.tags.get(TRIP)).toMatchObject({ name: 'Viagem', archived_at: null });
  });

  it('saves a transaction with no tags as before', async () => {
    await createTransaction(draft([]), HOUSEHOLD, NOW, database);

    const [transaction] = await database.transactions.toArray();
    expect(transaction?.tag_ids).toBe('[]');
    expect(await database.tags.count()).toBe(0);
  });

  it('an edit replaces the tags of the transaction', async () => {
    await createTransaction(draft(['Viagem']), HOUSEHOLD, NOW, database);
    const [created] = await database.transactions.toArray();

    await editTransaction(
      created as unknown as Transaction,
      draft(['Reforma']),
      'this',
      HOUSEHOLD,
      LATER,
      database,
    );

    const [edited] = await database.transactions.toArray();
    expect(edited?.tag_ids).toBe(JSON.stringify([WORKS]));
  });

  it('an edit keeps the ids of tags the form could not show, after the ones it shows', async () => {
    await createTransaction(draft(['Viagem']), HOUSEHOLD, NOW, database);
    const [created] = await database.transactions.toArray();

    await editTransaction(
      created as unknown as Transaction,
      draft(['Reforma'], ['archived-tag', WORKS]),
      'this',
      HOUSEHOLD,
      LATER,
      database,
    );

    const [edited] = await database.transactions.toArray();
    expect(edited?.tag_ids).toBe(JSON.stringify([WORKS, 'archived-tag']));
  });

  it('writes nothing at all when the transaction cannot be saved', async () => {
    await expect(
      createTransaction(draft(['Viagem']), HOUSEHOLD, new Date('invalid'), database),
    ).rejects.toThrow();

    expect(await database.tags.count()).toBe(0);
    expect(await database.outbox.count()).toBe(0);
  });
});
