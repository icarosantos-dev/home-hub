import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatCalendarDate, todayInTimeZone } from '../../../shared/date';
import { monthOf } from '../../../shared/statement';
import { App } from '../../app/App';
import { ptBR } from '../../i18n/pt-BR';
import { db } from '../../lib/db/database';
import { ME_REPLY, mockApi } from '../../test/mock-api';
import { resetLocalDatabase } from '../../test/reset-local-db';

vi.mock('../../pwa/useAppUpdate', () => ({
  useAppUpdate: () => ({ updateAvailable: false, update: vi.fn() }),
}));

const copy = ptBR.transactions;
const WALLET = '0192f0a0-0000-7000-8000-0000000000a1';
const SAVINGS = '0192f0a0-0000-7000-8000-0000000000a2';
const MARKET = '0192f0a0-0000-7000-8000-0000000000c1';
const SALARY = '0192f0a0-0000-7000-8000-0000000000c2';
const TODAY = todayInTimeZone(new Date(), ME_REPLY.household.timezone);
const THIS_MONTH = monthOf(TODAY);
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

/** Saves an account directly in the local database, as if it had been synced. */
function seedAccount(id: string, name: string, overrides: Record<string, unknown> = {}) {
  return db.accounts.put({
    id,
    name,
    type: 'wallet',
    opening_balance_cents: 10_000,
    opening_date: '2026-03-01',
    color: null,
    sort_order: id === WALLET ? 0 : 1,
    archived_at: null,
    created_at: '2026-03-01T00:00:00.000Z',
    client_updated_at: '2026-03-01T00:00:00.000Z',
    deleted_at: null,
    ...overrides,
  });
}

/** Saves a category directly in the local database. */
function seedCategory(id: string, name: string, kind: string, overrides = {}) {
  return db.categories.put({
    id,
    name,
    kind,
    icon: 'other',
    color: '#455a64',
    sort_order: 0,
    archived_at: null,
    created_at: '2026-03-01T00:00:00.000Z',
    client_updated_at: '2026-03-01T00:00:00.000Z',
    deleted_at: null,
    ...overrides,
  });
}

/** Saves a transaction directly in the local database. */
function seedTransaction(id: string, overrides: Record<string, unknown> = {}) {
  return db.transactions.put({
    id,
    kind: 'expense',
    amount_cents: 2_590,
    date: TODAY,
    account_id: WALLET,
    to_account_id: null,
    category_id: MARKET,
    member_id: 'u1',
    description: 'Feira',
    notes: null,
    status: 'confirmed',
    created_at: '2026-03-10T10:00:00.000Z',
    client_updated_at: '2026-03-10T10:00:00.000Z',
    deleted_at: null,
    ...overrides,
  });
}

/** A household with two accounts and one category of each kind. */
async function seedHousehold() {
  await seedAccount(WALLET, 'Carteira');
  await seedAccount(SAVINGS, 'Poupança');
  await seedCategory(MARKET, 'Mercado', 'expense');
  await seedCategory(SALARY, 'Salário', 'income');
}

/** Text with the non-breaking spaces of the currency format turned into plain ones. */
const plain = (element: HTMLElement) => (element.textContent ?? '').replaceAll(/\s/gu, ' ');

/** Opens the form of a new transaction. */
async function openNewTransaction() {
  await userEvent.click(await screen.findByRole('button', { name: copy.newTransaction }));
  return screen.getByRole('dialog', { name: copy.newTransaction });
}

/** A drop-down of the form, read by its label. */
function dropdown(form: HTMLElement, label: string): HTMLSelectElement {
  const element = within(form).getByLabelText(label);
  if (!(element instanceof HTMLSelectElement)) throw new Error(`${label} is not a drop-down`);
  return element;
}

/** The transactions of the local database. */
const stored = () => db.transactions.toArray();

describe('transactions screen', () => {
  beforeEach(async () => {
    localStorage.clear();
    await resetLocalDatabase();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('FIN-02: asks for an account first when there is none, instead of offering a form that cannot save', async () => {
    renderFinances();

    expect(await screen.findByText(copy.needAccount)).toBeTruthy();
    expect(screen.queryByRole('button', { name: copy.newTransaction })).toBeNull();
  });

  it('FIN-02: opens ready to type the amount on a numeric keyboard, with today, the first account and me', async () => {
    await seedHousehold();
    renderFinances();

    const form = await openNewTransaction();

    const amount = within(form).getByLabelText(copy.amount);
    expect(amount.getAttribute('inputmode')).toBe('decimal');
    expect(document.activeElement).toBe(amount);
    expect(within(form).getByLabelText<HTMLInputElement>(copy.date).value).toBe(TODAY);
    expect(dropdown(form, copy.payWith).value).toBe(`account:${WALLET}`);
    expect(dropdown(form, copy.member.expense).value).toBe('u1');
  });

  it('FIN-02: saves an expense with the amount, the category and one more tap, without signal', async () => {
    await seedHousehold();
    renderFinances();
    const form = await openNewTransaction();

    await userEvent.type(within(form).getByLabelText(copy.amount), '25,90');
    await userEvent.selectOptions(within(form).getByLabelText(copy.category), MARKET);
    await userEvent.click(within(form).getByRole('button', { name: copy.save }));

    expect(
      await screen.findByRole('button', { name: copy.editTransaction('Mercado') }),
    ).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await stored()).toMatchObject([
      {
        kind: 'expense',
        amount_cents: 2_590,
        date: TODAY,
        account_id: WALLET,
        to_account_id: null,
        category_id: MARKET,
        member_id: 'u1',
        description: null,
        status: 'confirmed',
        tag_ids: '[]',
        card_id: null,
      },
    ]);
    expect(await db.outbox.count()).toBe(1);
  });

  it('FIN-02: the account balance and the total follow the new expense', async () => {
    await seedHousehold();
    renderFinances();
    const form = await openNewTransaction();

    await userEvent.type(within(form).getByLabelText(copy.amount), '25,90');
    await userEvent.selectOptions(within(form).getByLabelText(copy.category), MARKET);
    await userEvent.click(within(form).getByRole('button', { name: copy.save }));

    const row = await screen.findByRole('button', { name: ptBR.finances.editAccount('Carteira') });
    await waitFor(() => expect(plain(row)).toContain('R$ 74,10'));
    expect(plain(screen.getByTestId('accounts-total'))).toContain('R$ 174,10');
  });

  it('FIN-02: offers first the account of the last expense, and only accounts and categories in use', async () => {
    await seedHousehold();
    await seedAccount('0192f0a0-0000-7000-8000-0000000000a3', 'Antiga', {
      archived_at: '2026-03-05T00:00:00.000Z',
    });
    await seedCategory('0192f0a0-0000-7000-8000-0000000000c3', 'Velha', 'expense', {
      archived_at: '2026-03-05T00:00:00.000Z',
    });
    await seedTransaction('0192f0a0-0000-7000-8000-000000000f01', { account_id: SAVINGS });
    renderFinances();

    const form = await openNewTransaction();

    expect(dropdown(form, copy.payWith).value).toBe(`account:${SAVINGS}`);
    const accounts = within(within(form).getByLabelText(copy.payWith)).getAllByRole('option');
    expect(accounts.map((option) => option.textContent)).toEqual(['Carteira', 'Poupança']);
    const categories = within(within(form).getByLabelText(copy.category)).getAllByRole('option');
    expect(categories.map((option) => option.textContent)).toEqual([
      copy.chooseCategory,
      'Mercado',
    ]);
  });

  it('FIN-02: takes the description and who paid', async () => {
    await seedHousehold();
    renderFinances();
    const form = await openNewTransaction();

    await userEvent.type(within(form).getByLabelText(copy.amount), '10');
    await userEvent.selectOptions(within(form).getByLabelText(copy.category), MARKET);
    await userEvent.selectOptions(within(form).getByLabelText(copy.member.expense), 'u2');
    await userEvent.type(within(form).getByLabelText(copy.description), '  Pão   e leite ');
    await userEvent.click(within(form).getByRole('button', { name: copy.save }));

    await screen.findByRole('button', { name: copy.editTransaction('Pão e leite') });
    expect(await stored()).toMatchObject([{ member_id: 'u2', description: 'Pão e leite' }]);
  });

  it('FIN-03: saves an income with an income category and says who received it', async () => {
    await seedHousehold();
    renderFinances();
    const form = await openNewTransaction();

    await userEvent.click(within(form).getByRole('button', { name: copy.kinds.income }));
    await userEvent.type(within(form).getByLabelText(copy.amount), '3.000');
    const categories = within(form).getByLabelText(copy.category);
    expect(within(categories).queryByRole('option', { name: 'Mercado' })).toBeNull();
    await userEvent.selectOptions(categories, SALARY);
    await userEvent.click(within(form).getByRole('button', { name: copy.save }));

    await screen.findByRole('button', { name: copy.editTransaction('Salário') });
    expect(await stored()).toMatchObject([
      { kind: 'income', amount_cents: 300_000, category_id: SALARY, account_id: WALLET },
    ]);
    const row = await screen.findByRole('button', { name: ptBR.finances.editAccount('Carteira') });
    await waitFor(() => expect(plain(row)).toContain('R$ 3.100,00'));
  });

  it('FIN-04: moves money between two accounts without a category, and the total does not change', async () => {
    await seedHousehold();
    renderFinances();
    const form = await openNewTransaction();

    await userEvent.click(within(form).getByRole('button', { name: copy.kinds.transfer }));
    expect(within(form).queryByLabelText(copy.category)).toBeNull();
    await userEvent.type(within(form).getByLabelText(copy.amount), '40');
    await userEvent.selectOptions(within(form).getByLabelText(copy.fromAccount), WALLET);
    await userEvent.selectOptions(within(form).getByLabelText(copy.toAccount), SAVINGS);
    await userEvent.click(within(form).getByRole('button', { name: copy.save }));

    await screen.findByRole('button', { name: copy.editTransaction(copy.kinds.transfer) });
    expect(await stored()).toMatchObject([
      { kind: 'transfer', account_id: WALLET, to_account_id: SAVINGS, category_id: null },
    ]);
    const wallet = await screen.findByRole('button', {
      name: ptBR.finances.editAccount('Carteira'),
    });
    const savings = screen.getByRole('button', { name: ptBR.finances.editAccount('Poupança') });
    await waitFor(() => expect(plain(wallet)).toContain('R$ 60,00'));
    expect(plain(savings)).toContain('R$ 140,00');
    expect(plain(screen.getByTestId('accounts-total'))).toContain('R$ 200,00');
  });

  it('FIN-04: does not move money to the same account', async () => {
    await seedHousehold();
    renderFinances();
    const form = await openNewTransaction();
    await userEvent.click(within(form).getByRole('button', { name: copy.kinds.transfer }));
    await userEvent.type(within(form).getByLabelText(copy.amount), '40');
    await userEvent.selectOptions(within(form).getByLabelText(copy.fromAccount), WALLET);
    await userEvent.selectOptions(within(form).getByLabelText(copy.toAccount), WALLET);

    await userEvent.click(within(form).getByRole('button', { name: copy.save }));

    expect(within(form).getByRole('alert').textContent).toBe(copy.sameAccount);
    expect(await stored()).toEqual([]);
  });

  it.each([
    ['no amount', '', copy.invalidAmount],
    ['zero', '0', copy.invalidAmount],
    ['text', 'dez', copy.invalidAmount],
    ['a fraction of a cent', '10,999', copy.invalidAmount],
    ['a negative amount', '-5', copy.invalidAmount],
    ['more than R$ 10 million', '10.000.000,01', copy.invalidAmount],
  ])('FIN-02: does not save %s and says why', async (_label, typed, message) => {
    await seedHousehold();
    renderFinances();
    const form = await openNewTransaction();
    if (typed !== '') await userEvent.type(within(form).getByLabelText(copy.amount), typed);
    await userEvent.selectOptions(within(form).getByLabelText(copy.category), MARKET);

    await userEvent.click(within(form).getByRole('button', { name: copy.save }));

    expect(within(form).getByRole('alert').textContent).toBe(message);
    expect(await stored()).toEqual([]);
  });

  it('FIN-02: does not save without a category, a date or with a description the server would refuse', async () => {
    await seedHousehold();
    renderFinances();
    const form = await openNewTransaction();
    await userEvent.type(within(form).getByLabelText(copy.amount), '10');

    await userEvent.click(within(form).getByRole('button', { name: copy.save }));
    expect(within(form).getByRole('alert').textContent).toBe(copy.chooseCategoryFirst);

    await userEvent.selectOptions(within(form).getByLabelText(copy.category), MARKET);
    await userEvent.clear(within(form).getByLabelText(copy.date));
    await userEvent.click(within(form).getByRole('button', { name: copy.save }));
    expect(within(form).getByRole('alert').textContent).toBe(copy.invalidDate);

    await userEvent.type(within(form).getByLabelText(copy.date), TODAY);
    await userEvent.click(within(form).getByLabelText(copy.description));
    await userEvent.paste('linha\u007f');
    await userEvent.click(within(form).getByRole('button', { name: copy.save }));
    expect(within(form).getByRole('alert').textContent).toBe(copy.invalidDescription);
    expect(await stored()).toEqual([]);
  });

  it('FIN-02: does not save a date before the account existed, since the balance would ignore it', async () => {
    await seedHousehold();
    renderFinances();
    const form = await openNewTransaction();
    await userEvent.type(within(form).getByLabelText(copy.amount), '10');
    await userEvent.selectOptions(within(form).getByLabelText(copy.category), MARKET);
    await userEvent.clear(within(form).getByLabelText(copy.date));
    await userEvent.type(within(form).getByLabelText(copy.date), '2026-02-28');

    await userEvent.click(within(form).getByRole('button', { name: copy.save }));

    expect(within(form).getByRole('alert').textContent).toBe(copy.beforeOpening('01/03/2026'));
    expect(await stored()).toEqual([]);
  });

  it('FIN-04: a transfer to an account put away leaves the total, as archiving it already does', async () => {
    await seedHousehold();
    await seedAccount('0192f0a0-0000-7000-8000-0000000000a3', 'Antiga', {
      archived_at: '2026-03-05T00:00:00.000Z',
    });
    await seedTransaction('0192f0a0-0000-7000-8000-000000000f01', {
      kind: 'transfer',
      to_account_id: '0192f0a0-0000-7000-8000-0000000000a3',
      category_id: null,
      description: null,
      amount_cents: 4_000,
    });
    renderFinances();

    const total = await screen.findByTestId('accounts-total');

    await waitFor(() => expect(plain(total)).toContain('R$ 160,00'));
  });

  it('FIN-05: lists the latest first, with what each one is, and tells the empty list', async () => {
    await seedHousehold();
    renderFinances();
    expect(await screen.findByText(copy.empty)).toBeTruthy();
    await seedTransaction('0192f0a0-0000-7000-8000-000000000f01', {
      description: 'Antiga',
      date: `${THIS_MONTH}-02`,
    });
    await seedTransaction('0192f0a0-0000-7000-8000-000000000f02', {
      description: 'Recente',
      date: `${THIS_MONTH}-20`,
    });

    const list = await screen.findByRole('list', { name: copy.title });

    const rows = within(list).getAllByRole('button');
    expect(rows.map((row) => row.getAttribute('aria-label'))).toEqual([
      copy.editTransaction('Recente'),
      copy.editTransaction('Antiga'),
    ]);
    expect(within(list).getAllByRole('heading')[0]?.textContent).toBe(
      formatCalendarDate(`${THIS_MONTH}-20`),
    );
    expect(plain(rows[0] as HTMLElement)).toContain('Carteira');
    expect(plain(rows[0] as HTMLElement)).toContain('R$ 25,90');
  });

  it('FIN-05: edits an amount, a category and the day, and the balance follows', async () => {
    await seedHousehold();
    await seedTransaction('0192f0a0-0000-7000-8000-000000000f01');
    renderFinances();
    await userEvent.click(
      await screen.findByRole('button', { name: copy.editTransaction('Feira') }),
    );
    const form = screen.getByRole('dialog', { name: copy.editTitle });

    expect(within(form).queryByRole('button', { name: copy.kinds.income })).toBeNull();
    const amount = within(form).getByLabelText<HTMLInputElement>(copy.amount);
    expect(amount.value).toBe('25,90');
    await userEvent.clear(amount);
    await userEvent.type(amount, '30');
    await userEvent.click(within(form).getByRole('button', { name: copy.save }));

    const wallet = await screen.findByRole('button', {
      name: ptBR.finances.editAccount('Carteira'),
    });
    await waitFor(() => expect(plain(wallet)).toContain('R$ 70,00'));
    expect(await stored()).toMatchObject([{ amount_cents: 3_000, kind: 'expense' }]);
    expect(await db.outbox.count()).toBe(1);
  });

  it('FIN-05: still shows the archived account and category an old transaction uses', async () => {
    await seedHousehold();
    await seedAccount('0192f0a0-0000-7000-8000-0000000000a3', 'Antiga', {
      archived_at: '2026-03-05T00:00:00.000Z',
    });
    await seedCategory('0192f0a0-0000-7000-8000-0000000000c3', 'Velha', 'expense', {
      archived_at: '2026-03-05T00:00:00.000Z',
    });
    await seedTransaction('0192f0a0-0000-7000-8000-000000000f01', {
      account_id: '0192f0a0-0000-7000-8000-0000000000a3',
      category_id: '0192f0a0-0000-7000-8000-0000000000c3',
    });
    renderFinances();

    await userEvent.click(
      await screen.findByRole('button', { name: copy.editTransaction('Feira') }),
    );
    const form = screen.getByRole('dialog', { name: copy.editTitle });

    const account = dropdown(form, copy.payWith);
    expect(account.selectedOptions[0]?.textContent).toBe('Antiga');
    const category = dropdown(form, copy.category);
    expect(category.selectedOptions[0]?.textContent).toBe('Velha');
  });

  it('FIN-05: deletes with desfazer, and the delete is only held, not sent, during the 5 seconds', async () => {
    await seedHousehold();
    await seedTransaction('0192f0a0-0000-7000-8000-000000000f01');
    renderFinances();
    await userEvent.click(
      await screen.findByRole('button', { name: copy.editTransaction('Feira') }),
    );

    await userEvent.click(screen.getByRole('button', { name: copy.delete }));

    expect(await screen.findByText(copy.deleted)).toBeTruthy();
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: copy.editTransaction('Feira') })).toBeNull(),
    );
    const held = await db.outbox.toArray();
    expect(held).toMatchObject([{ table: 'transactions', op: 'delete' }]);
    expect(held[0]?.holdUntil ?? 0).toBeGreaterThan(Date.now());
    const wallet = screen.getByRole('button', { name: ptBR.finances.editAccount('Carteira') });
    expect(plain(wallet)).toContain('R$ 100,00');

    await userEvent.click(screen.getByRole('button', { name: ptBR.common.undo }));

    expect(await screen.findByRole('button', { name: copy.editTransaction('Feira') })).toBeTruthy();
    expect(await db.outbox.count()).toBe(0);
  });

  it('FIN-02: the first account is offered even with no transaction, and a deleted one is not listed', async () => {
    await seedHousehold();
    await seedTransaction('0192f0a0-0000-7000-8000-000000000f01', {
      deleted_at: '2026-03-11T00:00:00.000Z',
    });
    renderFinances();

    expect(await screen.findByText(copy.empty)).toBeTruthy();
    expect(screen.queryByRole('button', { name: copy.editTransaction('Feira') })).toBeNull();
  });
});
