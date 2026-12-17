import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../app/App';
import { ptBR } from '../../i18n/pt-BR';
import { db, DOWNLOAD_COMPLETE_KEY } from '../../lib/db/database';
import { ME_REPLY, mockApi } from '../../test/mock-api';
import { resetLocalDatabase } from '../../test/reset-local-db';

vi.mock('../../pwa/useAppUpdate', () => ({
  useAppUpdate: () => ({ updateAvailable: false, update: vi.fn() }),
}));

const copy = ptBR.invoices;
const tx = ptBR.transactions;
const WALLET = '0192f0a0-0000-7000-8000-0000000000a1';
const MARKET = '0192f0a0-0000-7000-8000-0000000000c1';
const CARD = '0192f0a0-0000-7000-8000-0000000000b1';
/** Before the card closes on the 10th, so the open invoice is the one of March. */
const BEFORE_CLOSING = new Date('2026-03-09T15:00:00.000Z');
const STAMPS = {
  created_at: '2026-01-01T00:00:00.000Z',
  client_updated_at: '2026-01-01T00:00:00.000Z',
  deleted_at: null,
};

/** Starts the app on a route, with a phone that has no signal after the session check. */
function renderAt(path: string) {
  mockApi({ 'GET /api/me': { status: 200, body: { ...ME_REPLY, members: [ME_REPLY.user] } } });
  render(
    <MemoryRouter initialEntries={[path]}>
      <App appName="Casa" defaultThemeId="tema-a" />
    </MemoryRouter>,
  );
}

/** Opens the invoices of the seeded card. */
function renderInvoices() {
  renderAt(`/financas/cartoes/${CARD}`);
}

/** Saves a purchase of R$ 100,00 on an invoice of the card, with whatever a case changes. */
function seedPurchase(id: string, month: string, overrides: Record<string, unknown> = {}) {
  return db.transactions.put({
    ...STAMPS,
    id,
    kind: 'expense',
    amount_cents: 10_000,
    date: `${month}-05`,
    account_id: WALLET,
    to_account_id: null,
    card_id: CARD,
    invoice_month: month,
    invoice_corrected: 1,
    category_id: MARKET,
    member_id: 'u1',
    description: id,
    notes: null,
    status: 'confirmed',
    tag_ids: '[]',
    ...overrides,
  });
}

/** Saves a payment to an invoice of the card. */
function seedPayment(id: string, month: string, cents: number) {
  return seedPurchase(id, month, {
    kind: 'card_payment',
    amount_cents: cents,
    category_id: null,
    invoice_corrected: 0,
    description: null,
  });
}

/** Text with the non-breaking spaces of the currency format turned into plain ones. */
const plain = (element: HTMLElement) => (element.textContent ?? '').replaceAll(/\s/gu, ' ');

/** Waits until the screen shows this invoice with this status and these three amounts. */
function shows(title: string, status: string, total: string, paid: string, left: string) {
  return waitFor(() => {
    const summary = screen.getByRole('region', { name: title });
    expect(within(summary).getByTestId('invoice-status').textContent).toBe(status);
    const values = within(summary)
      .getAllByRole('definition')
      .map((each) => plain(each));
    expect(values).toEqual([total, paid, left]);
  });
}

/** Goes one invoice back. */
function older() {
  return userEvent.click(screen.getByRole('button', { name: copy.older }));
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: BEFORE_CLOSING });
  localStorage.clear();
  await resetLocalDatabase();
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
  await db.categories.put({
    ...STAMPS,
    id: MARKET,
    name: 'Mercado',
    kind: 'expense',
    icon: 'other',
    color: '#455a64',
    sort_order: 0,
    archived_at: null,
  });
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

describe('FIN-13: the invoices of a card', () => {
  it('open from the card on Finanças and lead back', async () => {
    renderAt('/financas');

    await userEvent.click(
      await screen.findByRole('link', { name: ptBR.cards.seeInvoicesOf('Cartão A') }),
    );
    expect(await screen.findByRole('heading', { level: 2, name: 'Cartão A' })).toBeTruthy();

    await userEvent.click(screen.getByRole('link', { name: copy.back }));
    expect(await screen.findByRole('heading', { level: 2, name: ptBR.nav.finances })).toBeTruthy();
  });

  it('start on the current one, even while it is empty', async () => {
    renderInvoices();

    await shows(copy.current('2026-03'), copy.statuses.open, 'R$ 0,00', 'R$ 0,00', 'R$ 0,00');
    expect(screen.getByText(copy.empty)).toBeTruthy();
  });

  it('show the total and what was bought on the invoice, and nothing of the others', async () => {
    await seedPurchase('Padaria', '2026-03', { amount_cents: 2_500 });
    await seedPurchase('Farmácia', '2026-03');
    await seedPurchase('Passagem', '2026-02');
    renderInvoices();

    await shows(copy.current('2026-03'), copy.statuses.open, 'R$ 125,00', 'R$ 0,00', 'R$ 125,00');
    expect(screen.getByRole('button', { name: tx.editTransaction('Padaria') })).toBeTruthy();
    expect(screen.queryByRole('button', { name: tx.editTransaction('Passagem') })).toBeNull();
  });

  it('lead to the next one and back to the current', async () => {
    await seedPurchase('Geladeira', '2026-04');
    renderInvoices();
    await screen.findByRole('region', { name: copy.current('2026-03') });

    await userEvent.click(screen.getByRole('button', { name: copy.newer }));
    await shows(copy.next('2026-04'), copy.statuses.open, 'R$ 100,00', 'R$ 0,00', 'R$ 100,00');
    expect(screen.getByRole('button', { name: copy.newer })).toHaveProperty('disabled', true);

    await userEvent.click(screen.getByRole('button', { name: copy.backToCurrent }));
    await screen.findByRole('region', { name: copy.current('2026-03') });
  });

  it('lead to the previous ones, skipping months with nothing', async () => {
    await seedPurchase('Passagem', '2025-11');
    renderInvoices();
    await screen.findByRole('region', { name: copy.current('2026-03') });

    await older();

    await shows(copy.other('2025-11'), copy.statuses.closed, 'R$ 100,00', 'R$ 0,00', 'R$ 100,00');
    expect(screen.getByRole('button', { name: copy.older })).toHaveProperty('disabled', true);
  });

  it('open from an archived card with nothing left to pay', async () => {
    await seedPurchase('Passagem', '2026-02');
    await seedPayment('pay', '2026-02', 10_000);
    await db.credit_cards.update(CARD, { archived_at: '2026-03-01T00:00:00.000Z' });
    renderAt('/financas');

    await userEvent.click(
      await screen.findByRole('link', { name: ptBR.cards.seeInvoicesOf('Cartão A') }),
    );

    expect(await screen.findByRole('heading', { level: 2, name: 'Cartão A' })).toBeTruthy();
  });

  it('do not say the card is gone before the first download has finished', async () => {
    renderAt('/financas/cartoes/not-here-yet');

    await screen.findByRole('link', { name: copy.back });
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 100)));
    expect(screen.queryByText(copy.cardGone)).toBeNull();
  });

  it('say so when the card is not on this phone', async () => {
    await db.meta.put({ key: DOWNLOAD_COMPLETE_KEY, value: true });
    renderAt('/financas/cartoes/not-a-card');

    expect(await screen.findByText(copy.cardGone)).toBeTruthy();
  });

  it('close the current one when its closing day arrives with the app open', async () => {
    await seedPurchase('Padaria', '2026-03');
    renderInvoices();
    await shows(copy.current('2026-03'), copy.statuses.open, 'R$ 100,00', 'R$ 0,00', 'R$ 100,00');

    vi.setSystemTime(new Date('2026-03-10T15:00:00.000Z'));
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    await screen.findByRole('region', { name: copy.current('2026-04') });
  });
});

describe('FIN-15: the status and the payment of an invoice', () => {
  it('names the four statuses as the requirement does', () => {
    expect(copy.statuses).toEqual({
      open: 'Aberta',
      closed: 'Fechada',
      partly_paid: 'Paga parcialmente',
      paid: 'Paga',
    });
  });

  it.each([
    ['partly paid', 4_000, copy.statuses.partly_paid, 'R$ 40,00', 'R$ 60,00'],
    ['paid', 10_000, copy.statuses.paid, 'R$ 100,00', 'R$ 0,00'],
    ['paid beyond the total', 12_000, copy.statuses.paid, 'R$ 120,00', 'R$ 0,00'],
  ])('shows a closed invoice that is %s', async (_name, cents, status, paid, left) => {
    await seedPurchase('Passagem', '2026-02');
    await seedPayment('pay', '2026-02', cents);
    renderInvoices();
    await screen.findByRole('region', { name: copy.current('2026-03') });

    await older();

    await shows(copy.other('2026-02'), status, 'R$ 100,00', paid, left);
  });

  it('pays the invoice on the screen, not the oldest one owed', async () => {
    await seedPurchase('Antiga', '2026-01');
    await seedPurchase('Passagem', '2026-02', { amount_cents: 7_500 });
    renderInvoices();
    await screen.findByRole('region', { name: copy.current('2026-03') });
    await older();

    await userEvent.click(await screen.findByRole('button', { name: ptBR.cards.payInvoice }));
    const form = screen.getByRole('dialog', { name: ptBR.cards.payment.title });
    expect(within(form).getByLabelText(ptBR.cards.payment.amount)).toHaveProperty('value', '75,00');
    await userEvent.click(within(form).getByRole('button', { name: ptBR.cards.payment.save }));

    await shows(copy.other('2026-02'), copy.statuses.paid, 'R$ 75,00', 'R$ 75,00', 'R$ 0,00');
    expect(screen.queryByRole('button', { name: ptBR.cards.payInvoice })).toBeNull();
  });

  it('offers no payment on an invoice with nothing left to pay', async () => {
    renderInvoices();

    await screen.findByRole('region', { name: copy.current('2026-03') });
    expect(screen.queryByRole('button', { name: ptBR.cards.payInvoice })).toBeNull();
  });
});

describe('FIN-13: fixing what is on an invoice', () => {
  it('edits a purchase from the invoice', async () => {
    await seedPurchase('Padaria', '2026-03');
    renderInvoices();

    await userEvent.click(
      await screen.findByRole('button', { name: tx.editTransaction('Padaria') }),
    );
    const form = screen.getByRole('dialog', { name: tx.editTitle });
    fireEvent.change(within(form).getByLabelText(tx.amount), { target: { value: '80,00' } });
    await userEvent.click(within(form).getByRole('button', { name: tx.save }));

    await shows(copy.current('2026-03'), copy.statuses.open, 'R$ 80,00', 'R$ 0,00', 'R$ 80,00');
  });

  it('follows a purchase that was moved to another invoice', async () => {
    await seedPurchase('Padaria', '2026-03');
    renderInvoices();

    await userEvent.click(
      await screen.findByRole('button', { name: tx.editTransaction('Padaria') }),
    );
    const form = screen.getByRole('dialog', { name: tx.editTitle });
    await userEvent.selectOptions(within(form).getByLabelText(tx.invoice), '2026-02');
    await userEvent.click(within(form).getByRole('button', { name: tx.save }));

    await shows(copy.other('2026-02'), copy.statuses.closed, 'R$ 100,00', 'R$ 0,00', 'R$ 100,00');
  });

  it('says where a purchase went when it is moved off the card', async () => {
    await seedPurchase('Padaria', '2026-03');
    renderInvoices();

    await userEvent.click(
      await screen.findByRole('button', { name: tx.editTransaction('Padaria') }),
    );
    const form = screen.getByRole('dialog', { name: tx.editTitle });
    await userEvent.selectOptions(
      within(form).getByLabelText(tx.payWith),
      within(form).getByRole('option', { name: 'Carteira' }),
    );
    await userEvent.click(within(form).getByRole('button', { name: tx.save }));

    expect(await screen.findByText(copy.movedAway)).toBeTruthy();
  });

  it('stays on the current invoice when a month that had emptied gets something from the other phone', async () => {
    await seedPurchase('Passagem', '2026-01');
    renderInvoices();
    await screen.findByRole('region', { name: copy.current('2026-03') });
    await older();
    await userEvent.click(
      await screen.findByRole('button', { name: tx.editTransaction('Passagem') }),
    );
    await userEvent.click(screen.getByRole('button', { name: tx.delete }));
    await screen.findByRole('region', { name: copy.current('2026-03') });

    await seedPurchase('Do outro celular', '2026-01');

    await waitFor(() =>
      expect(screen.getByRole('button', { name: copy.older })).toHaveProperty('disabled', false),
    );
    expect(screen.getByRole('region', { name: copy.current('2026-03') })).toBeTruthy();
  });

  it('keeps a purchase on its archived card when something else about it is edited', async () => {
    await seedPurchase('Padaria', '2026-03');
    await db.credit_cards.update(CARD, { archived_at: '2026-03-01T00:00:00.000Z' });
    renderInvoices();

    await userEvent.click(
      await screen.findByRole('button', { name: tx.editTransaction('Padaria') }),
    );
    const form = screen.getByRole('dialog', { name: tx.editTitle });
    fireEvent.change(within(form).getByLabelText(tx.amount), { target: { value: '80,00' } });
    await userEvent.click(within(form).getByRole('button', { name: tx.save }));

    await shows(copy.current('2026-03'), copy.statuses.open, 'R$ 80,00', 'R$ 0,00', 'R$ 80,00');
    expect((await db.transactions.get('Padaria'))?.card_id).toBe(CARD);
  });

  it('deletes a payment from the invoice, with an undo', async () => {
    await seedPurchase('Passagem', '2026-02');
    await seedPayment('pay', '2026-02', 10_000);
    renderInvoices();
    await screen.findByRole('region', { name: copy.current('2026-03') });
    await older();

    await userEvent.click(
      await screen.findByRole('button', { name: tx.editTransaction(tx.kinds.card_payment) }),
    );
    await userEvent.click(screen.getByRole('button', { name: tx.delete }));
    await shows(copy.other('2026-02'), copy.statuses.closed, 'R$ 100,00', 'R$ 0,00', 'R$ 100,00');

    await userEvent.click(screen.getByRole('button', { name: ptBR.common.undo }));
    await shows(copy.other('2026-02'), copy.statuses.paid, 'R$ 100,00', 'R$ 100,00', 'R$ 0,00');
  });
});
