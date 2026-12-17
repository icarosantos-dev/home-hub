import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../app/App';
import { ptBR } from '../../i18n/pt-BR';
import { SYNC_TABLES } from '../../../shared/schemas/sync';
import { CURSOR_TABLES_KEY, db } from '../../lib/db/database';
import { ME_REPLY, mockApi } from '../../test/mock-api';
import { resetLocalDatabase } from '../../test/reset-local-db';

vi.mock('../../pwa/useAppUpdate', () => ({
  useAppUpdate: () => ({ updateAvailable: false, update: vi.fn() }),
}));

const copy = ptBR.payables;
const ACCOUNT = '0192f0a0-0000-7000-8000-0000000000a1';
const HOUSING = '0192f0a0-0000-7000-8000-0000000000e1';
const SALARY = '0192f0a0-0000-7000-8000-0000000000e2';
const RULE = '0192f0a0-0000-7000-8000-0000000000f1';
const PAY_RULE = '0192f0a0-0000-7000-8000-0000000000f2';
const STAMPS = {
  created_at: '2026-01-01T00:00:00.000Z',
  client_updated_at: '2026-01-01T00:00:00.000Z',
  deleted_at: null,
};

/** Starts the app at a route. */
function renderAt(path = '/financas/a-pagar') {
  mockApi({ 'GET /api/me': { status: 200, body: { ...ME_REPLY, members: [ME_REPLY.user] } } });
  render(
    <MemoryRouter initialEntries={[path]}>
      <App appName="Casa" defaultThemeId="tema-a" />
    </MemoryRouter>,
  );
}

/** A rule saved directly in the local database. */
function seedRule(id: string, overrides: Record<string, unknown> = {}) {
  return db.recurring_rules.put({
    ...STAMPS,
    id,
    kind: 'expense',
    description: 'Internet',
    amount_cents: 10_000,
    category_id: HOUSING,
    account_id: ACCOUNT,
    card_id: null,
    member_id: ME_REPLY.user.id,
    tag_ids: '[]',
    frequency: 'monthly',
    day_of_month: 10,
    month_of_year: null,
    start_date: '2026-01-01',
    end_date: null,
    active: 1,
    ...overrides,
  });
}

/** A planned occurrence saved directly in the local database. */
function seedPlanned(id: string, date: string, overrides: Record<string, unknown> = {}) {
  return db.transactions.put({
    ...STAMPS,
    id,
    kind: 'expense',
    amount_cents: 10_000,
    reported_balance_cents: null,
    date,
    account_id: ACCOUNT,
    to_account_id: null,
    category_id: HOUSING,
    member_id: ME_REPLY.user.id,
    description: 'Internet',
    notes: null,
    card_id: null,
    invoice_month: null,
    invoice_corrected: 0,
    tag_ids: '[]',
    status: 'planned',
    recurring_rule_id: RULE,
    confirmed_at: null,
    ...overrides,
  });
}

/** Opens the confirmation of the planned transaction on a date. */
async function openBill(name = copy.confirmItem('Internet', '10/03/2026')) {
  await userEvent.click(await screen.findByRole('button', { name }));
  return screen.getByRole('dialog');
}

describe('contas a pagar', () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-03-10T15:00:00.000Z') });
    localStorage.clear();
    await resetLocalDatabase();
    await db.accounts.put({
      ...STAMPS,
      id: ACCOUNT,
      name: 'Conta',
      type: 'checking',
      opening_balance_cents: 0,
      opening_date: '2026-01-01',
      color: null,
      sort_order: 0,
      archived_at: null,
    });
    const category = { ...STAMPS, color: '#00796b', sort_order: 0, archived_at: null };
    await db.categories.bulkPut([
      { ...category, id: HOUSING, name: 'Moradia', kind: 'expense', icon: 'other' },
      { ...category, id: SALARY, name: 'Salário', kind: 'income', icon: 'salary' },
    ]);
    await db.meta.put({ key: CURSOR_TABLES_KEY, value: [...SYNC_TABLES] });
    await seedRule(RULE);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('FIN-18: is reached from Finanças', async () => {
    renderAt('/financas');

    await userEvent.click(await screen.findByRole('link', { name: copy.title }));

    expect(await screen.findByRole('heading', { name: copy.title })).toBeTruthy();
  });

  it('FIN-18: says so while nothing is planned', async () => {
    renderAt();

    expect(await screen.findByText(copy.empty)).toBeTruthy();
  });

  it('FIN-18: does not say there is nothing to pay before this phone has downloaded the bills', async () => {
    await db.meta.delete(CURSOR_TABLES_KEY);
    renderAt();

    expect(await screen.findByRole('heading', { name: copy.title })).toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(screen.queryByText(copy.empty)).toBeNull();
  });

  it('FIN-18: an overdue bill starts with the date of today, when the money is leaving', async () => {
    await seedPlanned('bill', '2026-02-10');
    renderAt();
    const form = await openBill(copy.confirmItem('Internet', '10/02/2026'));

    expect(within(form).getByLabelText<HTMLInputElement>(ptBR.transactions.date).value).toBe(
      '2026-03-10',
    );
  });

  it('FIN-18: says so when the bill was paid on the other phone while the form was open', async () => {
    await seedPlanned('bill', '2026-03-10');
    renderAt();
    const form = await openBill();
    await db.transactions.update('bill', { status: 'confirmed' });

    await userEvent.click(within(form).getByRole('button', { name: copy.pay }));

    expect(await screen.findByText(copy.notSaved)).toBeTruthy();
  });

  it('FIN-18: groups the bills into overdue, due within three days and later', async () => {
    await seedPlanned('late', '2026-02-10');
    await seedPlanned('now', '2026-03-10');
    await seedPlanned('later', '2026-04-10');
    renderAt();

    for (const [group, date] of [
      [copy.groups.expense.overdue, '10/02/2026'],
      [copy.groups.expense.due_soon, '10/03/2026'],
      [copy.groups.expense.upcoming, '10/04/2026'],
    ] as const) {
      const list = await screen.findByRole('list', { name: group });
      expect(within(list).getByRole('button').getAttribute('aria-label')).toContain(date);
    }
  });

  it('FIN-19: incomes have their own groups', async () => {
    await seedRule(PAY_RULE, { kind: 'income', description: 'Salário', category_id: SALARY });
    await seedPlanned('pay', '2026-03-10', {
      kind: 'income',
      description: 'Salário',
      category_id: SALARY,
      recurring_rule_id: PAY_RULE,
    });
    renderAt();

    expect(await screen.findByRole('list', { name: copy.groups.income.due_soon })).toBeTruthy();
    expect(screen.queryByRole('list', { name: copy.groups.expense.due_soon })).toBeNull();
  });

  it('FIN-18: confirming starts from the estimate and saves what was really paid', async () => {
    await seedPlanned('bill', '2026-03-10');
    renderAt();
    const form = await openBill();

    const amount = within(form).getByLabelText<HTMLInputElement>(ptBR.transactions.amount);
    expect(amount.value).toBe('100,00');
    await userEvent.clear(amount);
    await userEvent.type(amount, '109,90');
    await userEvent.click(within(form).getByRole('button', { name: copy.pay }));

    await waitFor(async () =>
      expect(await db.transactions.get('bill')).toMatchObject({
        status: 'confirmed',
        amount_cents: 10_990,
        date: '2026-03-10',
      }),
    );
    expect(await screen.findByText(copy.empty)).toBeTruthy();
  });

  it('FIN-18: a bill paid before it is due starts with the date of today', async () => {
    await seedPlanned('bill', '2026-03-12');
    renderAt();
    const form = await openBill(copy.confirmItem('Internet', '12/03/2026'));

    expect(within(form).getByLabelText<HTMLInputElement>(ptBR.transactions.date).value).toBe(
      '2026-03-10',
    );
  });

  it('FIN-13, FIN-18: a subscription on a card starts with the date it was charged, so it stays on its invoice', async () => {
    const card = '0192f0a0-0000-7000-8000-0000000000d1';
    await db.credit_cards.put({
      ...STAMPS,
      id: card,
      name: 'Cartão',
      closing_day: 8,
      due_day: 20,
      payment_account_id: ACCOUNT,
      limit_cents: null,
      color: null,
      sort_order: 0,
      archived_at: null,
    });
    await seedPlanned('subscription', '2026-03-05', { card_id: card, invoice_month: '2026-03' });
    renderAt();
    const form = await openBill(copy.confirmItem('Internet', '05/03/2026'));

    expect(within(form).getByLabelText<HTMLInputElement>(ptBR.transactions.date).value).toBe(
      '2026-03-05',
    );
    await userEvent.click(within(form).getByRole('button', { name: copy.pay }));

    await waitFor(async () =>
      expect(await db.transactions.get('subscription')).toMatchObject({
        status: 'confirmed',
        invoice_month: '2026-03',
      }),
    );
  });

  it('FIN-19: an income is confirmed as received', async () => {
    await seedRule(PAY_RULE, { kind: 'income', description: 'Salário', category_id: SALARY });
    await seedPlanned('pay', '2026-03-10', {
      kind: 'income',
      description: 'Salário',
      category_id: SALARY,
      recurring_rule_id: PAY_RULE,
    });
    renderAt();
    const form = await openBill(copy.confirmItem('Salário', '10/03/2026'));

    await userEvent.click(within(form).getByRole('button', { name: copy.receive }));

    await waitFor(async () => expect((await db.transactions.get('pay'))?.status).toBe('confirmed'));
  });

  it('FIN-18: cancelling leaves the bill as it was', async () => {
    await seedPlanned('bill', '2026-03-10');
    renderAt();
    const form = await openBill();

    await userEvent.click(within(form).getByRole('button', { name: ptBR.transactions.cancel }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect((await db.transactions.get('bill'))?.status).toBe('planned');
  });

  it('FIN-18: a month can be skipped, and the skip undone', async () => {
    await seedPlanned('bill', '2026-03-10');
    renderAt();
    const form = await openBill();

    await userEvent.click(within(form).getByRole('button', { name: copy.skip }));
    expect(await screen.findByText(copy.empty)).toBeTruthy();

    await userEvent.click(await screen.findByRole('button', { name: ptBR.common.undo }));

    expect(await screen.findByRole('list', { name: copy.groups.expense.due_soon })).toBeTruthy();
  });
});
