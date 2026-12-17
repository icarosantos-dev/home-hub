import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../app/App';
import { todayInTimeZone } from '../../../shared/date';
import { ptBR } from '../../i18n/pt-BR';
import { db } from '../../lib/db/database';
import { ME_REPLY, mockApi } from '../../test/mock-api';
import { resetLocalDatabase } from '../../test/reset-local-db';

vi.mock('../../pwa/useAppUpdate', () => ({
  useAppUpdate: () => ({ updateAvailable: false, update: vi.fn() }),
}));

const copy = ptBR.recurring;
const ACCOUNT = '0192f0a0-0000-7000-8000-0000000000a1';
const CARD = '0192f0a0-0000-7000-8000-0000000000d1';
const HOUSING = '0192f0a0-0000-7000-8000-0000000000e1';
const SALARY = '0192f0a0-0000-7000-8000-0000000000e2';
const RULE = '0192f0a0-0000-7000-8000-0000000000f1';
const STAMPS = {
  created_at: '2026-03-01T00:00:00.000Z',
  client_updated_at: '2026-03-01T00:00:00.000Z',
  deleted_at: null,
};

/** Starts the app at a route with a phone that has no signal after the session check. */
function renderAt(path = '/financas/recorrentes') {
  mockApi({ 'GET /api/me': { status: 200, body: { ...ME_REPLY, members: [ME_REPLY.user] } } });
  render(
    <MemoryRouter initialEntries={[path]}>
      <App appName="Casa" defaultThemeId="tema-a" />
    </MemoryRouter>,
  );
}

/** An account, a card and one category of each kind, as if they had been synced. */
async function seedHousehold() {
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
  await db.credit_cards.put({
    ...STAMPS,
    id: CARD,
    name: 'Cartão',
    closing_day: 10,
    due_day: 20,
    payment_account_id: ACCOUNT,
    limit_cents: null,
    color: null,
    sort_order: 0,
    archived_at: null,
  });
  const category = { ...STAMPS, color: '#00796b', sort_order: 0, archived_at: null };
  await db.categories.put({
    ...category,
    id: HOUSING,
    name: 'Moradia',
    kind: 'expense',
    icon: 'other',
  });
  await db.categories.put({
    ...category,
    id: SALARY,
    name: 'Salário',
    kind: 'income',
    icon: 'salary',
  });
}

/** A monthly rule saved directly in the local database. */
function seedRule(overrides: Record<string, unknown> = {}) {
  return db.recurring_rules.put({
    ...STAMPS,
    id: RULE,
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

/** Opens the form of a new rule and waits for it. */
async function openNew() {
  await userEvent.click(await screen.findByRole('button', { name: copy.newRule }));
  return screen.getByRole('dialog', { name: copy.newRule });
}

/** Opens the rule called Internet for editing. */
async function openInternet() {
  await userEvent.click(await screen.findByRole('button', { name: copy.editRule('Internet') }));
  return screen.getByRole('dialog', { name: copy.editTitle });
}

const rules = () => db.recurring_rules.toArray();

describe('recurring rules screen', () => {
  beforeEach(async () => {
    localStorage.clear();
    await resetLocalDatabase();
    await seedHousehold();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('FIN-16: is reached from Finanças', async () => {
    renderAt('/financas');

    await userEvent.click(await screen.findByRole('link', { name: copy.title }));

    expect(await screen.findByRole('heading', { name: copy.title })).toBeTruthy();
  });

  it('FIN-16: says so while there is none', async () => {
    renderAt();

    expect(await screen.findByText(copy.empty)).toBeTruthy();
  });

  it('FIN-16: creates a monthly expense paid from an account, without signal', async () => {
    renderAt();
    const form = await openNew();

    await userEvent.type(within(form).getByLabelText(copy.description), '  Aluguel  ');
    await userEvent.type(within(form).getByLabelText(copy.amount), '1500');
    await userEvent.selectOptions(within(form).getByLabelText(copy.category), 'Moradia');
    await userEvent.clear(within(form).getByLabelText(copy.day));
    await userEvent.type(within(form).getByLabelText(copy.day), '5');
    await userEvent.click(within(form).getByRole('button', { name: copy.save }));

    await waitFor(async () => expect(await rules()).toHaveLength(1));
    expect(await rules()).toMatchObject([
      {
        kind: 'expense',
        description: 'Aluguel',
        amount_cents: 150_000,
        category_id: HOUSING,
        account_id: ACCOUNT,
        card_id: null,
        member_id: ME_REPLY.user.id,
        frequency: 'monthly',
        day_of_month: 5,
        month_of_year: null,
        start_date: todayInTimeZone(new Date(), ME_REPLY.household.timezone),
        end_date: null,
        active: 1,
      },
    ]);
    expect(await db.outbox.where('recordId').notEqual('').count()).toBeGreaterThan(0);
  });

  it('FIN-16: an expense on a card keeps the payment account of the card', async () => {
    renderAt();
    const form = await openNew();

    await userEvent.type(within(form).getByLabelText(copy.description), 'Assinatura');
    await userEvent.type(within(form).getByLabelText(copy.amount), '39,90');
    await userEvent.selectOptions(within(form).getByLabelText(copy.payWith), 'Cartão');
    await userEvent.selectOptions(within(form).getByLabelText(copy.category), 'Moradia');
    await userEvent.click(within(form).getByRole('button', { name: copy.save }));

    await waitFor(async () =>
      expect(await rules()).toMatchObject([{ card_id: CARD, account_id: ACCOUNT }]),
    );
  });

  it('FIN-16: a yearly income has a month, an income category and no card', async () => {
    renderAt();
    const form = await openNew();

    await userEvent.click(within(form).getByRole('button', { name: copy.kinds.income }));
    expect(within(form).queryByRole('option', { name: 'Cartão' })).toBeNull();
    await userEvent.type(within(form).getByLabelText(copy.description), 'Bônus');
    await userEvent.type(within(form).getByLabelText(copy.amount), '2000');
    await userEvent.selectOptions(within(form).getByLabelText(copy.category), 'Salário');
    await userEvent.selectOptions(within(form).getByLabelText(copy.frequency), 'yearly');
    await userEvent.selectOptions(within(form).getByLabelText(copy.month), '12');
    await userEvent.click(within(form).getByRole('button', { name: copy.save }));

    await waitFor(async () =>
      expect(await rules()).toMatchObject([
        {
          kind: 'income',
          frequency: 'yearly',
          month_of_year: 12,
          category_id: SALARY,
          card_id: null,
        },
      ]),
    );
  });

  it.each([
    ['a blank description', { description: ' ', amount: '10', day: '5' }, copy.invalidDescription],
    ['no amount', { description: 'Luz', amount: '', day: '5' }, ptBR.transactions.invalidAmount],
    ['day 32', { description: 'Luz', amount: '10', day: '32' }, copy.invalidDay],
  ])('SEG-02: does not save %s', async (_what, typed, message) => {
    renderAt();
    const form = await openNew();

    await userEvent.type(within(form).getByLabelText(copy.description), typed.description);
    if (typed.amount !== '') {
      await userEvent.type(within(form).getByLabelText(copy.amount), typed.amount);
    }
    await userEvent.selectOptions(within(form).getByLabelText(copy.category), 'Moradia');
    await userEvent.clear(within(form).getByLabelText(copy.day));
    await userEvent.type(within(form).getByLabelText(copy.day), typed.day);
    await userEvent.click(within(form).getByRole('button', { name: copy.save }));

    expect((await within(form).findByRole('alert')).textContent).toBe(message);
    expect(await rules()).toEqual([]);
  });

  it('FIN-16: does not save a rule with no category', async () => {
    renderAt();
    const form = await openNew();

    await userEvent.type(within(form).getByLabelText(copy.description), 'Luz');
    await userEvent.type(within(form).getByLabelText(copy.amount), '10');
    await userEvent.click(within(form).getByRole('button', { name: copy.save }));

    expect((await within(form).findByRole('alert')).textContent).toBe(
      ptBR.transactions.chooseCategoryFirst,
    );
  });

  it('FIN-16: does not save a rule that ends before it starts', async () => {
    await seedRule();
    renderAt();
    const form = await openInternet();

    await userEvent.type(within(form).getByLabelText(copy.endDate), '2025-12-31');
    await userEvent.click(within(form).getByRole('button', { name: copy.save }));

    expect((await within(form).findByRole('alert')).textContent).toBe(copy.endBeforeStart);
  });

  it('FIN-16: edits the estimate of a rule; its kind cannot change', async () => {
    await seedRule();
    renderAt();
    const form = await openInternet();

    expect(within(form).queryByRole('button', { name: copy.kinds.income })).toBeNull();
    await userEvent.clear(within(form).getByLabelText(copy.amount));
    await userEvent.type(within(form).getByLabelText(copy.amount), '120');
    await userEvent.click(within(form).getByRole('button', { name: copy.save }));

    await waitFor(async () => expect(await rules()).toMatchObject([{ amount_cents: 12_000 }]));
  });

  it('FIN-16: pauses a rule and puts it back', async () => {
    await seedRule();
    renderAt();

    await userEvent.click(within(await openInternet()).getByRole('button', { name: copy.pause }));
    await screen.findByText(new RegExp(copy.paused));
    expect(await rules()).toMatchObject([{ active: 0 }]);

    await userEvent.click(within(await openInternet()).getByRole('button', { name: copy.resume }));

    await waitFor(async () => expect(await rules()).toMatchObject([{ active: 1 }]));
  });

  it('FIN-16: a paused rule that has ended asks for a new end date instead of offering to resume', async () => {
    await seedRule({ active: 0, end_date: '2026-02-28' });
    renderAt();
    const form = await openInternet();

    expect(within(form).queryByRole('button', { name: copy.resume })).toBeNull();
    expect(within(form).getByText(copy.endedHint)).toBeTruthy();
  });

  it('SEG-02: does not save a start date more than a year back, which would create a pile of overdue bills', async () => {
    renderAt();
    const form = await openNew();

    await userEvent.type(within(form).getByLabelText(copy.description), 'Luz');
    await userEvent.type(within(form).getByLabelText(copy.amount), '10');
    await userEvent.selectOptions(within(form).getByLabelText(copy.category), 'Moradia');
    await userEvent.clear(within(form).getByLabelText(copy.startDate));
    await userEvent.type(within(form).getByLabelText(copy.startDate), '2001-01-10');
    await userEvent.click(within(form).getByRole('button', { name: copy.save }));

    expect((await within(form).findByRole('alert')).textContent).toBe(copy.startTooOld);
    expect(await rules()).toEqual([]);
  });

  it('FIN-16: on a phone still downloading its accounts, a new rule can be saved once they arrive', async () => {
    const account = await db.accounts.get(ACCOUNT);
    await db.accounts.clear();
    renderAt();
    expect(await screen.findByText(ptBR.transactions.needAccount)).toBeTruthy();
    expect(screen.queryByRole('button', { name: copy.newRule })).toBeNull();

    if (account === undefined) throw new Error('the account was not seeded');
    await db.accounts.put(account);
    const form = await openNew();
    await userEvent.type(within(form).getByLabelText(copy.description), 'Luz');
    await userEvent.type(within(form).getByLabelText(copy.amount), '10');
    await userEvent.selectOptions(within(form).getByLabelText(copy.category), 'Moradia');
    await userEvent.click(within(form).getByRole('button', { name: copy.save }));

    await waitFor(async () => expect(await rules()).toMatchObject([{ account_id: ACCOUNT }]));
  });

  it('FIN-16: deleting asks once more before it does anything', async () => {
    await seedRule();
    renderAt();
    const form = await openInternet();

    await userEvent.click(within(form).getByRole('button', { name: copy.delete }));
    expect((await rules())[0]?.deleted_at).toBeNull();
    await userEvent.click(within(form).getByRole('button', { name: copy.confirmDelete }));

    expect(await screen.findByText(copy.empty)).toBeTruthy();
  });

  it('FIN-17: a planned transaction is not in the statement nor in the totals', async () => {
    const today = todayInTimeZone(new Date(), ME_REPLY.household.timezone);
    const movement = {
      ...STAMPS,
      kind: 'expense',
      amount_cents: 4_321,
      date: today,
      account_id: ACCOUNT,
      to_account_id: null,
      category_id: HOUSING,
      member_id: ME_REPLY.user.id,
      tag_ids: '[]',
      card_id: null,
      invoice_month: null,
    };
    await db.transactions.put({
      ...movement,
      id: 'real',
      description: 'Feira',
      status: 'confirmed',
    });
    await db.transactions.put({
      ...movement,
      id: 'expected',
      description: 'Internet prevista',
      status: 'planned',
      recurring_rule_id: RULE,
    });
    renderAt('/financas');

    expect(await screen.findByText('Feira')).toBeTruthy();
    expect(screen.queryByText('Internet prevista')).toBeNull();
  });
});
