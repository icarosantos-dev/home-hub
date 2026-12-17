import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { MemoryRouter, useNavigate, type NavigateFunction } from 'react-router';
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

const copy = ptBR.reports;
const STAMPS = {
  created_at: '2026-01-01T00:00:00.000Z',
  client_updated_at: '2026-01-01T00:00:00.000Z',
  deleted_at: null,
};

/** Text with the non-breaking spaces of the currency format turned into plain ones. */
const plain = (element: HTMLElement) => (element.textContent ?? '').replaceAll(/\s/gu, ' ');

/** The router's navigation, so a test can do what the back button of the phone does. */
let navigate: NavigateFunction;

/** Keeps `navigate` pointing at the router of the app under test. */
function CaptureNavigate() {
  const current = useNavigate();
  useEffect(() => {
    navigate = current;
  }, [current]);
  return null;
}

/** Goes to another entry of the history, as the back button does with -1. */
async function go(delta: number) {
  await act(async () => {
    await navigate(delta);
  });
}

/** Starts the app on a route, with a phone that has no signal after the session check. */
function renderAt(path: string) {
  mockApi({ 'GET /api/me': { status: 200, body: { ...ME_REPLY, members: [ME_REPLY.user] } } });
  render(
    <MemoryRouter initialEntries={[path]}>
      <App appName="Casa" defaultThemeId="tema-a" />
      <CaptureNavigate />
    </MemoryRouter>,
  );
}

/** A category saved directly in the local database. */
function seedCategory(id: string, name: string, overrides: Record<string, unknown> = {}) {
  return db.categories.put({
    ...STAMPS,
    id,
    name,
    kind: 'expense',
    icon: 'other',
    color: '#00796b',
    sort_order: 0,
    archived_at: null,
    ...overrides,
  });
}

/** A confirmed expense saved directly in the local database. */
function seedExpense(
  id: string,
  date: string,
  cents: number,
  overrides: Record<string, unknown> = {},
) {
  return db.transactions.put({
    ...STAMPS,
    id,
    kind: 'expense',
    amount_cents: cents,
    reported_balance_cents: null,
    date,
    account_id: 'wallet',
    to_account_id: null,
    category_id: 'market',
    member_id: ME_REPLY.user.id,
    description: id,
    notes: null,
    status: 'confirmed',
    tag_ids: '[]',
    ...overrides,
  });
}

/** The rows of a report, as text. */
async function rowsOf(label: string): Promise<string[]> {
  const list = await screen.findByRole('list', { name: label });
  return within(list).getAllByRole('listitem').map(plain);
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
    opening_balance_cents: 0,
    opening_date: '2025-01-01',
    color: null,
    sort_order: 0,
    archived_at: null,
  });
  await seedCategory('market', 'Mercado');
  await seedCategory('housing', 'Moradia');
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('FIN-23: spending by category', () => {
  const open = () => renderAt('/financas/relatorios');

  it('is reached from Finanças', async () => {
    renderAt('/financas');

    await userEvent.click(await screen.findByRole('link', { name: copy.title }));

    expect(await screen.findByRole('heading', { name: copy.title })).toBeTruthy();
  });

  it('lists what was spent in each category this month, the largest first', async () => {
    await seedExpense('feira', '2026-03-05', 20_000);
    await seedExpense('aluguel', '2026-03-02', 150_000, { category_id: 'housing' });
    open();

    await waitFor(async () =>
      expect(await rowsOf(copy.categories.title)).toEqual([
        'MoradiaR$ 1.500,00',
        'MercadoR$ 200,00',
      ]),
    );
  });

  it('keeps the name of a category that was put away', async () => {
    await seedCategory('old', 'Academia', { archived_at: '2026-03-01T00:00:00.000Z' });
    await seedExpense('mensalidade', '2026-03-05', 9_000, { category_id: 'old' });
    open();

    await waitFor(async () =>
      expect(await rowsOf(copy.categories.title)).toEqual(['AcademiaR$ 90,00']),
    );
  });

  it('shows an expense whose category this phone does not have as uncategorized', async () => {
    await seedExpense('perdida', '2026-03-05', 1_000, { category_id: 'gone' });
    await seedExpense('outra', '2026-03-05', 500, { category_id: 'gone-too' });
    open();

    await waitFor(async () =>
      expect(await rowsOf(copy.categories.title)).toEqual([`${copy.categories.none}R$ 15,00`]),
    );
  });

  it('goes back month by month and not past the current one', async () => {
    await seedExpense('natal', '2026-02-20', 7_000);
    open();

    expect(await screen.findByText(copy.categories.empty)).toBeTruthy();
    expect(screen.getByRole('button', { name: ptBR.statement.nextMonth })).toHaveProperty(
      'disabled',
      true,
    );
    await userEvent.click(screen.getByRole('button', { name: ptBR.statement.previousMonth }));

    await waitFor(async () =>
      expect(await rowsOf(copy.categories.title)).toEqual(['MercadoR$ 70,00']),
    );
  });

  it('a tap opens the statement of that month with only that category', async () => {
    await seedExpense('feira', '2026-02-05', 20_000);
    await seedExpense('aluguel', '2026-02-02', 150_000, { category_id: 'housing' });
    open();

    await userEvent.click(
      await screen.findByRole('button', { name: ptBR.statement.previousMonth }),
    );
    await userEvent.click(await screen.findByRole('link', { name: /Mercado/ }));

    expect(
      await screen.findByRole('button', { name: ptBR.transactions.editTransaction('feira') }),
    ).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: ptBR.transactions.editTransaction('aluguel') }),
    ).toBeNull();
  });

  it('coming back from a category finds the month that was being read', async () => {
    await seedExpense('feira', '2026-01-05', 20_000);
    open();

    const previous = await screen.findByRole('button', { name: ptBR.statement.previousMonth });
    await userEvent.click(previous);
    await userEvent.click(previous);
    await userEvent.click(await screen.findByRole('link', { name: /Mercado/ }));
    await screen.findByRole('button', { name: ptBR.transactions.editTransaction('feira') });
    await go(-1);

    expect(await screen.findByText(ptBR.reports.monthName('2026-01'))).toBeTruthy();
  });

  it('filters that were cleared stay cleared when the statement is come back to', async () => {
    await seedExpense('feira', '2026-03-05', 20_000);
    await seedExpense('aluguel', '2026-03-02', 150_000, { category_id: 'housing' });
    open();

    await userEvent.click(await screen.findByRole('link', { name: /Mercado/ }));
    await userEvent.click(await screen.findByRole('button', { name: /Filtros/ }));
    await userEvent.click(await screen.findByRole('button', { name: ptBR.statement.clear }));
    await userEvent.click(screen.getByRole('link', { name: copy.title }));
    await screen.findByRole('heading', { name: copy.title });
    await go(-1);

    expect(
      await screen.findByRole('button', { name: ptBR.transactions.editTransaction('aluguel') }),
    ).toBeTruthy();
  });

  it('left open over the turn of the month, moves on to the new one', async () => {
    open();
    await screen.findByText(ptBR.reports.monthName('2026-03'));

    vi.setSystemTime(new Date('2026-04-01T15:00:00.000Z'));
    fireEvent(document, new Event('visibilitychange'));

    expect(await screen.findByText(ptBR.reports.monthName('2026-04'))).toBeTruthy();
  });

  it('does not say nothing was spent before this phone has finished downloading', async () => {
    await db.meta.delete(DOWNLOAD_COMPLETE_KEY);
    open();

    expect(await screen.findByRole('heading', { name: copy.title })).toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(screen.queryByText(copy.categories.empty)).toBeNull();
  });
});

describe('FIN-24: the last twelve months', () => {
  const open = () => renderAt('/financas/relatorios/evolucao');

  it('is reached from the other reports', async () => {
    renderAt('/financas/relatorios');

    await userEvent.click(await screen.findByRole('link', { name: copy.evolution.tab }));

    expect(await screen.findByRole('list', { name: copy.evolution.title })).toBeTruthy();
  });

  it('has twelve months, the current one first and marked as not over', async () => {
    open();

    const rows = await rowsOf(copy.evolution.title);
    expect(rows).toHaveLength(12);
    expect(rows[0]).toContain(copy.evolution.partial);
    expect(rows[1]).not.toContain(copy.evolution.partial);
  });

  it('shows what came in, what was spent and what was left', async () => {
    await seedExpense('salario', '2026-02-05', 500_000, { kind: 'income', category_id: 'pay' });
    await seedExpense('feira', '2026-02-10', 120_000);
    open();

    await waitFor(async () => {
      const february = (await rowsOf(copy.evolution.title))[1];
      expect(february).toContain('R$ 5.000,00');
      expect(february).toContain('R$ 1.200,00');
      expect(february).toContain('+ R$ 3.800,00');
    });
  });

  it('shows a month that lost money with a minus sign', async () => {
    await seedExpense('feira', '2026-02-10', 120_000);
    open();

    await waitFor(async () =>
      expect((await rowsOf(copy.evolution.title))[1]).toContain('− R$ 1.200,00'),
    );
  });

  it('shows no months of zeros before this phone has finished downloading', async () => {
    await db.meta.delete(DOWNLOAD_COMPLETE_KEY);
    open();

    expect(await screen.findByRole('heading', { name: copy.title })).toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(screen.queryByRole('list', { name: copy.evolution.title })).toBeNull();
  });

  it('narrowed to a category, shows only what was spent in it', async () => {
    await seedExpense('feira', '2026-03-05', 20_000);
    await seedExpense('aluguel', '2026-03-02', 150_000, { category_id: 'housing' });
    open();

    await screen.findByRole('option', { name: 'Moradia' });
    await userEvent.selectOptions(screen.getByLabelText(copy.evolution.category), 'Moradia');

    await waitFor(async () => {
      const march = (await rowsOf(copy.evolution.title))[0];
      expect(march).toContain('R$ 1.500,00');
      expect(march).not.toContain(copy.evolution.income);
    });
  });
});

describe('FIN-25: spending by tag', () => {
  const open = () => renderAt('/financas/relatorios/etiquetas');

  beforeEach(async () => {
    await db.tags.bulkPut([
      {
        ...STAMPS,
        id: 'trip',
        name: 'Viagem',
        name_key: 'viagem',
        color: '#00796b',
        archived_at: null,
      },
      {
        ...STAMPS,
        id: 'baby',
        name: 'Bebê',
        name_key: 'bebe',
        color: '#1565c0',
        archived_at: null,
      },
    ]);
  });

  it('adds up each tag over the last twelve months', async () => {
    await seedExpense('hotel', '2025-04-05', 80_000, { tag_ids: '["trip"]' });
    await seedExpense('fralda', '2026-03-05', 9_000, { tag_ids: '["baby"]' });
    await seedExpense('antigo', '2025-03-31', 999_999, { tag_ids: '["trip"]' });
    open();

    await waitFor(async () =>
      expect(await rowsOf(copy.tags.title)).toEqual(['ViagemR$ 800,00', 'BebêR$ 90,00']),
    );
  });

  it('follows the period chosen', async () => {
    await seedExpense('hotel', '2025-04-05', 80_000, { tag_ids: '["trip"]' });
    await seedExpense('fralda', '2026-03-05', 9_000, { tag_ids: '["baby"]' });
    open();

    fireEvent.change(await screen.findByLabelText(copy.tags.from), {
      target: { value: '2026-01' },
    });

    await waitFor(async () => expect(await rowsOf(copy.tags.title)).toEqual(['BebêR$ 90,00']));
  });

  it('left open over the turn of the month, takes the new month into the period', async () => {
    await seedExpense('mala', '2026-04-01', 5_000, { tag_ids: '["trip"]' });
    open();
    await screen.findByText(copy.tags.empty);

    vi.setSystemTime(new Date('2026-04-01T15:00:00.000Z'));
    fireEvent(document, new Event('visibilitychange'));

    await waitFor(async () => expect(await rowsOf(copy.tags.title)).toEqual(['ViagemR$ 50,00']));
  });

  it.each(['2', '2026', '2026-13'])('ignores %s, which is not a month yet', async (typed) => {
    await seedExpense('antigo', '2024-05-05', 999_999, { tag_ids: '["trip"]' });
    await seedExpense('fralda', '2026-03-05', 9_000, { tag_ids: '["baby"]' });
    open();
    const from = await screen.findByLabelText(copy.tags.from);
    // A browser without month inputs shows a text field, where the value passes through every keystroke.
    from.setAttribute('type', 'text');

    fireEvent.change(from, { target: { value: typed } });

    await waitFor(async () => expect(await rowsOf(copy.tags.title)).toEqual(['BebêR$ 90,00']));
  });

  it('says so when the period ends before it starts', async () => {
    open();

    fireEvent.change(await screen.findByLabelText(copy.tags.to), { target: { value: '2024-01' } });

    expect(await screen.findByText(copy.tags.backwards)).toBeTruthy();
  });

  it('says so when nothing in the period has a tag', async () => {
    open();

    expect(await screen.findByText(copy.tags.empty)).toBeTruthy();
  });
});
