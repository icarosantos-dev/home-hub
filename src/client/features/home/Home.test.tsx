import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { todayInTimeZone } from '../../../shared/date';
import { shiftMonth } from '../../../shared/invoice';
import { monthOf } from '../../../shared/statement';
import { App } from '../../app/App';
import { ptBR } from '../../i18n/pt-BR';
import { db, DOWNLOAD_COMPLETE_KEY, EPOCH_KEY } from '../../lib/db/database';
import { ME_REPLY, mockApi } from '../../test/mock-api';
import { resetLocalDatabase } from '../../test/reset-local-db';

vi.mock('../../pwa/useAppUpdate', () => ({
  useAppUpdate: () => ({ updateAvailable: false, update: vi.fn() }),
}));

const copy = ptBR.summary;
const TODAY = todayInTimeZone(new Date(), ME_REPLY.household.timezone);
const THIS_MONTH = monthOf(TODAY);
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

/** An account that opened with R$ 1.000,00. */
function seedAccount(overrides: Record<string, unknown> = {}) {
  return db.accounts.put({
    ...STAMPS,
    id: 'wallet',
    name: 'Carteira',
    type: 'wallet',
    opening_balance_cents: 100_000,
    opening_date: '2026-01-01',
    color: null,
    sort_order: 0,
    archived_at: null,
    ...overrides,
  });
}

/** An expense of R$ 100,00 today from the wallet, with whatever a case changes. */
function seedTransaction(id: string, overrides: Record<string, unknown> = {}) {
  return db.transactions.put({
    ...STAMPS,
    id,
    kind: 'expense',
    amount_cents: 10_000,
    date: TODAY,
    account_id: 'wallet',
    to_account_id: null,
    category_id: 'market',
    member_id: 'u1',
    description: id,
    notes: null,
    status: 'confirmed',
    tag_ids: '[]',
    ...overrides,
  });
}

/** Waits until the summary shows these three amounts. */
function summaryShows(income: string, expense: string, result: string) {
  return waitFor(() => {
    const summary = screen.getByRole('region', { name: copy.title(THIS_MONTH) });
    const values = within(summary)
      .getAllByRole('definition')
      .map((each) => plain(each));
    expect(values).toEqual([income, expense, result]);
  });
}

beforeEach(async () => {
  localStorage.clear();
  await resetLocalDatabase();
  // As on a phone whose first sync has finished; the case before that has its own test.
  await db.meta.bulkPut([
    { key: EPOCH_KEY, value: 'epoch-1' },
    { key: DOWNLOAD_COMPLETE_KEY, value: true },
  ]);
});
afterEach(() => vi.unstubAllGlobals());

describe.each([
  ['Início', '/'],
  ['Finanças', '/financas'],
])('FIN-10: the month summary on %s', (_screen, path) => {
  beforeEach(() => seedAccount());

  it('shows income, expenses and result of the current month only', async () => {
    await seedTransaction('salary', { kind: 'income', amount_cents: 500_000 });
    await seedTransaction('market');
    await seedTransaction('old', { date: `${shiftMonth(THIS_MONTH, -1)}-15` });
    renderAt(path);

    await summaryShows('R$ 5.000,00', 'R$ 100,00', 'R$ 4.900,00');
  });

  it('shows a month that spent more than it received with a minus sign', async () => {
    await seedTransaction('market');
    renderAt(path);

    await summaryShows('R$ 0,00', 'R$ 100,00', '-R$ 100,00');
  });

  it('follows what arrives in the local database', async () => {
    renderAt(path);
    await summaryShows('R$ 0,00', 'R$ 0,00', 'R$ 0,00');

    await seedTransaction('market');

    await summaryShows('R$ 0,00', 'R$ 100,00', '-R$ 100,00');
  });

  it('does not count invoice payments, transfers or adjustments', async () => {
    await seedTransaction('payment', { kind: 'card_payment', category_id: null });
    await seedTransaction('transfer', { kind: 'transfer', category_id: null });
    await seedTransaction('adjustment', {
      kind: 'adjustment',
      amount_cents: 0,
      reported_balance_cents: 90_000,
      category_id: null,
    });
    await seedTransaction('purchase', { card_id: 'card', invoice_month: THIS_MONTH });
    renderAt(path);

    await summaryShows('R$ 0,00', 'R$ 100,00', '-R$ 100,00');
  });
});

describe('FIN-10: where the summary sits', () => {
  it('comes before the accounts and their balances on Finanças', async () => {
    await seedAccount();
    renderAt('/financas');

    const summary = await screen.findByRole('region', { name: copy.title(THIS_MONTH) });
    const total = await screen.findByTestId('accounts-total');

    expect(summary.compareDocumentPosition(total)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('does not follow the month chosen in the statement', async () => {
    await seedAccount();
    await seedTransaction('market');
    renderAt('/financas');
    await summaryShows('R$ 0,00', 'R$ 100,00', '-R$ 100,00');

    await userEvent.click(
      await screen.findByRole('button', { name: ptBR.statement.previousMonth }),
    );

    await summaryShows('R$ 0,00', 'R$ 100,00', '-R$ 100,00');
  });

  it('moves the statement to the new month together with the summary when the app comes back', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-30T15:00:00.000Z') });
    try {
      await seedAccount();
      await seedTransaction('market', { date: '2026-11-30' });
      renderAt('/financas');
      await screen.findByText(ptBR.statement.monthLabel('2026-11'));

      vi.setSystemTime(new Date('2026-12-01T15:00:00.000Z'));
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });

      expect(await screen.findByText(ptBR.statement.monthLabel('2026-12'))).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('is not shown on Finanças before there is an account', async () => {
    renderAt('/financas');

    expect(await screen.findByText(ptBR.finances.empty)).toBeTruthy();
    expect(screen.queryByRole('region', { name: copy.title(THIS_MONTH) })).toBeNull();
  });

  it('gives way on Início to the invitation to create the first account', async () => {
    renderAt('/');

    const link = await screen.findByRole('link', { name: ptBR.home.firstAccount });

    expect(link.getAttribute('href')).toBe('/financas');
    expect(screen.queryByRole('region', { name: copy.title(THIS_MONTH) })).toBeNull();
  });

  it.each([
    ['Início', '/'],
    ['Finanças', '/financas'],
  ])(
    'stays on %s when every account was put away, since the month was still spent',
    async (_screen, path) => {
      await seedAccount({ archived_at: STAMPS.created_at });
      await seedTransaction('market');
      renderAt(path);

      await summaryShows('R$ 0,00', 'R$ 100,00', '-R$ 100,00');
      expect(screen.queryByRole('link', { name: ptBR.home.firstAccount })).toBeNull();
    },
  );

  it('gives way to the invitation when the only account was deleted', async () => {
    await seedAccount({ deleted_at: STAMPS.created_at });
    renderAt('/');

    expect(await screen.findByRole('link', { name: ptBR.home.firstAccount })).toBeTruthy();
  });

  it.each([
    ['Início', '/'],
    ['Finanças', '/financas'],
  ])(
    'moves to the new month on %s when the app comes back to the screen',
    async (_screen, path) => {
      vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-30T15:00:00.000Z') });
      try {
        await seedAccount();
        renderAt(path);
        await screen.findByRole('region', { name: copy.title('2026-11') });

        vi.setSystemTime(new Date('2026-12-01T15:00:00.000Z'));
        act(() => {
          document.dispatchEvent(new Event('visibilitychange'));
        });

        expect(await screen.findByRole('region', { name: copy.title('2026-12') })).toBeTruthy();
      } finally {
        vi.useRealTimers();
      }
    },
  );
});

describe('FIN-10: Início', () => {
  /** A list and one waiting item in it. */
  async function seedListWithItem(listId: string, overrides: Record<string, unknown> = {}) {
    await db.shopping_lists.put({
      ...STAMPS,
      id: listId,
      name: listId,
      kind: 'custom',
      ...overrides,
    });
    await db.shopping_items.put({
      ...STAMPS,
      id: `item-of-${listId}`,
      list_id: listId,
      name: 'Café',
      name_key: 'cafe',
      quantity: null,
      unit: null,
      note: null,
      checked_at: null,
      cleared_at: null,
    });
  }

  it('greets the member and, with no account yet, invites to create the first one', async () => {
    renderAt('/');

    expect(await screen.findByText(`${ptBR.home.greeting} Membro A`)).toBeTruthy();
    expect(await screen.findByRole('link', { name: ptBR.home.firstAccount })).toBeTruthy();
  });

  it('leads to Finanças from the summary', async () => {
    await seedAccount();
    renderAt('/');

    const link = await screen.findByRole('link', { name: ptBR.home.seeFinances });

    expect(link.getAttribute('href')).toBe('/financas');
  });

  it('says how many items are waiting in the shopping lists, and leads there', async () => {
    await seedListWithItem('feira');
    await seedListWithItem('obra');
    renderAt('/');

    const link = await screen.findByRole('link', { name: new RegExp(ptBR.home.toBuy(2), 'u') });

    expect(link.getAttribute('href')).toBe('/compras');
  });

  it('draws the shortcut to the shopping lists with the icon of the tab, hidden from screen readers', async () => {
    renderAt('/');

    const link = await screen.findByRole('link', { name: new RegExp(ptBR.home.toBuy(0), 'u') });

    expect(link.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('does not count the items of a list that was deleted', async () => {
    await seedListWithItem('feira');
    await seedListWithItem('obra', { deleted_at: STAMPS.created_at });
    renderAt('/');

    expect(
      await screen.findByRole('link', { name: new RegExp(ptBR.home.toBuy(1), 'u') }),
    ).toBeTruthy();
  });

  it('does not say there is nothing yet on a phone whose first sync has not finished', async () => {
    // The epoch is already there after the first page; only the last one marks the download complete.
    await db.meta.delete(DOWNLOAD_COMPLETE_KEY);
    renderAt('/');

    await screen.findByText(`${ptBR.home.greeting} Membro A`);
    await new Promise((resolve) => setTimeout(resolve, 300));

    expect(screen.queryByRole('link', { name: ptBR.home.firstAccount })).toBeNull();
    expect(screen.queryByText(ptBR.home.toBuy(0))).toBeNull();
  });

  it('says when there is nothing to buy', async () => {
    renderAt('/');

    expect(
      await screen.findByRole('link', { name: new RegExp(ptBR.home.toBuy(0), 'u') }),
    ).toBeTruthy();
  });
});
