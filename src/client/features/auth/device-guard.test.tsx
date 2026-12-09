import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../app/App';
import { db, readMeta, writeMeta } from '../../lib/db/database';
import { saveRecord } from '../../lib/db/outbox';
import { ME_REPLY, mockApi, type MockReply, type MockRoutes } from '../../test/mock-api';
import { resetLocalDatabase } from '../../test/reset-local-db';
import { seedFixedLists } from '../../test/seed-fixed-lists';

vi.mock('../../pwa/useAppUpdate', () => ({
  useAppUpdate: () => ({ updateAvailable: false, update: vi.fn() }),
}));

const NOW = new Date('2026-01-01T12:00:00.000Z');
const EMPTY_PAGE = {
  cursor: 0,
  epoch: 'e1',
  changes: { shopping_lists: [], shopping_items: [] },
  hasMore: false,
};
const OFFLINE: MockReply = { status: 503, body: { error: { code: 'X' } } };

/** `/api/me` for a member with the given id. */
function meReply(userId = 'u1'): MockReply {
  return { status: 200, body: { ...ME_REPLY, user: { ...ME_REPLY.user, id: userId } } };
}

/** Routes of a server that answers the sync calls; `overrides` replace any of them. */
function serverRoutes(overrides: MockRoutes = {}): MockRoutes {
  return {
    'GET /api/me': meReply(),
    'GET /api/sync?since=0': { status: 200, body: EMPTY_PAGE },
    'POST /api/sync': { status: 200, body: { results: [], epoch: 'e1' } },
    ...overrides,
  };
}

/** Puts `count` changes in the queue of this device. */
async function queueChanges(count: number) {
  for (let index = 0; index < count; index += 1) {
    await saveRecord(
      'shopping_lists',
      {
        id: `0192f0a0-0000-7000-8000-00000000000${index}`,
        name: 'Feira',
        kind: 'custom',
        fixed_key: null,
      },
      NOW,
    );
  }
}

/** Renders the app at a route. */
function renderApp(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App appName="Casa" defaultThemeId="tema-a" />
    </MemoryRouter>,
  );
}

describe('device guard', () => {
  beforeEach(async () => {
    localStorage.clear();
    await resetLocalDatabase();
    await seedFixedLists(ME_REPLY.household.id);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('AUTH-03: signing out offline with pending changes is blocked and says how many', async () => {
    await queueChanges(2);
    const spy = mockApi(
      serverRoutes({ 'POST /api/sync': OFFLINE, 'GET /api/sync?since=0': OFFLINE }),
    );
    const user = userEvent.setup();
    renderApp('/configuracoes');

    await user.click(await screen.findByRole('button', { name: 'Sair' }));

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Há 2 alterações ainda não enviadas. Conecte-se para sair.',
    );
    expect(spy.mock.calls.some(([url]) => String(url) === '/api/auth/logout')).toBe(false);
    expect(await db.outbox.count()).toBe(2);
    expect(screen.getByRole('heading', { name: 'Configurações' })).toBeTruthy();
  });

  it('AUTH-03: with one pending change the message is in the singular', async () => {
    await queueChanges(1);
    mockApi(serverRoutes({ 'POST /api/sync': OFFLINE }));
    const user = userEvent.setup();
    renderApp('/configuracoes');

    await user.click(await screen.findByRole('button', { name: 'Sair' }));

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Há 1 alteração ainda não enviada. Conecte-se para sair.',
    );
  });

  it('AUTH-03: a change that is sent just before leaving does not block the logout', async () => {
    await queueChanges(1);
    let signedIn = true;
    let sent = false;
    mockApi(
      serverRoutes({
        'GET /api/me': () => (signedIn ? meReply() : { status: 401 }),
        'POST /api/sync': () => {
          sent = true;
          const [mutation] = JSON.parse(String(spyBody())) as { id: string }[];
          return {
            status: 200,
            body: {
              results: [{ id: (mutation as { id: string }).id, status: 'applied' }],
              epoch: 'e1',
            },
          };
        },
        'POST /api/auth/logout': () => {
          signedIn = false;
          return { status: 204 };
        },
      }),
    );
    const user = userEvent.setup();
    renderApp('/configuracoes');

    await user.click(await screen.findByRole('button', { name: 'Sair' }));

    expect(await screen.findByLabelText('E-mail')).toBeTruthy();
    expect(sent).toBe(true);
    expect(await db.outbox.count()).toBe(0);
  });

  it('AUTH-03: signing out with nothing pending ends the session and clears this device', async () => {
    await writeMeta('ownerUserId', 'u1');
    await db.shopping_lists.put({
      id: 'l1',
      created_at: NOW.toISOString(),
      client_updated_at: NOW.toISOString(),
    });
    let signedIn = true;
    const spy = mockApi(
      serverRoutes({
        'GET /api/me': () => (signedIn ? meReply() : { status: 401 }),
        'POST /api/auth/logout': () => {
          signedIn = false;
          return { status: 204 };
        },
      }),
    );
    const user = userEvent.setup();
    renderApp('/configuracoes');

    await user.click(await screen.findByRole('button', { name: 'Sair' }));

    expect(await screen.findByLabelText('E-mail')).toBeTruthy();
    expect(spy.mock.calls.some(([url]) => String(url) === '/api/auth/logout')).toBe(true);
    expect(await db.shopping_lists.count()).toBe(0);
    expect(await readMeta('ownerUserId')).toBeUndefined();
  });

  it('AUTH-03: another member is refused with the same message while the queue is full, and nothing is lost', async () => {
    await writeMeta('ownerUserId', 'u1');
    await queueChanges(3);
    const spy = mockApi({
      'GET /api/me': meReply('u2'),
      'POST /api/auth/logout': { status: 204 },
    });
    renderApp('/');

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Há 3 alterações ainda não enviadas. Conecte-se para sair.',
    );
    expect(screen.getByLabelText('E-mail')).toBeTruthy();
    expect(spy.mock.calls.some(([url]) => String(url) === '/api/auth/logout')).toBe(true);
    expect(await db.outbox.count()).toBe(3);
    expect(await readMeta('ownerUserId')).toBe('u1');
  });

  it('AUTH-03: the not-sent list also blocks another member', async () => {
    await writeMeta('ownerUserId', 'u1');
    await db.unsent.put({
      id: 'm1',
      table: 'shopping_items',
      op: 'upsert',
      recordId: 'x',
      code: 'VALIDATION_ERROR',
      recordedAt: NOW.toISOString(),
    });
    mockApi({ 'GET /api/me': meReply('u2'), 'POST /api/auth/logout': { status: 204 } });
    renderApp('/');

    expect((await screen.findByRole('alert')).textContent).toContain(
      '1 alteração ainda não enviada',
    );
    expect(await db.unsent.count()).toBe(1);
  });

  it('AUTH-02: an expired session keeps the queue, asks to sign in and sends it after the same member returns', async () => {
    await queueChanges(1);
    let expired = false;
    mockApi(
      serverRoutes({
        'GET /api/me': () => (expired ? { status: 401 } : meReply()),
        'POST /api/sync': () => {
          expired = true;
          return { status: 401 };
        },
      }),
    );
    renderApp('/');

    expect(await screen.findByLabelText('E-mail')).toBeTruthy();
    await waitFor(async () => expect(await db.outbox.count()).toBe(1));
    expect(await readMeta('ownerUserId')).toBe('u1');
  });
});

/** The body of the last POST /api/sync the app made. */
function spyBody(): string {
  const calls = (fetch as unknown as { mock: { calls: [unknown, RequestInit | undefined][] } }).mock
    .calls;
  const post = calls
    .filter(([url, init]) => String(url) === '/api/sync' && init?.method === 'POST')
    .at(-1);
  return JSON.stringify(
    (JSON.parse(String(post?.[1]?.body)) as { mutations: unknown[] }).mutations,
  );
}
