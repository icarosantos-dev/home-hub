import { beforeEach, describe, expect, it } from 'vitest';
import { tagColor, tagId } from '../../../shared/tags';
import { db, DOWNLOAD_COMPLETE_KEY, CURSOR_TABLES_KEY } from '../../lib/db/database';
import { SYNC_TABLES } from '../../../shared/schemas/sync';
import { resetLocalDatabase } from '../../test/reset-local-db';
import { ensureOccurrences } from './recurring-data';
import { archiveTag, editTag, unarchiveTag } from './tags-data';

const HOUSEHOLD = 'h1';
const NOW = new Date('2026-03-10T15:00:00.000Z');
const LATER = new Date('2026-03-11T15:00:00.000Z');
const TIME_ZONE = 'America/Sao_Paulo';
const OLD_STAMP = '2026-03-01T00:00:00.000Z';
const STAMPS = { created_at: OLD_STAMP, client_updated_at: OLD_STAMP, deleted_at: null };
const COLOR = '#1565c0';

const TYPO = tagId(HOUSEHOLD, 'viajem');
const TRIP = tagId(HOUSEHOLD, 'viagem');
const BABY = tagId(HOUSEHOLD, 'bebe');

/** A tag as if it had been synced. */
function seedTag(id: string, name: string, key: string, overrides: Record<string, unknown> = {}) {
  return db.tags.put({
    ...STAMPS,
    id,
    name,
    name_key: key,
    color: '#00796b',
    archived_at: null,
    ...overrides,
  });
}

/** A confirmed expense citing the given tags. */
function seedExpense(id: string, tagIds: string[], overrides: Record<string, unknown> = {}) {
  return db.transactions.put({
    ...STAMPS,
    id,
    kind: 'expense',
    amount_cents: 1_000,
    date: '2026-03-05',
    account_id: 'wallet',
    to_account_id: null,
    category_id: 'market',
    member_id: 'u1',
    description: id,
    status: 'confirmed',
    tag_ids: JSON.stringify(tagIds),
    ...overrides,
  });
}

/** A monthly rule citing the given tags. */
function seedRule(tagIds: string[]) {
  return db.recurring_rules.put({
    ...STAMPS,
    id: 'rule',
    kind: 'expense',
    description: 'Parcela do pacote',
    amount_cents: 5_000,
    category_id: 'market',
    account_id: 'wallet',
    card_id: null,
    member_id: 'u1',
    tag_ids: JSON.stringify(tagIds),
    frequency: 'monthly',
    day_of_month: 20,
    month_of_year: null,
    start_date: '2026-03-01',
    end_date: null,
    active: 1,
  });
}

/** Renames the misspelled tag to the right name. */
const fixTypo = () => editTag(HOUSEHOLD, TYPO, { name: 'Viagem', color: COLOR }, NOW);

/** The tag ids a stored transaction cites. */
async function citedBy(id: string): Promise<unknown> {
  return JSON.parse(String((await db.transactions.get(id))?.tag_ids));
}

beforeEach(async () => {
  await resetLocalDatabase();
  await seedTag(TYPO, 'Viajem', 'viajem');
});

describe('FIN-07: editing a tag without changing what it is called', () => {
  it('changes the color on the same tag', async () => {
    await editTag(HOUSEHOLD, TYPO, { name: 'Viajem', color: COLOR }, NOW);

    expect(await db.tags.get(TYPO)).toMatchObject({ color: COLOR, archived_at: null });
    expect(await db.tags.count()).toBe(1);
  });

  it('a fix of case or accents keeps the id and sends the new name', async () => {
    await seedTag(BABY, 'bebe', 'bebe');

    await editTag(HOUSEHOLD, BABY, { name: 'Bebê', color: COLOR }, NOW);

    expect(await db.tags.get(BABY)).toMatchObject({ name: 'Bebê', name_key: 'bebe' });
    const sent = await db.outbox.toArray();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      table: 'tags',
      recordId: BABY,
      record: { name: 'Bebê', name_key: 'bebe', color: COLOR },
    });
  });
});

describe('FIN-07: renaming a tag', () => {
  it('creates the tag of the new name, with the chosen color, and puts the old one away', async () => {
    await fixTypo();

    expect(await db.tags.get(TRIP)).toMatchObject({
      name: 'Viagem',
      name_key: 'viagem',
      color: COLOR,
      archived_at: null,
    });
    expect((await db.tags.get(TYPO))?.archived_at).toBe(NOW.toISOString());
  });

  it('moves the transactions that cited it, in the same position', async () => {
    await seedExpense('hotel', ['before', TYPO, 'after']);

    await fixTypo();

    expect(await citedBy('hotel')).toEqual(['before', TRIP, 'after']);
  });

  it('leaves alone the transactions that did not cite it, and the deleted ones', async () => {
    await seedExpense('feira', ['other']);
    await seedExpense('apagado', [TYPO], { deleted_at: OLD_STAMP });

    await fixTypo();

    const touched = await db.outbox.where('recordId').anyOf(['feira', 'apagado']).count();
    expect(touched).toBe(0);
  });

  it('sends the new tag before the transaction that cites it, and the transaction whole', async () => {
    await seedExpense('hotel', [TYPO]);

    await fixTypo();

    const sent = await db.outbox.orderBy('seq').toArray();
    const order = sent.map((entry) => entry.recordId);
    expect(order.indexOf(TRIP)).toBeLessThan(order.indexOf('hotel'));
    expect(sent.find((entry) => entry.recordId === 'hotel')).toMatchObject({
      record: {
        kind: 'expense',
        amount_cents: 1_000,
        account_id: 'wallet',
        category_id: 'market',
        description: 'hotel',
        tag_ids: JSON.stringify([TRIP]),
      },
    });
  });

  it('into a name already in use, joins the two and keeps the color that one had', async () => {
    await seedTag(TRIP, 'Viagem', 'viagem', { color: '#c62828' });
    await seedExpense('hotel', [TYPO]);
    await seedExpense('voo', [TRIP]);

    await fixTypo();

    expect(await citedBy('hotel')).toEqual([TRIP]);
    expect(await citedBy('voo')).toEqual([TRIP]);
    expect(await db.tags.get(TRIP)).toMatchObject({ color: '#c62828' });
  });

  it('a transaction that had both ends up citing the tag once', async () => {
    await seedTag(TRIP, 'Viagem', 'viagem');
    await seedExpense('hotel', [TYPO, 'other', TRIP]);

    await fixTypo();

    expect(await citedBy('hotel')).toEqual([TRIP, 'other']);
  });

  it('into the name of an archived tag, brings that one back', async () => {
    await seedTag(TRIP, 'Viagem', 'viagem', { archived_at: OLD_STAMP });

    await fixTypo();

    expect(await db.tags.get(TRIP)).toMatchObject({ archived_at: null });
  });

  it('does nothing for a tag this phone does not have', async () => {
    await editTag(HOUSEHOLD, 'gone', { name: 'Viagem', color: tagColor('viagem') }, NOW);

    expect(await db.outbox.count()).toBe(0);
  });
});

describe('FIN-07, FIN-17: renaming a tag that a fixed expense uses', () => {
  beforeEach(async () => {
    await db.meta.bulkPut([
      { key: DOWNLOAD_COMPLETE_KEY, value: true },
      { key: CURSOR_TABLES_KEY, value: [...SYNC_TABLES] },
    ]);
    await seedRule([TYPO]);
    await ensureOccurrences(TIME_ZONE, NOW);
  });

  /** The planned months, oldest first. */
  const planned = async () =>
    (await db.transactions.toArray()).sort((a, b) => String(a.date).localeCompare(String(b.date)));

  it('moves the rule and the months already planned', async () => {
    await fixTypo();

    expect((await db.recurring_rules.get('rule'))?.tag_ids).toBe(JSON.stringify([TRIP]));
    const months = await planned();
    expect(months.length).toBeGreaterThan(0);
    expect(new Set(months.map((month) => month.tag_ids))).toEqual(
      new Set([JSON.stringify([TRIP])]),
    );
  });

  it('does not undo an amount a person had set on a planned month', async () => {
    const [first] = await planned();
    await db.transactions.update(String(first?.id), {
      amount_cents: 7_777,
      client_updated_at: '2026-03-05T00:00:00.000Z',
    });

    await fixTypo();
    await ensureOccurrences(TIME_ZONE, NOW);

    expect((await db.transactions.get(String(first?.id)))?.amount_cents).toBe(7_777);
  });

  it('does not undo a planned month a person had taken the tag off', async () => {
    const [first] = await planned();
    await db.transactions.update(String(first?.id), {
      amount_cents: 7_777,
      tag_ids: '[]',
      client_updated_at: '2026-03-05T00:00:00.000Z',
    });

    await fixTypo();
    await ensureOccurrences(TIME_ZONE, NOW);

    expect(await db.transactions.get(String(first?.id))).toMatchObject({
      amount_cents: 7_777,
      tag_ids: '[]',
    });
  });

  it('a later change of the rule still reaches the planned months', async () => {
    await fixTypo();
    await db.recurring_rules.update('rule', {
      amount_cents: 6_000,
      client_updated_at: LATER.toISOString(),
    });

    await ensureOccurrences(TIME_ZONE, LATER);

    expect(new Set((await planned()).map((month) => month.amount_cents))).toEqual(new Set([6_000]));
  });
});

describe('FIN-07: putting a tag away and bringing it back', () => {
  it('archives without touching what cites it', async () => {
    await seedExpense('hotel', [TYPO]);

    await archiveTag(TYPO, NOW);

    expect((await db.tags.get(TYPO))?.archived_at).toBe(NOW.toISOString());
    expect(await citedBy('hotel')).toEqual([TYPO]);
  });

  it('brings it back', async () => {
    await archiveTag(TYPO, NOW);

    await unarchiveTag(TYPO, LATER);

    expect((await db.tags.get(TYPO))?.archived_at).toBeNull();
  });
});
