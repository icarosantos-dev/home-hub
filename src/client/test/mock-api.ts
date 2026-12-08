import { vi } from 'vitest';

export interface MockReply {
  status: number;
  body?: unknown;
}

export type MockRoutes = Record<string, MockReply | (() => MockReply)>;

export const ME_REPLY = {
  user: {
    id: 'u1',
    email: 'membro-a@example.com',
    displayName: 'Membro A',
    color: '#c2185b',
    theme: { themeId: 'tema-a' },
    mustChangePassword: false,
  },
  household: { id: 'h1', name: 'Casa', currency: 'BRL', timezone: 'America/Sao_Paulo' },
  members: [],
};

/** Replaces fetch with answers keyed by "METHOD /path"; returns the spy to inspect calls. */
export function mockApi(routes: MockRoutes) {
  const spy = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${String(input)}`;
    const route = routes[key];
    if (route === undefined) return Promise.reject(new Error(`unexpected request: ${key}`));
    const reply = typeof route === 'function' ? route() : route;
    return Promise.resolve(
      new Response(reply.body === undefined ? null : JSON.stringify(reply.body), {
        status: reply.status,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
  });
  vi.stubGlobal('fetch', spy);
  return spy;
}
