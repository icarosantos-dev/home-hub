import { render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYNC_TABLES } from '../../../shared/schemas/sync';
import { App } from '../../app/App';
import { ptBR } from '../../i18n/pt-BR';
import { CURSOR_TABLES_KEY, db, DOWNLOAD_COMPLETE_KEY, EPOCH_KEY } from '../../lib/db/database';
import { ME_REPLY, mockApi } from '../../test/mock-api';
import { resetLocalDatabase } from '../../test/reset-local-db';

vi.mock('../../pwa/useAppUpdate', () => ({
  useAppUpdate: () => ({ updateAvailable: false, update: vi.fn() }),
}));

const copy = ptBR.forecast;
const alerts = ptBR.payables;
const STAMPS = {
  created_at: '2026-01-01T00:00:00.000Z',
  client_updated_at: '2026-01-01T00:00:00.000Z',
  deleted_at: null,
};

/** Text with the non-breaking spaces of the currency format turned into plain ones. */
const plain = (element: HTMLElement) => (element.textContent ?? '').replaceAll(/\s/gu, ' ');

/** Starts the app on a route, with a phone that has no signal after the session check. */
function renderAt(path: string) {
  mockApi({ 'GET /api/me': { status: 200, body: { ...ME_REPLY, members: [ME_REPLY.user] } } });
  render(
    <MemoryRouter initialEntries={[path]}>
      <App appName="Casa" defaultThemeId="tema-a" />
    </MemoryRouter>,
  );
}

/** A rule saved directly in the local database. */
function seedRule(id: string, kind: string) {
  return db.recurring_rules.put({
    ...STAMPS,
    id,
    kind,
    description: id,
    amount_cents: 10_000,
    category_id: 'c1',
    account_id: 'wallet',
    card_id: null,
    member_id: 'u1',
    tag_ids: '[]',
    frequency: 'monthly',
    day_of_month: 10,
    month_of_year: null,
    start_date: '2026-01-01',
    end_date: null,
    active: 1,
  });
}

/** A planned expense of R$ 100,00 on a date, with whatever a case changes. */
function seedPlanned(id: string, date: string, overrides: Record<string, unknown> = {}) {
  return db.transactions.put({
    ...STAMPS,
    id,
    kind: 'expense',
    amount_cents: 10_000,
    date,
    account_id: 'wallet',
    to_account_id: null,
    category_id: 'c1',
    member_id: 'u1',
    description: id,
    notes: null,
    status: 'planned',
    tag_ids: '[]',
    recurring_rule_id: 'bills',
    ...overrides,
  });
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-03-10T15:00:00.000Z') });
  localStorage.clear();
  await resetLocalDatabase();
  await db.meta.bulkPut([
    { key: EPOCH_KEY, value: 'epoch-1' },
    { key: DOWNLOAD_COMPLETE_KEY, value: true },
    { key: CURSOR_TABLES_KEY, value: [...SYNC_TABLES] },
  ]);
  await db.accounts.put({
    ...STAMPS,
    id: 'wallet',
    name: 'Carteira',
    type: 'wallet',
    opening_balance_cents: 100_000,
    opening_date: '2026-01-01',
    color: null,
    sort_order: 0,
    archived_at: null,
  });
  await seedRule('bills', 'expense');
  await seedRule('pay', 'income');
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe.each([
  ['Início', '/'],
  ['Finanças', '/financas'],
])('FIN-20: the forecast on %s', (_screen, path) => {
  it('shows what should be left and what that is made of', async () => {
    await seedPlanned('rent', '2026-03-20', { amount_cents: 30_000 });
    await seedPlanned('salary', '2026-03-25', {
      kind: 'income',
      amount_cents: 500_000,
      recurring_rule_id: 'pay',
    });
    renderAt(path);

    await waitFor(() => {
      const card = screen.getByRole('region', { name: copy.title });
      expect(within(card).getAllByRole('definition').map(plain)).toEqual([
        'R$ 1.000,00',
        '+ R$ 5.000,00',
        '− R$ 300,00',
        'R$ 5.700,00',
      ]);
    });
  });

  it('marks a negative total with the attention color on a chip that stands out from the card', async () => {
    await seedPlanned('rent', '2026-03-20', { amount_cents: 150_000 });
    renderAt(path);

    await waitFor(() => {
      const card = screen.getByRole('region', { name: copy.title });
      const total = within(card).getAllByRole('definition').at(-1);
      expect(plain(total!)).toBe('-R$ 500,00');
      expect(total!.className).toContain('text-attention');
      expect(total!.className).toContain('bg-surface');
    });
  });

  it('leaves out the lines that are zero', async () => {
    renderAt(path);

    const card = await screen.findByRole('region', { name: copy.title });
    expect(within(card).queryByText(copy.income)).toBeNull();
    expect(within(card).queryByText(copy.bills)).toBeNull();
    expect(within(card).queryByText(copy.invoices)).toBeNull();
    expect(within(card).queryByText(copy.scheduled)).toBeNull();
  });

  it('shows no number before this phone has finished downloading', async () => {
    await db.meta.delete(DOWNLOAD_COMPLETE_KEY);
    renderAt(path);

    expect(await screen.findByRole('navigation', { name: ptBR.nav.label })).toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(screen.queryByRole('region', { name: copy.title })).toBeNull();
  });

  it('shows no number while there is no account in use', async () => {
    await db.accounts.update('wallet', { archived_at: '2026-03-01T00:00:00.000Z' });
    renderAt(path);

    expect(await screen.findByRole('navigation', { name: ptBR.nav.label })).toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(screen.queryByRole('region', { name: copy.title })).toBeNull();
  });
});

describe.each([
  ['Início', '/'],
  ['Finanças', '/financas'],
])('FIN-21: the bills that need attention on %s', (_screen, path) => {
  /** The link to Contas a pagar, once it says this. */
  const linkSaying = (text: string) =>
    waitFor(() => {
      const link = screen.getByRole('link', { name: alerts.title });
      expect(link.textContent).toContain(text);
      return link;
    });

  it('counts the overdue ones and the ones due within three days, and leads to them', async () => {
    await seedPlanned('late-1', '2026-02-10');
    await seedPlanned('late-2', '2026-03-09');
    await seedPlanned('soon', '2026-03-13');
    await seedPlanned('later', '2026-03-14');
    renderAt(path);

    const link = await linkSaying(alerts.attention(2, 1));
    expect(link.getAttribute('href')).toBe('/financas/a-pagar');
  });

  it('says so when nothing is due', async () => {
    renderAt(path);

    expect(await linkSaying(alerts.attention(0, 0))).toBeTruthy();
  });

  it('does not say nothing is due before the bills were downloaded', async () => {
    await db.meta.put({ key: CURSOR_TABLES_KEY, value: ['accounts'] });
    renderAt(path);

    expect(await screen.findByRole('navigation', { name: ptBR.nav.label })).toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(screen.queryByText(alerts.attention(0, 0))).toBeNull();
  });
});

describe('FIN-21: the number on the Finanças tab', () => {
  const tab = () => screen.getByRole('link', { name: ptBR.nav.finances });

  it('is how many bills are overdue or due within three days; incomes do not count', async () => {
    await seedPlanned('late', '2026-03-09');
    await seedPlanned('soon', '2026-03-12');
    await seedPlanned('later', '2026-03-30');
    await seedPlanned('salary', '2026-03-10', { kind: 'income', recurring_rule_id: 'pay' });
    renderAt('/');

    expect((await screen.findByTestId('finances-badge')).textContent).toBe('2');
    expect(tab().getAttribute('aria-describedby')).toBe('finances-badge-description');
  });

  it('is not there when nothing is due', async () => {
    renderAt('/');

    await screen.findByRole('region', { name: copy.title });
    expect(screen.queryByTestId('finances-badge')).toBeNull();
  });

  it('shows next to the one of Afazeres, each tab described by its own sentence', async () => {
    await seedPlanned('late', '2026-03-09');
    await db.chores.put({
      ...STAMPS,
      id: 'chore',
      title: 'Regar',
      notes: null,
      assignee_id: null,
      due_date: '2026-03-09',
      recurrence: null,
      done_at: null,
      done_by: null,
    });
    renderAt('/');

    await screen.findByTestId('finances-badge');
    await screen.findByTestId('chores-badge');
    const chores = screen.getByRole('link', { name: ptBR.nav.chores });
    expect(chores.getAttribute('aria-describedby')).toBe('chores-badge-description');
    expect(document.getElementById('finances-badge-description')?.textContent).toBe(
      alerts.attention(1, 0),
    );
  });
});
