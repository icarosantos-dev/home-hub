import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../app/App';
import { tagId } from '../../../shared/tags';
import { ptBR } from '../../i18n/pt-BR';
import { db, DOWNLOAD_COMPLETE_KEY, writeMeta } from '../../lib/db/database';
import { ME_REPLY, mockApi } from '../../test/mock-api';
import { resetLocalDatabase } from '../../test/reset-local-db';

vi.mock('../../pwa/useAppUpdate', () => ({
  useAppUpdate: () => ({ updateAvailable: false, update: vi.fn() }),
}));

const tx = ptBR.transactions;
const copy = ptBR.installments;
const WALLET = '0192f0a0-0000-7000-8000-0000000000a1';
const MARKET = '0192f0a0-0000-7000-8000-0000000000c1';
const HOUSE = '0192f0a0-0000-7000-8000-0000000000c2';
const CARD = '0192f0a0-0000-7000-8000-0000000000b1';
const GROUP = '0192f0a0-0000-7000-8000-0000000000d1';
/** Before the card closes on the 10th, so a purchase made today is on the invoice of March. */
const TODAY = new Date('2026-03-09T15:00:00.000Z');
const STAMPS = {
  created_at: '2026-01-01T00:00:00.000Z',
  client_updated_at: '2026-01-01T00:00:00.000Z',
  deleted_at: null,
};

/** Opens Finanças on a phone that has no signal after the session check. */
function renderFinances() {
  mockApi({ 'GET /api/me': { status: 200, body: { ...ME_REPLY, members: [ME_REPLY.user] } } });
  render(
    <MemoryRouter initialEntries={['/financas']}>
      <App appName="Casa" defaultThemeId="tema-a" />
    </MemoryRouter>,
  );
}

/** Opens the form of a new expense, paid with the card. */
async function newCardPurchase(amount: string) {
  renderFinances();
  await userEvent.click(await screen.findByRole('button', { name: tx.newTransaction }));
  const form = within(screen.getByRole('dialog', { name: tx.newTransaction }));
  await userEvent.type(form.getByLabelText(tx.amount), amount);
  await userEvent.selectOptions(form.getByLabelText(tx.payWith), `card:${CARD}`);
  await userEvent.selectOptions(form.getByLabelText(tx.category), MARKET);
  return form;
}

/** Saves the three installments of one purchase, one a month from March. */
async function seedInstallments() {
  await db.transactions.bulkPut(
    [1, 2, 3].map((number) => ({
      ...STAMPS,
      id: `0192f0a0-0000-7000-8000-00000000005${number}`,
      kind: 'expense',
      amount_cents: 10_000,
      date: `2026-0${number + 2}-05`,
      account_id: WALLET,
      to_account_id: null,
      card_id: CARD,
      invoice_month: `2026-0${number + 2}`,
      invoice_corrected: 0,
      installment_group_id: GROUP,
      installment_number: number,
      installment_count: 3,
      category_id: MARKET,
      member_id: 'u1',
      description: 'Geladeira',
      notes: null,
      status: 'confirmed',
      tag_ids: '[]',
    })),
  );
}

/** The stored installments, first to last, without the deleted ones. */
async function storedParts() {
  const all = await db.transactions.toArray();
  return all
    .filter((each) => !each.deleted_at)
    .sort((a, b) => Number(a.installment_number) - Number(b.installment_number));
}

/** Opens the edit form of the installment dated in the month on screen (March: the first one). */
async function openFirst() {
  renderFinances();
  await userEvent.click(
    await screen.findByRole('button', { name: tx.editTransaction('Geladeira') }),
  );
  return within(screen.getByRole('dialog', { name: tx.editTitle }));
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: TODAY });
  localStorage.clear();
  await resetLocalDatabase();
  await writeMeta(DOWNLOAD_COMPLETE_KEY, true);
  await db.accounts.put({
    ...STAMPS,
    id: WALLET,
    name: 'Carteira',
    type: 'wallet',
    opening_balance_cents: 100_000,
    opening_date: '2026-01-01',
    color: null,
    sort_order: 0,
    archived_at: null,
  });
  await db.categories.bulkPut(
    [
      { id: MARKET, name: 'Mercado' },
      { id: HOUSE, name: 'Casa nova' },
    ].map((category) => ({
      ...STAMPS,
      ...category,
      kind: 'expense',
      icon: 'other',
      color: '#455a64',
      sort_order: 0,
      archived_at: null,
    })),
  );
  await db.credit_cards.put({
    ...STAMPS,
    id: CARD,
    name: 'Cartão A',
    closing_day: 10,
    due_day: 20,
    payment_account_id: WALLET,
    limit_cents: null,
    color: null,
    sort_order: 0,
    archived_at: null,
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('FIN-14: registering a purchase in installments', () => {
  it('offers the number of installments only for a card purchase', async () => {
    renderFinances();
    await userEvent.click(await screen.findByRole('button', { name: tx.newTransaction }));
    const form = within(screen.getByRole('dialog', { name: tx.newTransaction }));

    await userEvent.selectOptions(form.getByLabelText(tx.payWith), `account:${WALLET}`);
    expect(form.queryByLabelText(copy.field)).toBeNull();

    await userEvent.selectOptions(form.getByLabelText(tx.payWith), `card:${CARD}`);
    expect(form.getByLabelText(copy.field)).toHaveProperty('value', '1');
  });

  it('saves one expense per installment, each in its month and invoice, adding up to the total', async () => {
    const form = await newCardPurchase('100,00');
    await userEvent.selectOptions(form.getByLabelText(copy.field), '3');
    await userEvent.click(form.getByRole('button', { name: tx.save }));

    await waitFor(async () => expect(await db.transactions.count()).toBe(3));
    const parts = await storedParts();
    expect(parts).toMatchObject([
      { amount_cents: 3_334, date: '2026-03-09', invoice_month: '2026-03', installment_number: 1 },
      { amount_cents: 3_333, date: '2026-04-09', invoice_month: '2026-04', installment_number: 2 },
      { amount_cents: 3_333, date: '2026-05-09', invoice_month: '2026-05', installment_number: 3 },
    ]);
    expect(new Set(parts.map((each) => each.installment_group_id)).size).toBe(1);
    expect(new Set(parts.map((each) => each.id)).size).toBe(3);
    expect(parts.every((each) => each.installment_count === 3)).toBe(true);
    const queued = await db.outbox.toArray();
    expect(queued.map((each) => each.record?.installment_number)).toEqual([1, 2, 3]);
  });

  it('leaves a purchase in one payment without installment columns', async () => {
    const form = await newCardPurchase('100,00');
    await userEvent.click(form.getByRole('button', { name: tx.save }));

    await waitFor(async () => expect(await db.transactions.count()).toBe(1));
    const [saved] = await storedParts();
    expect(saved?.installment_group_id ?? null).toBeNull();
  });

  it('refuses more installments than there are cents', async () => {
    const form = await newCardPurchase('0,02');
    await userEvent.selectOptions(form.getByLabelText(copy.field), '3');
    await userEvent.click(form.getByRole('button', { name: tx.save }));

    expect((await form.findByRole('alert')).textContent).toBe(copy.tooSmall);
    expect(await db.transactions.count()).toBe(0);
  });

  it('forgets the installments when the purchase is moved to an account', async () => {
    const form = await newCardPurchase('100,00');
    await userEvent.selectOptions(form.getByLabelText(copy.field), '3');
    await userEvent.selectOptions(form.getByLabelText(tx.payWith), `account:${WALLET}`);
    await userEvent.click(form.getByRole('button', { name: tx.save }));

    await waitFor(async () => expect(await db.transactions.count()).toBe(1));
    expect((await storedParts())[0]).toMatchObject({ amount_cents: 10_000, card_id: null });
  });
});

describe('FIN-14: an installment on the screen', () => {
  it('shows which installment it is', async () => {
    await seedInstallments();
    renderFinances();

    const row = await screen.findByRole('button', { name: tx.editTransaction('Geladeira') });
    expect(row.textContent).toContain('1/3');
  });

  it('cannot be moved to an account', async () => {
    await seedInstallments();
    const form = await openFirst();

    expect(form.queryByRole('option', { name: 'Carteira' })).toBeNull();
    expect(form.queryByLabelText(copy.field)).toBeNull();
  });
});

describe('FIN-14: editing an installment', () => {
  it('changes only this one unless asked otherwise', async () => {
    await seedInstallments();
    const form = await openFirst();
    expect(form.getByRole<HTMLInputElement>('radio', { name: copy.onlyThis }).checked).toBe(true);

    await userEvent.selectOptions(form.getByLabelText(tx.category), HOUSE);
    await userEvent.click(form.getByRole('button', { name: tx.save }));

    await waitFor(async () => expect(await db.outbox.count()).toBe(1));
    expect((await storedParts()).map((each) => each.category_id)).toEqual([HOUSE, MARKET, MARKET]);
  });

  it('takes what was changed to the following ones, and nothing else', async () => {
    await seedInstallments();
    const second = '0192f0a0-0000-7000-8000-000000000052';
    await db.transactions.update(second, { description: 'Editada à mão' });
    const form = await openFirst();

    await userEvent.click(form.getByRole('radio', { name: copy.thisAndFollowing }));
    await userEvent.selectOptions(form.getByLabelText(tx.category), HOUSE);
    await userEvent.click(form.getByRole('button', { name: tx.save }));

    await waitFor(async () => expect(await db.outbox.count()).toBe(3));
    const parts = await storedParts();
    expect(parts.map((each) => each.category_id)).toEqual([HOUSE, HOUSE, HOUSE]);
    expect(parts.map((each) => each.description)).toEqual([
      'Geladeira',
      'Editada à mão',
      'Geladeira',
    ]);
    expect(parts.map((each) => each.date)).toEqual(['2026-03-05', '2026-04-05', '2026-05-05']);
    expect(parts.map((each) => each.invoice_month)).toEqual(['2026-03', '2026-04', '2026-05']);
  });

  it('does not take tags to the following ones when only their order differs', async () => {
    await seedInstallments();
    const idOf = (key: string) => tagId(ME_REPLY.household.id, key);
    const [archived, shown, own] = [idOf('antiga'), idOf('casa'), idOf('garantia')];
    await db.tags.bulkPut(
      [
        { id: archived, name: 'antiga', name_key: 'antiga', archived_at: STAMPS.created_at },
        { id: shown, name: 'casa', name_key: 'casa', archived_at: null },
        { id: own, name: 'garantia', name_key: 'garantia', archived_at: null },
      ].map((tag) => ({ ...STAMPS, ...tag, color: '#455a64' })),
    );
    /** The id of the seeded installment with this number. */
    const partId = (number: number) => `0192f0a0-0000-7000-8000-00000000005${number}`;
    const together = JSON.stringify([archived, shown]);
    await db.transactions.update(partId(1), { tag_ids: together });
    await db.transactions.update(partId(2), { tag_ids: JSON.stringify([own]) });
    await db.transactions.update(partId(3), { tag_ids: together });
    const form = await openFirst();

    await userEvent.click(form.getByRole('radio', { name: copy.thisAndFollowing }));
    await userEvent.selectOptions(form.getByLabelText(tx.category), HOUSE);
    await userEvent.click(form.getByRole('button', { name: tx.save }));

    await waitFor(async () => expect(await db.outbox.count()).toBe(3));
    expect((await storedParts()).map((each) => each.tag_ids).slice(1)).toEqual([
      JSON.stringify([own]),
      together,
    ]);
  });

  it('unlocks the form when the following ones disappear while it is open', async () => {
    await seedInstallments();
    const form = await openFirst();
    await userEvent.click(form.getByRole('radio', { name: copy.thisAndFollowing }));

    await db.transactions.bulkDelete(
      [2, 3].map((number) => `0192f0a0-0000-7000-8000-00000000005${number}`),
    );

    await waitFor(() => expect(form.queryByRole('radio')).toBeNull());
    expect(form.getByLabelText(tx.date)).toHaveProperty('disabled', false);
  });

  it('takes a new amount to the following ones', async () => {
    await seedInstallments();
    const form = await openFirst();

    await userEvent.click(form.getByRole('radio', { name: copy.thisAndFollowing }));
    await userEvent.clear(form.getByLabelText(tx.amount));
    await userEvent.type(form.getByLabelText(tx.amount), '90,00');
    await userEvent.click(form.getByRole('button', { name: tx.save }));

    await waitFor(async () =>
      expect((await storedParts()).map((each) => each.amount_cents)).toEqual([9_000, 9_000, 9_000]),
    );
  });

  it('locks date and invoice for the following ones, and drops what was changed in them', async () => {
    await seedInstallments();
    const form = await openFirst();

    await userEvent.selectOptions(form.getByLabelText(tx.invoice), '2026-04');
    await userEvent.click(form.getByRole('radio', { name: copy.thisAndFollowing }));

    expect(form.getByLabelText(tx.invoice)).toHaveProperty('value', '2026-03');
    expect(form.getByLabelText(tx.invoice)).toHaveProperty('disabled', true);
    expect(form.getByLabelText(tx.date)).toHaveProperty('disabled', true);
    expect(form.getByLabelText(tx.payWith)).toHaveProperty('disabled', true);
  });
});

describe('FIN-14: deleting an installment', () => {
  it('deletes only this one by default', async () => {
    await seedInstallments();
    const form = await openFirst();

    await userEvent.click(form.getByRole('button', { name: tx.delete }));

    await waitFor(async () =>
      expect((await storedParts()).map((each) => each.installment_number)).toEqual([2, 3]),
    );
  });

  it('deletes this and the following ones, and one undo brings all of them back', async () => {
    await seedInstallments();
    const form = await openFirst();

    await userEvent.click(form.getByRole('radio', { name: copy.thisAndFollowing }));
    await userEvent.click(form.getByRole('button', { name: tx.delete }));

    await waitFor(async () => expect(await storedParts()).toEqual([]));
    await userEvent.click(await screen.findByRole('button', { name: 'Desfazer' }));

    await waitFor(async () => expect(await storedParts()).toHaveLength(3));
    expect(await db.outbox.count()).toBe(0);
  });
});
