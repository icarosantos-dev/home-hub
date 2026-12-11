import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../app/App';
import { db } from '../../lib/db/database';
import { saveRecord } from '../../lib/db/outbox';
import { ME_REPLY, mockApi, type MockReply, type MockRoutes } from '../../test/mock-api';
import { resetLocalDatabase } from '../../test/reset-local-db';

const updateState = vi.hoisted(() => ({ update: vi.fn() }));
vi.mock('../../pwa/useAppUpdate', () => ({
  useAppUpdate: () => ({ updateAvailable: false, update: updateState.update }),
}));

const NOW = new Date('2026-01-01T12:00:00.000Z');
const PAGE = {
  cursor: 0,
  epoch: 'e1',
  changes: { shopping_lists: [], shopping_items: [] },
  hasMore: false,
};
const ME: MockReply = { status: 200, body: { ...ME_REPLY } };

/** Routes of a server that is fine unless overridden. */
function routes(overrides: MockRoutes = {}): MockRoutes {
  return {
    'GET /api/me': ME,
    'GET /api/sync?since=0': { status: 200, body: PAGE },
    'POST /api/sync': { status: 200, body: { results: [], epoch: 'e1' } },
    ...overrides,
  };
}

/** Renders the app at a route. */
function renderApp(path = '/') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App appName="Casa" defaultThemeId="tema-a" />
    </MemoryRouter>,
  );
}

/** A refused change, as the engine records it. */
function unsentEntry(id: string, code = 'REFERENCE_NOT_FOUND') {
  return db.unsent.put({
    id,
    table: 'shopping_items',
    op: 'upsert',
    recordId: `record-${id}`,
    code,
    recordedAt: NOW.toISOString(),
  });
}

describe('sync indicator', () => {
  beforeEach(async () => {
    localStorage.clear();
    await resetLocalDatabase();
    updateState.update.mockClear();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('SYNC-01: shows "Sincronizado" when everything was sent', async () => {
    mockApi(routes());
    renderApp();

    expect(await screen.findByText('Sincronizado')).toBeTruthy();
  });

  it('SYNC-01: shows "Offline" and how many changes are pending when the server cannot be reached', async () => {
    await saveRecord(
      'shopping_lists',
      {
        id: '0192f0a0-0000-7000-8000-000000000001',
        name: 'Feira',
        kind: 'custom',
        fixed_key: null,
      },
      NOW,
    );
    mockApi(routes({ 'POST /api/sync': { status: 503 } }));
    renderApp();

    const indicator = await screen.findByRole('status', { name: 'Sincronização' });
    expect(await within(indicator).findByText(/Offline/)).toBeTruthy();
    // The count comes from a live query that can land a moment after the status, so wait for it.
    await vi.waitFor(() => expect(indicator.textContent).toContain('Pendente (1)'));
  });

  it('SYNC-01: an app that is too old updates itself once, then shows a button without reloading in a loop', async () => {
    mockApi(routes({ 'GET /api/sync?since=0': { status: 426 } }));
    const user = userEvent.setup();
    renderApp();

    await vi.waitFor(() => expect(updateState.update).toHaveBeenCalledTimes(1));
    await act(async () => {
      window.dispatchEvent(new Event('focus'));
    });

    const button = await screen.findByRole('button', { name: 'Atualizar o app' });
    expect(updateState.update).toHaveBeenCalledTimes(1);
    await user.click(button);
    expect(updateState.update).toHaveBeenCalledTimes(2);
  });
});

describe('not-sent list', () => {
  beforeEach(async () => {
    localStorage.clear();
    await resetLocalDatabase();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('SYNC-01: is hidden in Configurações when nothing was refused', async () => {
    mockApi(routes());
    renderApp('/configuracoes');

    await screen.findByRole('heading', { name: 'Configurações' });

    expect(screen.queryByRole('heading', { name: 'Não enviadas' })).toBeNull();
  });

  it('SYNC-01: lists each refused change with its reason, never with what was typed', async () => {
    await unsentEntry('m1');
    await unsentEntry('m2', 'VALIDATION_ERROR');
    mockApi(routes());
    renderApp('/configuracoes');

    const section = await screen.findByRole('region', { name: 'Não enviadas' });

    expect(within(section).getAllByRole('listitem')).toHaveLength(2);
    expect(section.textContent).toContain('Item de compras');
    expect(section.textContent).toContain('A lista não existe mais.');
    expect(section.textContent).toContain('Os dados não eram válidos.');
  });

  it('SYNC-01: says which record the server refused, so it can be typed again', async () => {
    await db.unsent.put({
      id: 'm9',
      table: 'accounts',
      op: 'upsert',
      recordId: 'record-m9',
      code: 'VALIDATION_ERROR',
      recordedAt: NOW.toISOString(),
      record: { name: 'Poupança <b>' },
    });
    mockApi(routes());
    renderApp('/configuracoes');

    const section = await screen.findByRole('region', { name: 'Não enviadas' });

    expect(section.textContent).toContain('“Poupança <b>”');
  });

  it('FIN-02: says which transaction the server refused by its description and amount', async () => {
    await db.unsent.put({
      id: 'm8',
      table: 'transactions',
      op: 'upsert',
      recordId: 'record-m8',
      code: 'REFERENCE_NOT_FOUND',
      recordedAt: NOW.toISOString(),
      record: { description: 'Feira <b>', amount_cents: 2590 },
    });
    mockApi(routes());
    renderApp('/configuracoes');

    const section = await screen.findByRole('region', { name: 'Não enviadas' });

    expect((section.textContent ?? '').replaceAll(/\s/gu, ' ')).toContain(
      'Lançamento “Feira <b>” R$ 25,90',
    );
  });

  it('AUTH-03: dismissing an item asks for confirmation and only then removes it', async () => {
    await unsentEntry('m1');
    mockApi(routes());
    const user = userEvent.setup();
    renderApp('/configuracoes');
    const section = await screen.findByRole('region', { name: 'Não enviadas' });

    await user.click(within(section).getByRole('button', { name: 'Dispensar' }));
    expect(await db.unsent.count()).toBe(1);
    await user.click(within(section).getByRole('button', { name: 'Cancelar' }));
    expect(await db.unsent.count()).toBe(1);

    await user.click(within(section).getByRole('button', { name: 'Dispensar' }));
    await user.click(within(section).getByRole('button', { name: 'Confirmar' }));

    await vi.waitFor(async () => expect(await db.unsent.count()).toBe(0));
    expect(screen.queryByRole('region', { name: 'Não enviadas' })).toBeNull();
  });
});
