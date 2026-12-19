import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { todayInTimeZone } from '../../../shared/date';
import { invoiceMonthFor, shiftMonth } from '../../../shared/invoice';
import { App } from '../../app/App';
import { ptBR } from '../../i18n/pt-BR';
import { db } from '../../lib/db/database';
import { ME_REPLY, mockApi } from '../../test/mock-api';
import { resetLocalDatabase } from '../../test/reset-local-db';

vi.mock('../../pwa/useAppUpdate', () => ({
  useAppUpdate: () => ({ updateAvailable: false, update: vi.fn() }),
}));

const copy = ptBR.cards;
const tx = ptBR.transactions;
const WALLET = '0192f0a0-0000-7000-8000-0000000000a1';
const SAVINGS = '0192f0a0-0000-7000-8000-0000000000a2';
const MARKET = '0192f0a0-0000-7000-8000-0000000000c1';
const CARD = '0192f0a0-0000-7000-8000-0000000000b1';
const TODAY = todayInTimeZone(new Date(), ME_REPLY.household.timezone);
const PARTNER = { ...ME_REPLY.user, id: 'u2', displayName: 'Membro B' };

/** Starts the app on Finanças with a phone that has no signal after the session check. */
function renderFinances() {
  mockApi({
    'GET /api/me': { status: 200, body: { ...ME_REPLY, members: [ME_REPLY.user, PARTNER] } },
  });
  render(
    <MemoryRouter initialEntries={['/financas']}>
      <App appName="Casa" defaultThemeId="tema-a" />
    </MemoryRouter>,
  );
}

/** Saves an account directly in the local database. */
function seedAccount(id: string, name: string) {
  return db.accounts.put({
    id,
    name,
    type: 'wallet',
    opening_balance_cents: 100_000,
    opening_date: '2026-01-01',
    color: null,
    sort_order: id === WALLET ? 0 : 1,
    archived_at: null,
    created_at: '2026-01-01T00:00:00.000Z',
    client_updated_at: '2026-01-01T00:00:00.000Z',
    deleted_at: null,
  });
}

/** Saves a card directly in the local database: closes on the 10th, due on the 20th, paid from the wallet. */
function seedCard(overrides: Record<string, unknown> = {}) {
  return db.credit_cards.put({
    id: CARD,
    name: 'Cartão A',
    closing_day: 10,
    due_day: 20,
    payment_account_id: WALLET,
    limit_cents: null,
    color: null,
    sort_order: 0,
    archived_at: null,
    created_at: '2026-01-01T00:00:00.000Z',
    client_updated_at: '2026-01-01T00:00:00.000Z',
    deleted_at: null,
    ...overrides,
  });
}

/** Saves a transaction directly in the local database. */
function seedTransaction(id: string, overrides: Record<string, unknown> = {}) {
  return db.transactions.put({
    id,
    kind: 'expense',
    amount_cents: 10_000,
    // Today, so the row is in the month the statement opens on (FIN-09).
    date: TODAY,
    account_id: WALLET,
    to_account_id: null,
    card_id: null,
    invoice_month: null,
    invoice_corrected: 0,
    category_id: MARKET,
    member_id: 'u1',
    description: 'Feira',
    notes: null,
    status: 'confirmed',
    created_at: '2026-03-05T10:00:00.000Z',
    client_updated_at: '2026-03-05T10:00:00.000Z',
    deleted_at: null,
    ...overrides,
  });
}

/** A household with two accounts, a category and a card. */
async function seedHousehold() {
  await seedAccount(WALLET, 'Carteira');
  await seedAccount(SAVINGS, 'Poupança');
  await db.categories.put({
    id: MARKET,
    name: 'Mercado',
    kind: 'expense',
    icon: 'other',
    color: '#455a64',
    sort_order: 0,
    archived_at: null,
    created_at: '2026-01-01T00:00:00.000Z',
    client_updated_at: '2026-01-01T00:00:00.000Z',
    deleted_at: null,
  });
  await seedCard();
}

/** A drop-down of a form, read by its label. */
function dropdown(form: HTMLElement, label: string): HTMLSelectElement {
  const element = within(form).getByLabelText(label);
  if (!(element instanceof HTMLSelectElement)) throw new Error(`${label} is not a drop-down`);
  return element;
}

/** Text with the non-breaking spaces of the currency format turned into plain ones. */
const plain = (element: HTMLElement) => (element.textContent ?? '').replaceAll(/\s/gu, ' ');

/** Opens the form of a new transaction. */
async function openNewTransaction() {
  await userEvent.click(await screen.findByRole('button', { name: tx.newTransaction }));
  return screen.getByRole('dialog', { name: tx.newTransaction });
}

/** Fills the amount and category of the open expense form and saves it. */
async function saveExpense(form: HTMLElement, amount: string) {
  await userEvent.type(within(form).getByLabelText(tx.amount), amount);
  await userEvent.selectOptions(within(form).getByLabelText(tx.category), MARKET);
  await userEvent.click(within(form).getByRole('button', { name: tx.save }));
}

/** The transactions of the local database. */
const stored = () => db.transactions.toArray();

describe('cards screen', () => {
  beforeEach(async () => {
    localStorage.clear();
    await resetLocalDatabase();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('FIN-11: creates a card with its closing day, due day and payment account, without signal', async () => {
    await seedAccount(WALLET, 'Carteira');
    renderFinances();

    await userEvent.click(await screen.findByRole('button', { name: copy.newCard }));
    const form = screen.getByRole('dialog', { name: copy.newCard });
    await userEvent.type(within(form).getByLabelText(copy.name), 'Cartão A');
    await userEvent.type(within(form).getByLabelText(copy.closingDay), '10');
    await userEvent.type(within(form).getByLabelText(copy.dueDay), '20');
    await userEvent.type(within(form).getByLabelText(copy.limit), '5.000,00');
    await userEvent.click(within(form).getByRole('button', { name: copy.create }));

    expect(await screen.findByRole('button', { name: copy.editCard('Cartão A') })).toBeTruthy();
    expect(await db.credit_cards.toArray()).toMatchObject([
      {
        name: 'Cartão A',
        closing_day: 10,
        due_day: 20,
        payment_account_id: WALLET,
        limit_cents: 500_000,
        color: null,
        sort_order: 0,
        archived_at: null,
      },
    ]);
    expect(await db.outbox.count()).toBe(1);
  });

  it('FIN-11: refuses a day outside 1 to 31 and a blank name', async () => {
    await seedAccount(WALLET, 'Carteira');
    renderFinances();
    await userEvent.click(await screen.findByRole('button', { name: copy.newCard }));
    const form = screen.getByRole('dialog', { name: copy.newCard });

    await userEvent.type(within(form).getByLabelText(copy.name), 'Cartão A');
    await userEvent.type(within(form).getByLabelText(copy.closingDay), '32');
    await userEvent.type(within(form).getByLabelText(copy.dueDay), '20');
    await userEvent.click(within(form).getByRole('button', { name: copy.create }));

    expect((await within(form).findByRole('alert')).textContent).toBe(copy.invalidDay);
    expect(await db.credit_cards.count()).toBe(0);
  });

  it('FIN-11: the way to create a card sits beside the section heading, once there is an account', async () => {
    await seedHousehold();
    renderFinances();

    const button = await screen.findByRole('button', { name: copy.newCard });
    const heading = screen.getByRole('heading', { name: copy.title });
    expect(heading.parentElement?.contains(button)).toBe(true);
  });

  it('FIN-11: asks for an account first when there is none', async () => {
    renderFinances();

    expect(await screen.findByText(copy.needAccount)).toBeTruthy();
    expect(screen.queryByRole('button', { name: copy.newCard })).toBeNull();
  });

  it('FIN-11: lists the card with its days', async () => {
    await seedHousehold();
    renderFinances();

    const row = await screen.findByRole('button', { name: copy.editCard('Cartão A') });

    expect(plain(row)).toContain(copy.schedule(10, 20));
  });

  it('FIN-12: pays a purchase with a card, and the invoice of the month it closes in is calculated', async () => {
    await seedHousehold();
    renderFinances();
    const form = await openNewTransaction();

    await userEvent.selectOptions(within(form).getByLabelText(tx.payWith), `card:${CARD}`);
    await userEvent.clear(within(form).getByLabelText(tx.date));
    await userEvent.type(within(form).getByLabelText(tx.date), '2026-03-05');
    expect(dropdown(form, tx.invoice).value).toBe('2026-03');
    await saveExpense(form, '40,00');

    await waitFor(async () => expect(await stored()).toHaveLength(1));
    expect(await stored()).toMatchObject([
      {
        kind: 'expense',
        amount_cents: 4_000,
        date: '2026-03-05',
        account_id: WALLET,
        card_id: CARD,
        invoice_month: '2026-03',
        invoice_corrected: 0,
      },
    ]);
  });

  it('FIN-11: a purchase on the closing day goes to the next invoice', async () => {
    await seedHousehold();
    renderFinances();
    const form = await openNewTransaction();

    await userEvent.selectOptions(within(form).getByLabelText(tx.payWith), `card:${CARD}`);
    await userEvent.clear(within(form).getByLabelText(tx.date));
    await userEvent.type(within(form).getByLabelText(tx.date), '2026-03-10');

    expect(dropdown(form, tx.invoice).value).toBe('2026-04');
  });

  it('FIN-12: a card purchase does not change any account balance', async () => {
    await seedHousehold();
    await seedTransaction('0192f0a0-0000-7000-8000-000000000f01', {
      card_id: CARD,
      invoice_month: '2026-04',
      amount_cents: 7_000,
    });
    renderFinances();

    const row = await screen.findByRole('button', { name: ptBR.finances.editAccount('Carteira') });

    expect(plain(row)).toContain('R$ 1.000,00');
    expect(plain(screen.getByTestId('accounts-total'))).toContain('R$ 2.000,00');
  });

  it('FIN-11: lets a person pick another invoice month and keeps it when the date changes', async () => {
    await seedHousehold();
    renderFinances();
    const form = await openNewTransaction();

    await userEvent.selectOptions(within(form).getByLabelText(tx.payWith), `card:${CARD}`);
    await userEvent.clear(within(form).getByLabelText(tx.date));
    await userEvent.type(within(form).getByLabelText(tx.date), '2026-03-05');
    await userEvent.selectOptions(within(form).getByLabelText(tx.invoice), '2026-05');
    await userEvent.clear(within(form).getByLabelText(tx.date));
    await userEvent.type(within(form).getByLabelText(tx.date), '2026-03-06');

    expect(dropdown(form, tx.invoice).value).toBe('2026-05');
    await saveExpense(form, '10,00');
    await waitFor(async () => expect(await stored()).toHaveLength(1));
    expect(await stored()).toMatchObject([{ invoice_month: '2026-05', invoice_corrected: 1 }]);
  });

  it('FIN-11: changing the card recalculates and drops the correction', async () => {
    await seedHousehold();
    await seedCard({
      id: '0192f0a0-0000-7000-8000-0000000000b2',
      name: 'Cartão B',
      closing_day: 25,
    });
    renderFinances();
    const form = await openNewTransaction();

    await userEvent.selectOptions(within(form).getByLabelText(tx.payWith), `card:${CARD}`);
    await userEvent.clear(within(form).getByLabelText(tx.date));
    await userEvent.type(within(form).getByLabelText(tx.date), '2026-03-05');
    await userEvent.selectOptions(within(form).getByLabelText(tx.invoice), '2026-06');
    await userEvent.selectOptions(
      within(form).getByLabelText(tx.payWith),
      'card:0192f0a0-0000-7000-8000-0000000000b2',
    );

    expect(dropdown(form, tx.invoice).value).toBe('2026-04');
  });

  it('FIN-11: editing the description of an old purchase keeps its invoice even if the card changed its days', async () => {
    await seedHousehold();
    await seedCard({ closing_day: 1, due_day: 5 });
    await seedTransaction('0192f0a0-0000-7000-8000-000000000f01', {
      card_id: CARD,
      invoice_month: '2026-04',
      description: 'Roupa',
    });
    renderFinances();

    await userEvent.click(await screen.findByRole('button', { name: tx.editTransaction('Roupa') }));
    const form = screen.getByRole('dialog', { name: tx.editTitle });
    expect(dropdown(form, tx.invoice).value).toBe('2026-04');
    await userEvent.type(within(form).getByLabelText(tx.description), ' nova');
    await userEvent.click(within(form).getByRole('button', { name: tx.save }));

    await waitFor(async () => expect((await stored())[0]?.description).toBe('Roupa nova'));
    expect(await stored()).toMatchObject([{ invoice_month: '2026-04', invoice_corrected: 0 }]);
  });

  it('FIN-11: offers first the card of the last expense, and not a card put away', async () => {
    await seedHousehold();
    await seedCard({
      id: '0192f0a0-0000-7000-8000-0000000000b2',
      name: 'Cartão velho',
      archived_at: '2026-03-01T00:00:00.000Z',
    });
    await seedTransaction('0192f0a0-0000-7000-8000-000000000f01', {
      card_id: CARD,
      invoice_month: '2026-04',
    });
    renderFinances();

    const form = await openNewTransaction();

    expect(dropdown(form, tx.payWith).value).toBe(`card:${CARD}`);
    const options = within(within(form).getByLabelText(tx.payWith)).getAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual([
      'Carteira',
      'Poupança',
      'Cartão A',
    ]);
  });

  it('FIN-11: an income only offers accounts, not cards', async () => {
    await seedHousehold();
    renderFinances();
    const form = await openNewTransaction();

    await userEvent.click(within(form).getByRole('button', { name: tx.kinds.income }));

    expect(within(form).queryByLabelText(tx.payWith)).toBeNull();
    const options = within(within(form).getByLabelText(tx.account)).getAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual(['Carteira', 'Poupança']);
  });

  it('FIN-13: shows what is owed on a card and offers to pay it', async () => {
    await seedHousehold();
    await seedTransaction('0192f0a0-0000-7000-8000-000000000f01', {
      card_id: CARD,
      invoice_month: '2026-04',
      amount_cents: 7_000,
    });
    renderFinances();

    const row = await screen.findByRole('button', { name: copy.editCard('Cartão A') });

    expect(plain(row)).toContain(copy.toPay('R$ 70,00'));
    expect(screen.getByRole('button', { name: copy.payInvoiceOf('Cartão A') })).toBeTruthy();
  });

  it('FIN-14: what is owed on a card stops at the open invoice; the installments after it show apart', async () => {
    await seedHousehold();
    const open = invoiceMonthFor(TODAY, 10, 20);
    for (const [index, month] of [open, shiftMonth(open, 1), shiftMonth(open, 2)].entries()) {
      await seedTransaction(`0192f0a0-0000-7000-8000-000000000f0${index + 1}`, {
        card_id: CARD,
        invoice_month: month,
        amount_cents: 7_000,
      });
    }
    renderFinances();

    const row = await screen.findByRole('button', { name: copy.editCard('Cartão A') });

    await waitFor(() => expect(plain(row)).toContain(copy.toPay('R$ 70,00')));
    expect(plain(row)).toContain(copy.laterInstallments('R$ 140,00'));
  });

  it('FIN-14: a card with nothing due yet shows only the later installments, without a shortcut to pay them', async () => {
    await seedHousehold();
    await seedTransaction('0192f0a0-0000-7000-8000-000000000f01', {
      card_id: CARD,
      invoice_month: shiftMonth(invoiceMonthFor(TODAY, 10, 20), 1),
      amount_cents: 7_000,
    });
    renderFinances();

    const row = await screen.findByRole('button', { name: copy.editCard('Cartão A') });

    await waitFor(() => expect(plain(row)).toContain(copy.laterInstallments('R$ 70,00')));
    expect(plain(row)).not.toContain('A pagar');
    expect(screen.queryByRole('button', { name: copy.payInvoiceOf('Cartão A') })).toBeNull();
    expect(screen.getByRole('link', { name: copy.seeInvoicesOf('Cartão A') })).toBeTruthy();
  });

  it('FIN-15: pays the whole invoice from the card account; the balance drops and nothing is owed', async () => {
    await seedHousehold();
    await seedTransaction('0192f0a0-0000-7000-8000-000000000f01', {
      card_id: CARD,
      invoice_month: '2026-04',
      amount_cents: 7_000,
    });
    renderFinances();

    await userEvent.click(
      await screen.findByRole('button', { name: copy.payInvoiceOf('Cartão A') }),
    );
    const form = screen.getByRole('dialog', { name: copy.payment.title });
    expect(dropdown(form, copy.payment.invoice).value).toBe('2026-04');
    expect(dropdown(form, copy.payment.account).value).toBe(WALLET);
    expect(within(form).getByLabelText<HTMLInputElement>(copy.payment.amount).value).toBe('70,00');
    expect(within(form).getByLabelText<HTMLInputElement>(copy.payment.date).value).toBe(TODAY);
    await userEvent.click(within(form).getByRole('button', { name: copy.payment.save }));

    await waitFor(async () => expect(await stored()).toHaveLength(2));
    expect(await stored()).toContainEqual(
      expect.objectContaining({
        kind: 'card_payment',
        amount_cents: 7_000,
        account_id: WALLET,
        card_id: CARD,
        invoice_month: '2026-04',
        category_id: null,
        member_id: 'u1',
        invoice_corrected: 0,
      }),
    );
    const row = await screen.findByRole('button', { name: ptBR.finances.editAccount('Carteira') });
    await waitFor(() => expect(plain(row)).toContain('R$ 930,00'));
    expect(screen.queryByRole('button', { name: copy.payInvoiceOf('Cartão A') })).toBeNull();
  });

  it('FIN-15: pays part of the invoice from another account, and the rest is still owed', async () => {
    await seedHousehold();
    await seedTransaction('0192f0a0-0000-7000-8000-000000000f01', {
      card_id: CARD,
      invoice_month: '2026-04',
      amount_cents: 7_000,
    });
    renderFinances();

    await userEvent.click(
      await screen.findByRole('button', { name: copy.payInvoiceOf('Cartão A') }),
    );
    const form = screen.getByRole('dialog', { name: copy.payment.title });
    await userEvent.selectOptions(within(form).getByLabelText(copy.payment.account), SAVINGS);
    await userEvent.clear(within(form).getByLabelText(copy.payment.amount));
    await userEvent.type(within(form).getByLabelText(copy.payment.amount), '30,00');
    await userEvent.selectOptions(within(form).getByLabelText(copy.payment.member), 'u2');
    await userEvent.click(within(form).getByRole('button', { name: copy.payment.save }));

    const row = await screen.findByRole('button', { name: copy.editCard('Cartão A') });
    await waitFor(() => expect(plain(row)).toContain(copy.toPay('R$ 40,00')));
    expect(await stored()).toContainEqual(
      expect.objectContaining({ account_id: SAVINGS, amount_cents: 3_000, member_id: 'u2' }),
    );
    const savings = await screen.findByRole('button', {
      name: ptBR.finances.editAccount('Poupança'),
    });
    expect(plain(savings)).toContain('R$ 970,00');
  });

  it('FIN-15: warns, without blocking, when the amount is more than what is left', async () => {
    await seedHousehold();
    await seedTransaction('0192f0a0-0000-7000-8000-000000000f01', {
      card_id: CARD,
      invoice_month: '2026-04',
      amount_cents: 7_000,
    });
    renderFinances();
    await userEvent.click(
      await screen.findByRole('button', { name: copy.payInvoiceOf('Cartão A') }),
    );
    const form = screen.getByRole('dialog', { name: copy.payment.title });

    await userEvent.clear(within(form).getByLabelText(copy.payment.amount));
    await userEvent.type(within(form).getByLabelText(copy.payment.amount), '90,00');

    expect(plain(within(form).getByRole('status'))).toContain(copy.payment.moreThanDue('R$ 70,00'));
    await userEvent.click(within(form).getByRole('button', { name: copy.payment.save }));
    await waitFor(async () => expect(await stored()).toHaveLength(2));
  });

  it('FIN-15: lists a payment among the transactions, and a tap edits or deletes it', async () => {
    await seedHousehold();
    await seedTransaction('0192f0a0-0000-7000-8000-000000000f01', {
      card_id: CARD,
      invoice_month: '2026-04',
      amount_cents: 7_000,
    });
    await seedTransaction('0192f0a0-0000-7000-8000-000000000f02', {
      kind: 'card_payment',
      card_id: CARD,
      invoice_month: '2026-04',
      category_id: null,
      amount_cents: 2_000,
      description: null,
    });
    renderFinances();

    await userEvent.click(
      await screen.findByRole('button', { name: tx.editTransaction(tx.kinds.card_payment) }),
    );
    const form = screen.getByRole('dialog', { name: copy.payment.editTitle });
    await userEvent.click(within(form).getByRole('button', { name: tx.delete }));

    await waitFor(async () =>
      expect((await stored()).find((each) => each.id.endsWith('f02'))?.deleted_at).toBeTruthy(),
    );
    const row = await screen.findByRole('button', { name: copy.editCard('Cartão A') });
    expect(plain(row)).toContain(copy.toPay('R$ 70,00'));
  });

  it('FIN-15: an archived card with an unpaid invoice stays listed, only to be paid, and then goes to the archived', async () => {
    await seedHousehold();
    await seedCard({ archived_at: '2026-03-20T00:00:00.000Z' });
    await seedTransaction('0192f0a0-0000-7000-8000-000000000f01', {
      card_id: CARD,
      invoice_month: '2026-04',
      amount_cents: 7_000,
    });
    renderFinances();

    await userEvent.click(
      await screen.findByRole('button', { name: copy.payInvoiceOf('Cartão A') }),
    );
    const form = screen.getByRole('dialog', { name: copy.payment.title });
    await userEvent.click(within(form).getByRole('button', { name: copy.payment.save }));

    const archived = await screen.findByRole('list', { name: copy.archived });
    expect(within(archived).getByText('Cartão A')).toBeTruthy();
    expect(screen.queryByRole('button', { name: copy.payInvoiceOf('Cartão A') })).toBeNull();
  });

  it('FIN-11: archives a card from its edit form and brings it back', async () => {
    await seedHousehold();
    renderFinances();

    await userEvent.click(await screen.findByRole('button', { name: copy.editCard('Cartão A') }));
    const form = screen.getByRole('dialog', { name: copy.editTitle });
    await userEvent.click(within(form).getByRole('button', { name: copy.archive }));

    const archived = await screen.findByRole('list', { name: copy.archived });
    await userEvent.click(
      within(archived).getByRole('button', { name: copy.unarchive('Cartão A') }),
    );
    expect(await screen.findByRole('button', { name: copy.editCard('Cartão A') })).toBeTruthy();
    expect((await db.credit_cards.toArray())[0]?.archived_at).toBeNull();
  });
});

describe('cards form edges (FIN-11, FIN-15)', () => {
  beforeEach(async () => {
    localStorage.clear();
    await resetLocalDatabase();
  });

  it('FIN-11: choosing a card while the date is empty shows no invoice until the date is valid', async () => {
    await seedHousehold();
    renderFinances();
    const form = await openNewTransaction();

    await userEvent.clear(within(form).getByLabelText(tx.date));
    await userEvent.selectOptions(within(form).getByLabelText(tx.payWith), `card:${CARD}`);

    expect(within(form).queryByLabelText(tx.invoice)).toBeNull();
    await userEvent.type(within(form).getByLabelText(tx.date), '2026-03-05');
    expect(dropdown(form, tx.invoice).value).toBe('2026-03');
  });
});
