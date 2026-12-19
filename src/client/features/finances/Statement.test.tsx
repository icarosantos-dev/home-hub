import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatCalendarDate, todayInTimeZone } from '../../../shared/date';
import { shiftMonth } from '../../../shared/invoice';
import { MAX_DESCRIPTION_LENGTH } from '../../../shared/schemas/sync';
import { monthOf } from '../../../shared/statement';
import { App } from '../../app/App';
import { ptBR } from '../../i18n/pt-BR';
import { db } from '../../lib/db/database';
import { ME_REPLY, mockApi } from '../../test/mock-api';
import { resetLocalDatabase } from '../../test/reset-local-db';

vi.mock('../../pwa/useAppUpdate', () => ({
  useAppUpdate: () => ({ updateAvailable: false, update: vi.fn() }),
}));

const copy = ptBR.statement;
const txCopy = ptBR.transactions;
const WALLET = 'wallet';
const OLD_ACCOUNT = 'old-account';
const CARD = 'card';
const MARKET = 'market';
const HOME = 'home';
const TRIP = 'trip';
const TODAY = todayInTimeZone(new Date(), ME_REPLY.household.timezone);
const THIS_MONTH = monthOf(TODAY);
const LAST_MONTH = shiftMonth(THIS_MONTH, -1);
const OTHER_MEMBER = { ...ME_REPLY.user, id: 'u2', displayName: 'Membro B' };
const STAMPS = {
  created_at: '2026-01-01T00:00:00.000Z',
  client_updated_at: '2026-01-01T00:00:00.000Z',
  deleted_at: null,
};

/** Starts the app on Finanças, for a household of two, with a phone that has no signal after the session check. */
function renderFinances() {
  mockApi({
    'GET /api/me': { status: 200, body: { ...ME_REPLY, members: [ME_REPLY.user, OTHER_MEMBER] } },
  });
  render(
    <MemoryRouter initialEntries={['/financas']}>
      <App appName="Casa" defaultThemeId="tema-a" />
    </MemoryRouter>,
  );
}

/** Two accounts (one put away), a card, two expense categories and a tag. */
async function seedHousehold() {
  const common = { ...STAMPS, sort_order: 0, archived_at: null };
  const account = {
    ...common,
    type: 'wallet',
    opening_balance_cents: 10_000,
    opening_date: '2026-01-01',
    color: null,
  };
  await db.accounts.bulkPut([
    { ...account, id: WALLET, name: 'Carteira' },
    { ...account, id: OLD_ACCOUNT, name: 'Conta antiga', archived_at: STAMPS.created_at },
  ]);
  await db.credit_cards.put({
    ...common,
    id: CARD,
    name: 'Cartão A',
    closing_day: 10,
    due_day: 20,
    payment_account_id: WALLET,
    limit_cents: null,
  });
  const category = { ...common, kind: 'expense', icon: 'other', color: '#455a64' };
  await db.categories.bulkPut([
    { ...category, id: MARKET, name: 'Mercado' },
    { ...category, id: HOME, name: 'Casa' },
  ]);
  await db.tags.put({
    ...common,
    id: TRIP,
    name: 'viagem',
    name_key: 'viagem',
    color: '#455a64',
  });
}

/** An expense of today from the wallet, named by its description, with whatever a case changes. */
function seedTransaction(description: string, overrides: Record<string, unknown> = {}) {
  return db.transactions.put({
    ...STAMPS,
    id: description,
    kind: 'expense',
    amount_cents: 2_590,
    date: TODAY,
    account_id: WALLET,
    to_account_id: null,
    category_id: MARKET,
    member_id: 'u1',
    description,
    notes: null,
    status: 'confirmed',
    tag_ids: '[]',
    ...overrides,
  });
}

/** The descriptions on screen, by the accessible name of each row. */
function shown(...descriptions: string[]) {
  return waitFor(() => {
    const names = screen
      .queryAllByRole('button', { name: /^Editar o lançamento/u })
      .map((row) => row.getAttribute('aria-label'));
    expect(names.sort()).toEqual(descriptions.map((each) => txCopy.editTransaction(each)).sort());
  });
}

/** Opens the panel with the filters. */
async function openFilters() {
  await userEvent.click(await screen.findByRole('button', { name: copy.filters(0) }));
}

describe('FIN-09: the statement of the month', () => {
  beforeEach(async () => {
    localStorage.clear();
    await resetLocalDatabase();
    await seedHousehold();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('opens on the current month and leaves the other months out', async () => {
    await seedTransaction('Deste mês');
    await seedTransaction('Do mês passado', { date: `${LAST_MONTH}-15` });
    renderFinances();

    await shown('Deste mês');
    expect(screen.getByText(copy.monthLabel(THIS_MONTH))).toBeTruthy();
  });

  it('draws the icon of the category at the start of each row, hidden from screen readers', async () => {
    await seedTransaction('Compra de teste');
    renderFinances();

    await shown('Compra de teste');
    const row = screen.getByRole('button', {
      name: ptBR.transactions.editTransaction('Compra de teste'),
    });
    const icon = row.querySelector('svg');
    expect(icon?.getAttribute('aria-hidden')).toBe('true');
  });

  it('draws a transfer, an adjustment and an invoice payment with their own icons, not the one of "Outros"', async () => {
    await seedTransaction('Compra sem categoria', { category_id: null });
    await seedTransaction('Mover dinheiro', {
      kind: 'transfer',
      category_id: null,
      to_account_id: 'savings',
    });
    await seedTransaction('Pagar o cartão', { kind: 'card_payment', category_id: null });
    renderFinances();

    await shown('Compra sem categoria', 'Mover dinheiro', 'Pagar o cartão');
    const iconOf = (label: string) =>
      screen
        .getByRole('button', { name: ptBR.transactions.editTransaction(label) })
        .querySelector('svg')
        ?.getAttribute('class');
    const icons = new Set([
      iconOf('Compra sem categoria'),
      iconOf('Mover dinheiro'),
      iconOf('Pagar o cartão'),
    ]);
    expect(icons.size).toBe(3);
  });

  it('groups the rows under their day, the latest day first', async () => {
    await seedTransaction('Primeiro dia', { date: `${THIS_MONTH}-01` });
    await seedTransaction('Segundo dia', { date: `${THIS_MONTH}-02` });
    await seedTransaction('Também no segundo', { date: `${THIS_MONTH}-02` });
    renderFinances();

    await shown('Primeiro dia', 'Segundo dia', 'Também no segundo');
    const statement = screen.getByRole('list', { name: txCopy.title });
    const headings = within(statement).getAllByRole('heading');
    expect(headings.map((heading) => heading.textContent)).toEqual([
      formatCalendarDate(`${THIS_MONTH}-02`),
      formatCalendarDate(`${THIS_MONTH}-01`),
    ]);
    const second = within(statement).getByRole('list', {
      name: formatCalendarDate(`${THIS_MONTH}-02`),
    });
    expect(within(second).getAllByRole('button')).toHaveLength(2);
  });

  it('goes to the previous month and back with the arrows', async () => {
    await seedTransaction('Deste mês');
    await seedTransaction('Do mês passado', { date: `${LAST_MONTH}-15` });
    renderFinances();

    await userEvent.click(await screen.findByRole('button', { name: copy.previousMonth }));
    await shown('Do mês passado');
    expect(screen.getByText(copy.monthLabel(LAST_MONTH))).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: copy.nextMonth }));
    await shown('Deste mês');
  });

  it('comes back to the current month in one tap, offered only away from it', async () => {
    await seedTransaction('Deste mês');
    renderFinances();
    await shown('Deste mês');
    expect(screen.queryByRole('button', { name: copy.currentMonth })).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: copy.previousMonth }));
    await userEvent.click(screen.getByRole('button', { name: copy.previousMonth }));
    await userEvent.click(screen.getByRole('button', { name: copy.currentMonth }));

    await shown('Deste mês');
  });

  it('says when the month has nothing', async () => {
    await seedTransaction('Do mês passado', { date: `${LAST_MONTH}-15` });
    renderFinances();

    expect(await screen.findByText(copy.emptyMonth)).toBeTruthy();
    expect(screen.queryByText(txCopy.empty)).toBeNull();
  });

  it.each([
    ['conta', copy.account, WALLET, 'Na conta antiga', { account_id: OLD_ACCOUNT }, 'Base'],
    [
      'conta arquivada',
      copy.account,
      OLD_ACCOUNT,
      'Na conta antiga',
      { account_id: OLD_ACCOUNT },
      'Na conta antiga',
    ],
    [
      'cartão',
      copy.card,
      CARD,
      'No cartão',
      { card_id: CARD, invoice_month: THIS_MONTH },
      'No cartão',
    ],
    ['categoria', copy.category, HOME, 'De casa', { category_id: HOME }, 'De casa'],
    ['etiqueta', copy.tag, TRIP, 'Da viagem', { tag_ids: JSON.stringify([TRIP]) }, 'Da viagem'],
    ['pessoa', copy.member, 'u2', 'De B', { member_id: 'u2' }, 'De B'],
    ['tipo', copy.kind, 'income', 'Entrou', { kind: 'income' }, 'Entrou'],
  ])('filters by %s', async (_name, field, value, other, overrides, expected) => {
    await seedTransaction('Base');
    await seedTransaction(other, overrides);
    renderFinances();
    await shown('Base', other);

    await openFilters();
    await userEvent.selectOptions(screen.getByLabelText(field), value);

    await shown(expected);
  });

  it('says how many filters are on, and clears them all at once', async () => {
    await seedTransaction('Base');
    await seedTransaction('De casa', { category_id: HOME });
    renderFinances();
    await openFilters();

    await userEvent.selectOptions(screen.getByLabelText(copy.category), HOME);
    await userEvent.selectOptions(screen.getByLabelText(copy.member), 'u1');
    expect(screen.getByRole('button', { name: copy.filters(2) })).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: copy.clear }));

    await shown('Base', 'De casa');
    expect(screen.getByRole('button', { name: copy.filters(0) })).toBeTruthy();
  });

  it('keeps the filters when the month changes', async () => {
    await seedTransaction('Casa agora', { category_id: HOME });
    await seedTransaction('Casa antes', { category_id: HOME, date: `${LAST_MONTH}-15` });
    await seedTransaction('Mercado antes', { date: `${LAST_MONTH}-15` });
    renderFinances();
    await openFilters();
    await userEvent.selectOptions(screen.getByLabelText(copy.category), HOME);

    await userEvent.click(screen.getByRole('button', { name: copy.previousMonth }));

    await shown('Casa antes');
  });

  it('searches the description without caring about accents, and says when nothing matches', async () => {
    await seedTransaction('Pão de queijo');
    await seedTransaction('Gasolina');
    renderFinances();
    const search = await screen.findByLabelText<HTMLInputElement>(copy.search);
    expect(search.maxLength).toBe(MAX_DESCRIPTION_LENGTH);

    await userEvent.type(search, 'pao');
    await shown('Pão de queijo');

    await userEvent.type(search, 'xyz');
    expect(await screen.findByText(copy.noMatches)).toBeTruthy();
    expect(screen.queryByText(copy.emptyMonth)).toBeNull();
  });

  it('shows the month of a transaction just saved with a date in another month, without the filters that would hide it', async () => {
    await seedTransaction('Base');
    renderFinances();
    await shown('Base');
    await userEvent.type(screen.getByLabelText(copy.search), 'base');

    await userEvent.click(screen.getByRole('button', { name: txCopy.newTransaction }));
    const form = screen.getByRole('dialog', { name: txCopy.newTransaction });
    await userEvent.type(within(form).getByLabelText(txCopy.amount), '10');
    await userEvent.selectOptions(within(form).getByLabelText(txCopy.category), MARKET);
    await userEvent.clear(within(form).getByLabelText(txCopy.date));
    await userEvent.type(within(form).getByLabelText(txCopy.date), `${LAST_MONTH}-15`);
    await userEvent.type(within(form).getByLabelText(txCopy.description), 'Esquecido');
    await userEvent.click(within(form).getByRole('button', { name: txCopy.save }));

    await shown('Esquecido');
    expect(screen.getByText(copy.monthLabel(LAST_MONTH))).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>(copy.search).value).toBe('');
  });

  it('follows a transaction whose date an edit moved to another month', async () => {
    await seedTransaction('Base');
    renderFinances();

    await userEvent.click(
      await screen.findByRole('button', { name: txCopy.editTransaction('Base') }),
    );
    const form = screen.getByRole('dialog', { name: txCopy.editTitle });
    await userEvent.clear(within(form).getByLabelText(txCopy.date));
    await userEvent.type(within(form).getByLabelText(txCopy.date), `${LAST_MONTH}-15`);
    await userEvent.click(within(form).getByRole('button', { name: txCopy.save }));

    await waitFor(() => expect(screen.getByText(copy.monthLabel(LAST_MONTH))).toBeTruthy());
    await shown('Base');
  });

  it('shows the month of an invoice payment saved with a date in another month, without the filters that would hide it', async () => {
    await seedTransaction('Roupa', { card_id: CARD, invoice_month: THIS_MONTH });
    renderFinances();
    await shown('Roupa');
    await userEvent.type(screen.getByLabelText(copy.search), 'roupa');

    await userEvent.click(
      screen.getByRole('button', { name: ptBR.cards.payInvoiceOf('Cartão A') }),
    );
    const form = screen.getByRole('dialog', { name: ptBR.cards.payment.title });
    const date = within(form).getByLabelText(ptBR.cards.payment.date);
    await userEvent.clear(date);
    await userEvent.type(date, `${LAST_MONTH}-15`);
    await userEvent.click(within(form).getByRole('button', { name: ptBR.cards.payment.save }));

    await shown(txCopy.kinds.card_payment);
    expect(screen.getByText(copy.monthLabel(LAST_MONTH))).toBeTruthy();
  });

  it('shows the month of a balance adjustment saved with a date in another month', async () => {
    await seedTransaction('Base');
    renderFinances();
    await shown('Base');

    await userEvent.click(
      screen.getByRole('button', { name: ptBR.adjustments.adjustOf('Carteira') }),
    );
    const form = screen.getByRole('dialog', { name: ptBR.adjustments.title });
    await userEvent.type(within(form).getByLabelText(ptBR.adjustments.balance), '80');
    const date = within(form).getByLabelText(ptBR.adjustments.date);
    await userEvent.clear(date);
    await userEvent.type(date, `${LAST_MONTH}-15`);
    await userEvent.click(within(form).getByRole('button', { name: ptBR.adjustments.save }));

    await shown(txCopy.kinds.adjustment);
    expect(screen.getByText(copy.monthLabel(LAST_MONTH))).toBeTruthy();
  });

  it('turns the filters off when an edit takes the transaction out of them', async () => {
    await seedTransaction('Base');
    renderFinances();
    await openFilters();
    await userEvent.selectOptions(screen.getByLabelText(copy.category), MARKET);

    await userEvent.click(screen.getByRole('button', { name: txCopy.editTransaction('Base') }));
    const form = screen.getByRole('dialog', { name: txCopy.editTitle });
    await userEvent.selectOptions(within(form).getByLabelText(txCopy.category), HOME);
    await userEvent.click(within(form).getByRole('button', { name: txCopy.save }));

    await screen.findByRole('button', { name: copy.filters(0) });
    await shown('Base');
  });

  it('keeps the filters when the edited transaction still passes them', async () => {
    await seedTransaction('Base', { tag_ids: JSON.stringify([TRIP]) });
    renderFinances();
    await openFilters();
    await userEvent.selectOptions(screen.getByLabelText(copy.category), MARKET);

    await userEvent.click(screen.getByRole('button', { name: txCopy.editTransaction('Base') }));
    const form = screen.getByRole('dialog', { name: txCopy.editTitle });
    await userEvent.type(within(form).getByLabelText(txCopy.description), ' nova');
    await userEvent.click(within(form).getByRole('button', { name: txCopy.save }));

    await shown('Base nova');
    expect(screen.getByRole('button', { name: copy.filters(1) })).toBeTruthy();
  });

  it('drops a filter whose account was deleted, instead of hiding everything behind "Todas as contas"', async () => {
    await seedTransaction('Na antiga', { account_id: OLD_ACCOUNT });
    await seedTransaction('Base');
    renderFinances();
    await openFilters();
    await userEvent.selectOptions(screen.getByLabelText(copy.account), OLD_ACCOUNT);
    await shown('Na antiga');

    await db.accounts.update(OLD_ACCOUNT, { deleted_at: STAMPS.created_at });

    await shown('Base', 'Na antiga');
    expect(screen.getByRole('button', { name: copy.filters(0) })).toBeTruthy();
  });

  it('follows the calendar when the month turns with the app open, unless a month was chosen', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-30T15:00:00.000Z') });
    try {
      await seedTransaction('De novembro', { date: '2026-11-30' });
      await seedTransaction('De dezembro', { date: '2026-12-01' });
      renderFinances();
      await shown('De novembro');

      vi.setSystemTime(new Date('2026-12-01T15:00:00.000Z'));
      // Any local change redraws the screen, as a sync from the other phone would.
      await seedTransaction('Do outro celular', { date: '2026-12-01' });

      await shown('De dezembro', 'Do outro celular');
    } finally {
      vi.useRealTimers();
    }
  });
});
