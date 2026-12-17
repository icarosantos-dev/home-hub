import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../app/App';
import { BACKUP_COLUMNS, parseBackup } from '../../../shared/backup-format';
import { db, readMeta } from '../../lib/db/database';
import { saveRecord } from '../../lib/db/outbox';
import { ME_REPLY, mockApi, type MockRoutes } from '../../test/mock-api';
import { resetLocalDatabase } from '../../test/reset-local-db';
import { seedFixedLists } from '../../test/seed-fixed-lists';

vi.mock('../../pwa/useAppUpdate', () => ({
  useAppUpdate: () => ({ updateAvailable: false, update: vi.fn() }),
}));

const PAGE = {
  cursor: 0,
  epoch: 'e1',
  changes: { shopping_lists: [], shopping_items: [] },
  hasMore: false,
};
const ME = { status: 200, body: { ...ME_REPLY, members: [ME_REPLY.user] } };
const downloads: { name: string; blob: Blob }[] = [];

/** Routes of a server that is fine unless overridden. */
function routes(overrides: MockRoutes = {}): MockRoutes {
  return {
    'GET /api/me': ME,
    'GET /api/sync?since=0': { status: 200, body: PAGE },
    'POST /api/sync': { status: 200, body: { results: [], epoch: 'e1' } },
    ...overrides,
  };
}

/** A synced list, as the server would have sent it. */
function putSyncedList() {
  const row: Record<string, string | number | null> = {};
  for (const column of BACKUP_COLUMNS.shopping_lists) row[column] = null;
  return db.shopping_lists.put({
    ...row,
    id: 'l1',
    household_id: 'h1',
    created_by: 'u1',
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    client_updated_at: '2026-01-01T00:00:00.000Z',
    server_seq: 1,
    name: 'Mercado',
    kind: 'fixed',
    fixed_key: 'market',
  } as never);
}

/** Opens Settings with a signed-in member. */
async function openSettings() {
  render(
    <MemoryRouter initialEntries={['/configuracoes']}>
      <App appName="Casa" defaultThemeId="tema-a" />
    </MemoryRouter>,
  );
  await screen.findByRole('heading', { name: 'Exportar dados' });
}

describe('export section', () => {
  beforeEach(async () => {
    localStorage.clear();
    await resetLocalDatabase();
    await seedFixedLists(ME_REPLY.household.id);
    downloads.length = 0;
    let lastName = '';
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: (blob: Blob) => {
        downloads.push({ name: '', blob });
        return 'blob:fake';
      },
      revokeObjectURL: () => undefined,
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      lastName = this.download;
      const last = downloads.at(-1);
      if (last) last.name = lastName;
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('GER-05: warns that the file has financial data and should be kept somewhere safe', async () => {
    mockApi(routes());
    await openSettings();

    expect(screen.getByText(/dados financeiros/i)).toBeTruthy();
  });

  it('GER-05: the JSON button downloads a restorable file with a generic dated name', async () => {
    mockApi(routes());
    await putSyncedList();
    const user = userEvent.setup();
    await openSettings();

    await user.click(screen.getByRole('button', { name: /Exportar backup \(JSON\)/ }));

    await waitFor(() => expect(downloads).toHaveLength(1));
    expect(downloads[0]?.name).toMatch(/^backup-\d{4}-\d{2}-\d{2}\.json$/);
    const file = parseBackup((await downloads[0]?.blob.text()) as string);
    expect(file.counts).toEqual({
      shopping_lists: 3,
      shopping_items: 0,
      accounts: 0,
      categories: 0,
      credit_cards: 0,
      tags: 0,
      recurring_rules: 0,
      transactions: 0,
      chores: 0,
      chore_completions: 0,
    });
    expect(await screen.findByText(/Arquivo gerado/)).toBeTruthy();
  });

  it('GER-05: the CSV button downloads a zip', async () => {
    mockApi(routes());
    await putSyncedList();
    const user = userEvent.setup();
    await openSettings();

    await user.click(screen.getByRole('button', { name: /Exportar para planilha/ }));

    await waitFor(() => expect(downloads).toHaveLength(1));
    expect(downloads[0]?.name).toMatch(/^backup-\d{4}-\d{2}-\d{2}\.zip$/);
    expect(downloads[0]?.blob.type).toBe('application/zip');
  });

  it('GER-05: with changes still waiting, it explains and downloads nothing', async () => {
    await saveRecord(
      'shopping_lists',
      { id: 'l9', name: 'Nova', kind: 'custom', fixed_key: null },
      new Date(),
    );
    mockApi(routes({ 'POST /api/sync': { status: 503 } }));
    const user = userEvent.setup();
    await openSettings();

    await user.click(screen.getByRole('button', { name: /Exportar backup \(JSON\)/ }));

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toMatch(/Não foi possível exportar/);
    expect(downloads).toHaveLength(0);
  });

  it('GER-05: reminds to export when this device never did, and stops after an export', async () => {
    mockApi(routes());
    const user = userEvent.setup();
    await openSettings();
    expect(await screen.findByText(/ainda não exportou/)).toBeTruthy();

    await user.click(screen.getByRole('button', { name: /Exportar backup \(JSON\)/ }));

    await waitFor(() => expect(screen.queryByText(/ainda não exportou/)).toBeNull());
    expect(typeof (await readMeta('lastExportAt'))).toBe('string');
  });

  it('GER-05: reminds when the last export is older than 30 days', async () => {
    await db.meta.put({
      key: 'lastExportAt',
      value: new Date(Date.now() - 31 * 86_400_000).toISOString(),
    });
    mockApi(routes());
    await openSettings();

    expect(await screen.findByText(/mais de 30 dias/)).toBeTruthy();
  });

  it('GER-05: no reminder with a recent export', async () => {
    await db.meta.put({ key: 'lastExportAt', value: new Date().toISOString() });
    mockApi(routes());
    await openSettings();

    await waitFor(async () => expect(await readMeta('lastExportAt')).toBeTypeOf('string'));
    expect(screen.queryByText(/mais de 30 dias/)).toBeNull();
    expect(screen.queryByText(/ainda não exportou/)).toBeNull();
  });
});
