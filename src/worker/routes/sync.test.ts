import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { applyAllMigrations } from '../db/test-helpers';
import { id, itemUpsert, listUpsert, seedSyncCounter } from '../db/sync-test-helpers';
import { CLIENT_SCHEMA_HEADER, CLIENT_SCHEMA_VERSION } from '../../shared/schema-version';
import {
  getWithCookie,
  postJson,
  resetDatabase,
  seedMember,
  sessionCookieFor,
} from './test-helpers';

const SYNC_PATH = '/api/sync';

/** Cookie for member A plus the current app version header, as the real client sends. */
async function clientHeaders(): Promise<{ cookie: string; schema: string }> {
  return { cookie: await sessionCookieFor('u1'), schema: String(CLIENT_SCHEMA_VERSION) };
}

/** GET /api/sync as a client of the given app version. */
function getSync(query: string, cookie: string, schema: string | null) {
  return getWithCookie(
    `${SYNC_PATH}${query}`,
    cookie,
    schema === null ? {} : { [CLIENT_SCHEMA_HEADER]: schema },
  );
}

describe('/api/sync', () => {
  beforeAll(applyAllMigrations);
  beforeEach(async () => {
    await resetDatabase();
    await seedMember();
    await seedSyncCounter('h1');
  });

  it('SYNC-01: needs a session', async () => {
    const response = await getSync('', '', String(CLIENT_SCHEMA_VERSION));
    expect(response.status).toBe(401);
  });

  it('SYNC-01: refuses an app version that is missing or too old with 426 CLIENT_OUTDATED', async () => {
    const { cookie } = await clientHeaders();

    for (const schema of [null, '0', 'abc']) {
      const response = await getSync('', cookie, schema);
      expect(response.status).toBe(426);
      expect(await response.json()).toMatchObject({ error: { code: 'CLIENT_OUTDATED' } });
    }
    const write = await postJson(SYNC_PATH, { mutations: [] }, { cookie });
    expect(write.status).toBe(426);
  });

  it('SYNC-01: the first sync returns the epoch, the cursor and an empty change list', async () => {
    const { cookie, schema } = await clientHeaders();

    const response = await getSync('', cookie, schema);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      cursor: 0,
      epoch: 'epoca-1',
      changes: {
        shopping_lists: [],
        shopping_items: [],
        accounts: [],
        categories: [],
        credit_cards: [],
        tags: [],
        recurring_rules: [],
        transactions: [],
        chores: [],
        chore_completions: [],
      },
      hasMore: false,
    });
  });

  it.each(['?since=abc', '?since=-1', '?since=1.5', '?since=99999999999999999999', '?since='])(
    'SEG-02: refuses the cursor %s with a plain 400',
    async (query) => {
      const { cookie, schema } = await clientHeaders();

      const response = await getSync(query, cookie, schema);

      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ error: { code: 'VALIDATION_ERROR' } });
    },
  );

  it('SYNC-01: a cursor ahead of the counter answers 409 RESYNC_REQUIRED', async () => {
    const { cookie, schema } = await clientHeaders();

    const response = await getSync('?since=5', cookie, schema);

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: { code: 'RESYNC_REQUIRED' } });
  });

  it('SYNC-01: what one device sends, the other reads on its next sync', async () => {
    const { cookie, schema } = await clientHeaders();
    const sent = await postJson(
      SYNC_PATH,
      { mutations: [listUpsert(1, 10), itemUpsert(2, 20, 10)] },
      { cookie, headers: { [CLIENT_SCHEMA_HEADER]: schema } },
    );
    expect(sent.status).toBe(200);
    expect(await sent.json()).toEqual({
      results: [
        { id: id(1), status: 'applied' },
        { id: id(2), status: 'applied' },
      ],
      epoch: 'epoca-1',
    });

    const read = await getSync('?since=0', cookie, schema);

    const page = (await read.json()) as {
      cursor: number;
      changes: Record<string, { id: string }[]>;
    };
    expect(page.cursor).toBe(2);
    expect(page.changes.shopping_lists?.map((row) => row.id)).toEqual([id(10)]);
    expect(page.changes.shopping_items?.map((row) => row.id)).toEqual([id(20)]);
  });

  it('SEG-02: more than 10 mutations, no mutations or an unknown field is a 400', async () => {
    const { cookie, schema } = await clientHeaders();
    const headers = { [CLIENT_SCHEMA_HEADER]: schema };
    const eleven = Array.from({ length: 11 }, (_, index) => listUpsert(index + 1, index + 100));

    for (const body of [
      { mutations: eleven },
      { mutations: [] },
      { mutations: [listUpsert(1, 10)], x: 1 },
      {},
    ]) {
      const response = await postJson(SYNC_PATH, body, { cookie, headers });
      expect(response.status).toBe(400);
    }
  });

  it('SYNC-01: stays closed while the password is still temporary', async () => {
    await seedMember({ id: 'u9', email: 'membro-c@example.com', mustChangePassword: true });
    const cookie = await sessionCookieFor('u9');

    const response = await getSync('', cookie, String(CLIENT_SCHEMA_VERSION));

    expect(response.status).toBe(403);
  });
});
