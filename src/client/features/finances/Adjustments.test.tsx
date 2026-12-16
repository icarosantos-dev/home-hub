import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { todayInTimeZone } from '../../../shared/date';
import { App } from '../../app/App';
import { ptBR } from '../../i18n/pt-BR';
import { db } from '../../lib/db/database';
import { ME_REPLY, mockApi } from '../../test/mock-api';
import { resetLocalDatabase } from '../../test/reset-local-db';

vi.mock('../../pwa/useAppUpdate', () => ({
  useAppUpdate: () => ({ updateAvailable: false, update: vi.fn() }),
}));

const copy = ptBR.adjustments;
const txCopy = ptBR.transactions;
const WALLET = '0192f0a0-0000-7000-8000-0000000000a1';
const MARKET = '0192f0a0-0000-7000-8000-0000000000c1';
const ADJUSTMENT = '0192f0a0-0000-7000-8000-000000000f01';
const TODAY = todayInTimeZone(new Date(), ME_REPLY.household.timezone);
const OPENING_DATE = '2026-03-01';

/** Text with the non-breaking spaces of the currency format turned into plain ones. */
const plain = (element: HTMLElement) => (element.textContent ?? '').replaceAll(/\s/gu, ' ');

/** Starts the app on Finanças with a phone that has no signal after the session check. */
function renderFinances() {
  mockApi({ 'GET /api/me': { status: 200, body: { ...ME_REPLY, members: [ME_REPLY.user] } } });
  render(
    <MemoryRouter initialEntries={['/financas']}>
      <App appName="Casa" defaultThemeId="tema-a" />
    </MemoryRouter>,
  );
}

/** An account that opened with R$ 100,00 and one expense category. */
async function seedHousehold() {
  const common = {
    created_at: '2026-03-01T00:00:00.000Z',
    client_updated_at: '2026-03-01T00:00:00.000Z',
    deleted_at: null,
    sort_order: 0,
    archived_at: null,
  };
  await db.accounts.put({
    ...common,
    id: WALLET,
    name: 'Carteira',
    type: 'wallet',
    opening_balance_cents: 10_000,
    opening_date: OPENING_DATE,
    color: null,
  });
  await db.categories.put({
    ...common,
    id: MARKET,
    name: 'Mercado',
    kind: 'expense',
    icon: 'other',
    color: '#455a64',
  });
}

/** An adjustment of the wallet to R$ 80,00, as if it had been synced. */
function seedAdjustment() {
  return db.transactions.put({
    id: ADJUSTMENT,
    kind: 'adjustment',
    amount_cents: 0,
    reported_balance_cents: 8_000,
    date: TODAY,
    account_id: WALLET,
    to_account_id: null,
    category_id: null,
    member_id: 'u1',
    description: null,
    notes: null,
    status: 'confirmed',
    tag_ids: '[]',
    created_at: '2026-03-10T10:00:00.000Z',
    client_updated_at: '2026-03-10T10:00:00.000Z',
    deleted_at: null,
  });
}

/** Opens the sheet to adjust the balance of the wallet. */
async function openAdjustment() {
  await userEvent.click(await screen.findByRole('button', { name: copy.adjustOf('Carteira') }));
  return screen.getByRole('dialog', { name: copy.title });
}

/** Sets a date field, which cannot be typed into key by key. */
async function setDate(form: HTMLElement, date: string) {
  const field = within(form).getByLabelText(copy.date);
  await userEvent.clear(field);
  await userEvent.type(field, date);
}

/** The row of the wallet, which shows its balance. */
const walletRow = () =>
  screen.findByRole('button', { name: ptBR.finances.editAccount('Carteira') });

describe('FIN-08: balance adjustment', () => {
  beforeEach(async () => {
    localStorage.clear();
    await resetLocalDatabase();
    await seedHousehold();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('opens from the account, dated today, with what the app has for it', async () => {
    renderFinances();

    const form = await openAdjustment();

    expect(within(form).getByLabelText<HTMLInputElement>(copy.date).value).toBe(TODAY);
    expect(within(form).getByLabelText(copy.balance).getAttribute('inputmode')).toBe('decimal');
    expect(plain(form)).toContain('Carteira');
    expect(plain(form)).toContain('R$ 100,00');
  });

  it('shows the difference while the balance is typed', async () => {
    renderFinances();
    const form = await openAdjustment();

    await userEvent.type(within(form).getByLabelText(copy.balance), '87,50');

    expect(plain(within(form).getByTestId('adjustment-difference'))).toContain('-R$ 12,50');
  });

  it('saves the reported balance, without signal, and the account shows it at once', async () => {
    renderFinances();
    const form = await openAdjustment();

    await userEvent.type(within(form).getByLabelText(copy.balance), '87,50');
    await userEvent.click(within(form).getByRole('button', { name: copy.save }));

    const row = await walletRow();
    await waitFor(() => expect(plain(row)).toContain('R$ 87,50'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await db.transactions.toArray()).toMatchObject([
      {
        kind: 'adjustment',
        amount_cents: 0,
        reported_balance_cents: 8_750,
        date: TODAY,
        account_id: WALLET,
        to_account_id: null,
        category_id: null,
        member_id: 'u1',
        tag_ids: '[]',
        card_id: null,
      },
    ]);
    expect(await db.outbox.count()).toBe(1);
  });

  it('takes a negative balance', async () => {
    renderFinances();
    const form = await openAdjustment();

    await userEvent.type(within(form).getByLabelText(copy.balance), '30');
    await userEvent.click(within(form).getByLabelText(copy.negative));
    await userEvent.click(within(form).getByRole('button', { name: copy.save }));

    await waitFor(async () =>
      expect(await db.transactions.toArray()).toMatchObject([{ reported_balance_cents: -3_000 }]),
    );
  });

  it('takes a balance of zero', async () => {
    renderFinances();
    const form = await openAdjustment();

    await userEvent.type(within(form).getByLabelText(copy.balance), '0');
    await userEvent.click(within(form).getByRole('button', { name: copy.save }));

    await waitFor(async () =>
      expect(await db.transactions.toArray()).toMatchObject([{ reported_balance_cents: 0 }]),
    );
  });

  it('SEG-02: asks for the balance when it was left empty', async () => {
    renderFinances();
    const form = await openAdjustment();

    await userEvent.click(within(form).getByRole('button', { name: copy.save }));

    expect(within(form).getByRole('alert').textContent).toBe(copy.invalidBalance);
    expect(await db.transactions.count()).toBe(0);
  });

  it('refuses a date before the account was opened', async () => {
    renderFinances();
    const form = await openAdjustment();

    await userEvent.type(within(form).getByLabelText(copy.balance), '50');
    await setDate(form, '2026-02-27');
    await userEvent.click(within(form).getByRole('button', { name: copy.save }));

    expect(within(form).getByRole('alert').textContent).toBe(copy.beforeOpening('01/03/2026'));
    expect(await db.transactions.count()).toBe(0);
  });

  it('refuses a date in the future', async () => {
    renderFinances();
    const form = await openAdjustment();

    await userEvent.type(within(form).getByLabelText(copy.balance), '50');
    await setDate(form, '2099-01-01');
    await userEvent.click(within(form).getByRole('button', { name: copy.save }));

    expect(within(form).getByRole('alert').textContent).toBe(copy.futureDate);
    expect(await db.transactions.count()).toBe(0);
  });

  it('refuses a date before an adjustment the account already has, which would change nothing', async () => {
    await seedAdjustment();
    renderFinances();
    const form = await openAdjustment();

    await userEvent.type(within(form).getByLabelText(copy.balance), '50');
    await setDate(form, '2026-03-05');
    await userEvent.click(within(form).getByRole('button', { name: copy.save }));

    const [year, month, day] = TODAY.split('-');
    expect(within(form).getByRole('alert').textContent).toBe(
      copy.beforeLaterAdjustment(`${day}/${month}/${year}`),
    );
    expect(await db.transactions.count()).toBe(1);
  });

  it('does not show a balance or a difference while the date is empty', async () => {
    renderFinances();
    const form = await openAdjustment();
    await userEvent.type(within(form).getByLabelText(copy.balance), '50');

    await userEvent.clear(within(form).getByLabelText(copy.date));

    expect(within(form).queryByTestId('adjustment-difference')).toBeNull();
    expect(plain(form)).not.toContain(copy.inApp);
  });

  it('keeps the adjustment an account counts from on the list, even behind 30 newer rows', async () => {
    await seedAdjustment();
    await db.transactions.update(ADJUSTMENT, { date: '2026-03-02' });
    await db.transactions.bulkPut(
      Array.from({ length: 31 }, (_, index) => ({
        id: `0192f0a0-0000-7000-8000-${String(index).padStart(12, '0')}`,
        kind: 'expense',
        amount_cents: 100,
        date: TODAY,
        account_id: WALLET,
        to_account_id: null,
        category_id: MARKET,
        member_id: 'u1',
        description: null,
        status: 'confirmed',
        created_at: '2026-03-10T10:00:00.000Z',
        client_updated_at: '2026-03-10T10:00:00.000Z',
        deleted_at: null,
      })),
    );
    renderFinances();

    expect(
      await screen.findByRole('button', { name: txCopy.editTransaction(txCopy.kinds.adjustment) }),
    ).toBeTruthy();
  });

  it('does not let the opening date of the account move past one of its adjustments', async () => {
    await seedAdjustment();
    await db.transactions.update(ADJUSTMENT, { date: '2026-03-10' });
    renderFinances();

    await userEvent.click(await walletRow());
    const form = screen.getByRole('dialog', { name: ptBR.finances.editTitle });
    const field = within(form).getByLabelText(ptBR.finances.openingDate);
    await userEvent.clear(field);
    await userEvent.type(field, '2026-03-12');
    await userEvent.click(within(form).getByRole('button', { name: ptBR.finances.save }));

    expect(within(form).getByRole('alert').textContent).toBe(
      ptBR.finances.openingAfterAdjustment('10/03/2026'),
    );
    expect((await db.accounts.get(WALLET))?.opening_date).toBe(OPENING_DATE);
  });

  it('does not stop a rename of an account whose opening date is already past an old adjustment', async () => {
    await seedAdjustment();
    await db.transactions.update(ADJUSTMENT, { date: '2026-02-10' });
    renderFinances();

    await userEvent.click(await walletRow());
    const form = screen.getByRole('dialog', { name: ptBR.finances.editTitle });
    const name = within(form).getByLabelText(ptBR.finances.name);
    await userEvent.clear(name);
    await userEvent.type(name, 'Bolso');
    await userEvent.click(within(form).getByRole('button', { name: ptBR.finances.save }));

    await waitFor(async () => expect((await db.accounts.get(WALLET))?.name).toBe('Bolso'));
  });

  it('lets the opening date pass an adjustment that a later one already replaced', async () => {
    await seedAdjustment();
    const seeded = await db.transactions.get(ADJUSTMENT);
    await db.transactions.update(ADJUSTMENT, { date: '2026-03-10' });
    await db.transactions.put({
      ...seeded,
      id: '0192f0a0-0000-7000-8000-000000000f02',
      date: '2026-03-20',
    } as NonNullable<typeof seeded>);
    renderFinances();

    await userEvent.click(await walletRow());
    const form = screen.getByRole('dialog', { name: ptBR.finances.editTitle });
    const field = within(form).getByLabelText(ptBR.finances.openingDate);
    await userEvent.clear(field);
    await userEvent.type(field, '2026-03-15');
    await userEvent.click(within(form).getByRole('button', { name: ptBR.finances.save }));

    await waitFor(async () =>
      expect((await db.accounts.get(WALLET))?.opening_date).toBe('2026-03-15'),
    );
  });

  it('an expense of today made after the adjustment takes from the reported balance', async () => {
    renderFinances();
    const form = await openAdjustment();
    await userEvent.type(within(form).getByLabelText(copy.balance), '80');
    await userEvent.click(within(form).getByRole('button', { name: copy.save }));
    const row = await walletRow();
    await waitFor(() => expect(plain(row)).toContain('R$ 80,00'));

    await userEvent.click(screen.getByRole('button', { name: txCopy.newTransaction }));
    const expense = screen.getByRole('dialog', { name: txCopy.newTransaction });
    await userEvent.type(within(expense).getByLabelText(txCopy.amount), '5');
    await userEvent.selectOptions(within(expense).getByLabelText(txCopy.category), MARKET);
    await userEvent.click(within(expense).getByRole('button', { name: txCopy.save }));

    await waitFor(() => expect(plain(row)).toContain('R$ 75,00'));
  });

  it('appears in the list with the reported balance and the difference, not as money spent', async () => {
    await seedAdjustment();
    renderFinances();

    const row = await screen.findByRole('button', {
      name: txCopy.editTransaction(txCopy.kinds.adjustment),
    });

    await waitFor(() => expect(plain(row)).toContain('R$ 80,00'));
    expect(plain(row)).toContain('-R$ 20,00');
    expect(plain(row)).not.toContain('R$ 0,00');
    expect(plain(row)).toContain('Carteira');
  });

  it('opens as details that cannot be edited, instead of the transaction form', async () => {
    await seedAdjustment();
    renderFinances();

    await userEvent.click(
      await screen.findByRole('button', { name: txCopy.editTransaction(txCopy.kinds.adjustment) }),
    );

    const details = screen.getByRole('dialog', { name: copy.detailsTitle });
    expect(plain(details)).toContain('R$ 80,00');
    expect(within(details).queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('dialog', { name: txCopy.editTitle })).toBeNull();
  });

  it('can be deleted, which brings the previous balance back, and the delete can be undone', async () => {
    await seedAdjustment();
    renderFinances();
    const account = await walletRow();
    await waitFor(() => expect(plain(account)).toContain('R$ 80,00'));

    await userEvent.click(
      await screen.findByRole('button', { name: txCopy.editTransaction(txCopy.kinds.adjustment) }),
    );
    await userEvent.click(screen.getByRole('button', { name: copy.delete }));

    await waitFor(() => expect(plain(account)).toContain('R$ 100,00'));
    await userEvent.click(await screen.findByRole('button', { name: ptBR.common.undo }));
    await waitFor(() => expect(plain(account)).toContain('R$ 80,00'));
  });
});
