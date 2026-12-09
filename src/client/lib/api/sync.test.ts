import { afterEach, describe, expect, it, vi } from 'vitest';
import { CLIENT_SCHEMA_VERSION } from '../../../shared/schema-version';
import { getSync, postSync } from './sync';

/** Replaces fetch with one canned answer (or a network failure when `reply` is an Error). */
function stubFetch(reply: Response | Error) {
  const spy = vi.fn(() =>
    reply instanceof Error ? Promise.reject(reply) : Promise.resolve(reply),
  );
  vi.stubGlobal('fetch', spy);
  return spy;
}

/** A JSON answer. */
function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const PAGE = {
  cursor: 7,
  epoch: 'e1',
  changes: { shopping_lists: [], shopping_items: [] },
  hasMore: false,
};

describe('getSync', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('SYNC-01: asks for the changes after the cursor and tells the server the app version', async () => {
    const spy = stubFetch(json(200, PAGE));

    const outcome = await getSync(41);

    expect(outcome).toEqual({ kind: 'ok', page: PAGE });
    const [url, init] = spy.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/sync?since=41');
    expect(init.credentials).toBe('same-origin');
    expect(init.headers).toMatchObject({ 'X-Client-Schema': String(CLIENT_SCHEMA_VERSION) });
  });

  it.each([
    [401, { kind: 'unauthorized' }],
    [426, { kind: 'outdated' }],
    [409, { kind: 'resync' }],
    [429, { kind: 'offline', status: 429 }],
    [503, { kind: 'offline', status: 503 }],
    [500, { kind: 'offline', status: 500 }],
    [403, { kind: 'offline', status: 403 }],
  ])('SEG-08: reads the answer %i as %j without throwing', async (status, expected) => {
    stubFetch(json(status, { error: { code: 'X' } }));

    expect(await getSync(0)).toEqual(expected);
  });

  it('SEG-08: no answer at all, or an answer that is not a page, counts as offline', async () => {
    stubFetch(new Error('Failed to fetch'));
    expect(await getSync(0)).toEqual({ kind: 'offline' });

    stubFetch(new Response('<html>Error 1015</html>', { status: 200 }));
    expect(await getSync(0)).toEqual({ kind: 'offline' });

    stubFetch(json(200, { cursor: 'x' }));
    expect(await getSync(0)).toEqual({ kind: 'offline' });
  });
});

describe('postSync', () => {
  afterEach(() => vi.unstubAllGlobals());

  const mutation = {
    id: '0192f0a0-0000-7000-8000-000000000001',
    table: 'shopping_items' as const,
    op: 'delete' as const,
    recordId: '0192f0a0-0000-7000-8000-000000000002',
  };

  it('SYNC-01: sends the batch as JSON and reads one result per mutation', async () => {
    const reply = { results: [{ id: mutation.id, status: 'applied' }], epoch: 'e1' };
    const spy = stubFetch(json(200, reply));

    const outcome = await postSync([mutation]);

    expect(outcome).toEqual({ kind: 'ok', ...reply });
    const [url, init] = spy.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/sync');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ mutations: [mutation] });
    expect(init.headers).toMatchObject({
      'Content-Type': 'application/json',
      'X-Client-Schema': String(CLIENT_SCHEMA_VERSION),
    });
  });

  it.each([
    [401, { kind: 'unauthorized' }],
    [426, { kind: 'outdated' }],
    [429, { kind: 'offline', status: 429 }],
    [502, { kind: 'offline', status: 502 }],
    [400, { kind: 'offline', status: 400 }],
  ])('SEG-08: reads the answer %i as %j without losing the queue', async (status, expected) => {
    stubFetch(json(status, { error: { code: 'X' } }));

    expect(await postSync([mutation])).toEqual(expected);
  });

  it('SEG-08: a network failure or a damaged answer counts as offline', async () => {
    stubFetch(new Error('Failed to fetch'));
    expect(await postSync([mutation])).toEqual({ kind: 'offline' });

    stubFetch(json(200, { results: 'x' }));
    expect(await postSync([mutation])).toEqual({ kind: 'offline' });
  });
});
