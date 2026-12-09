import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { vi } from 'vitest';
import { normalizeName } from '../../../shared/shopping';
import { App } from '../../app/App';
import { db } from '../../lib/db/database';
import { ME_REPLY, mockApi, type MockRoutes } from '../../test/mock-api';

vi.mock('../../pwa/useAppUpdate', () => ({
  useAppUpdate: () => ({ updateAvailable: false, update: vi.fn() }),
}));

export const HOUSEHOLD_ID = ME_REPLY.household.id;
export const MEMBER_ID = ME_REPLY.user.id;
export const OWN_LIST_ID = '0192f0a0-0000-7000-8000-0000000000c1';
const PAGE = {
  cursor: 0,
  epoch: 'e1',
  changes: { shopping_lists: [], shopping_items: [] },
  hasMore: false,
};

/** Routes of a server that is fine; the sync pages are empty so the screens show what the test seeded. */
export function onlineRoutes(overrides: MockRoutes = {}): MockRoutes {
  return {
    'GET /api/me': { status: 200, body: { ...ME_REPLY, members: [ME_REPLY.user] } },
    'GET /api/sync?since=0': { status: 200, body: PAGE },
    'POST /api/sync': { status: 200, body: { results: [], epoch: 'e1' } },
    ...overrides,
  };
}

/** A server that cannot be reached after the session check: the phone is in the market without signal. */
export function offlineRoutes(): MockRoutes {
  return { 'GET /api/me': onlineRoutes()['GET /api/me'] as MockRoutes[string] };
}

/** Starts the app at a route with the given server. */
export function renderShopping(path: string, routes: MockRoutes = onlineRoutes()) {
  const spy = mockApi(routes);
  render(
    <MemoryRouter initialEntries={[path]}>
      <App appName="Casa" defaultThemeId="tema-a" />
    </MemoryRouter>,
  );
  return spy;
}

/** Saves an own list directly in the local database, as if it had been synced. */
export function seedList(name = 'Churrasco', id = OWN_LIST_ID) {
  return db.shopping_lists.put({
    id,
    name,
    kind: 'custom',
    fixed_key: null,
    created_at: '2026-06-01T00:00:00.000Z',
    client_updated_at: '2026-06-01T00:00:00.000Z',
    deleted_at: null,
  });
}

let counter = 0;

/** Saves an item directly in the local database; override what the test cares about. */
export function seedItem(overrides: Record<string, unknown> & { name: string }) {
  counter += 1;
  return db.shopping_items.put({
    id: `0192f0a0-0000-7000-8000-${String(counter).padStart(12, '0')}`,
    list_id: OWN_LIST_ID,
    name_key: normalizeName(overrides.name),
    quantity: null,
    unit: null,
    note: null,
    checked_at: null,
    checked_by: null,
    cleared_at: null,
    created_at: '2026-06-01T00:00:00.000Z',
    client_updated_at: '2026-06-01T00:00:00.000Z',
    deleted_at: null,
    ...overrides,
  });
}
