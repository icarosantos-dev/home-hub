import { env } from 'cloudflare:workers';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CLIENT_SCHEMA_HEADER, CLIENT_SCHEMA_VERSION } from '../../shared/schema-version';
import { MAX_ITEM_NAME_LENGTH, MAX_NOTE_LENGTH } from '../../shared/schemas/sync';
import {
  CONTROL_CHARACTER_PAYLOADS,
  FORBIDDEN_KEYS,
  OUT_OF_RANGE_NUMBER_JSON,
  SQL_INJECTION_PAYLOADS,
  textOfLength,
  WEIRD_UNICODE_PAYLOADS,
  XSS_PAYLOADS,
} from '../../../tests/fixtures/attack-payloads';
import {
  deleteMutation,
  id,
  insertItem,
  insertList,
  installFailingItemTrigger,
  itemUpsert,
  listUpsert,
  rowOf,
  seedSyncCounter,
} from '../db/sync-test-helpers';
import { applyAllMigrations } from '../db/test-helpers';
import {
  getWithCookie,
  ORIGIN,
  postJson,
  resetDatabase,
  seedMember,
  sessionCookieFor,
} from './test-helpers';

const SYNC_PATH = '/api/sync';
const VERSION = { [CLIENT_SCHEMA_HEADER]: String(CLIENT_SCHEMA_VERSION) };

interface SyncAnswer {
  results: { id: string; status: string; error?: { code: string }; current?: unknown }[];
}

/** Sends mutations as the member with this cookie, with the current app version. */
async function send(
  cookie: string,
  mutations: unknown[],
): Promise<{ status: number; body: SyncAnswer }> {
  const response = await postJson(SYNC_PATH, { mutations }, { cookie, headers: VERSION });
  return { status: response.status, body: (await response.json()) as SyncAnswer };
}

/** Every row of the synced tables, to prove that a refused request changed nothing. */
async function snapshot(): Promise<unknown> {
  const lists = await env.DB.prepare('SELECT * FROM shopping_lists ORDER BY id').all();
  const items = await env.DB.prepare('SELECT * FROM shopping_items ORDER BY id').all();
  const accounts = await env.DB.prepare('SELECT * FROM accounts ORDER BY id').all();
  const categories = await env.DB.prepare('SELECT * FROM categories ORDER BY id').all();
  const cards = await env.DB.prepare('SELECT * FROM credit_cards ORDER BY id').all();
  const tags = await env.DB.prepare('SELECT * FROM tags ORDER BY id').all();
  const transactions = await env.DB.prepare('SELECT * FROM transactions ORDER BY id').all();
  const chores = await env.DB.prepare('SELECT * FROM chores ORDER BY id').all();
  const completions = await env.DB.prepare('SELECT * FROM chore_completions ORDER BY id').all();
  const counters = await env.DB.prepare('SELECT * FROM sync_counter ORDER BY household_id').all();
  return [
    lists.results,
    items.results,
    accounts.results,
    categories.results,
    cards.results,
    tags.results,
    transactions.results,
    chores.results,
    completions.results,
    counters.results,
  ];
}

/** Rows of the synced tables only: ignored writes still use up a counter number, which is harmless. */
async function rowsSnapshot(): Promise<unknown> {
  return ((await snapshot()) as unknown[]).slice(0, -1);
}

/** Names of all tables, to prove that none was dropped. */
async function tableNames(): Promise<string[]> {
  const rows = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all<{
    name: string;
  }>();
  return rows.results.map((row) => row.name).sort();
}

describe('/api/sync security', () => {
  let cookieA: string;
  let cookieOther: string;

  beforeAll(applyAllMigrations);
  beforeEach(async () => {
    await resetDatabase();
    await seedMember({ id: 'u1', householdId: 'h1' });
    await seedMember({
      id: 'u2',
      householdId: 'h1',
      email: 'membro-b@example.com',
      color: '#00796b',
    });
    await seedMember({ id: 'u3', householdId: 'h2', email: 'membro-c@example.com' });
    await seedSyncCounter('h1', 10);
    await seedSyncCounter('h2', 10);
    await installFailingItemTrigger();
    cookieA = await sessionCookieFor('u1');
    cookieOther = await sessionCookieFor('u3');
    await insertList({ id: id(1), householdId: 'h1', name: 'Lista do lar 1', serverSeq: 1 });
    await insertItem({
      id: id(2),
      householdId: 'h1',
      listId: id(1),
      name: 'Item do lar 1',
      serverSeq: 2,
    });
  });

  describe('SEG-01: SQL injection', () => {
    it.each(SQL_INJECTION_PAYLOADS)(
      'stores %j as plain text and every table survives',
      async (payload) => {
        const tablesBefore = await tableNames();

        const { body } = await send(cookieA, [
          listUpsert(1, 10, { name: payload }),
          itemUpsert(2, 20, 10, {
            name: payload,
            name_key: payload.toLowerCase().slice(0, 120),
            note: payload,
            unit: payload.slice(0, 20),
          }),
        ]);

        expect(body.results.map((result) => result.status)).toEqual(['applied', 'applied']);
        expect(await rowOf('shopping_lists', id(10))).toMatchObject({ name: payload.trim() });
        expect(await rowOf('shopping_items', id(20))).toMatchObject({ note: payload });
        expect(await tableNames()).toEqual(tablesBefore);
        const users = await env.DB.prepare('SELECT COUNT(*) AS total FROM users').first<{
          total: number;
        }>();
        expect(users?.total).toBe(3);
        const read = await getWithCookie(`${SYNC_PATH}?since=0`, cookieA, VERSION);
        expect(JSON.stringify(await read.json())).toContain(
          JSON.stringify(payload.trim()).slice(1, -1),
        );
      },
    );

    it.each(SQL_INJECTION_PAYLOADS)(
      'refuses %j as an id, a table, an operation or a cursor',
      async (payload) => {
        const before = await snapshot();

        const { body } = await send(cookieA, [
          { ...itemUpsert(1, 20, 1), id: id(1), table: payload },
          { ...itemUpsert(2, 21, 1), op: payload },
          deleteMutation(3, 'shopping_items', 2) && {
            id: id(3),
            table: 'shopping_items',
            op: 'delete',
            recordId: payload,
          },
          itemUpsert(4, 22, 1, { id: payload }),
          itemUpsert(5, 23, 1, { list_id: payload }),
        ]);

        expect(body.results.map((result) => result.status)).toEqual([
          'rejected',
          'rejected',
          'rejected',
          'rejected',
          'rejected',
        ]);
        expect(await snapshot()).toEqual(before);
        const cursor = await getWithCookie(
          `${SYNC_PATH}?since=${encodeURIComponent(payload)}`,
          cookieA,
          VERSION,
        );
        expect(cursor.status).toBe(400);
        expect(await tableNames()).toContain('users');
      },
    );
  });

  describe('SEG-03: scripts in text', () => {
    it.each(XSS_PAYLOADS)(
      'keeps %j as inert text served as JSON, never as a page',
      async (payload) => {
        await send(cookieA, [
          itemUpsert(1, 20, 1, { name: payload, name_key: 'x', note: payload }),
        ]);

        const read = await getWithCookie(`${SYNC_PATH}?since=0`, cookieA, VERSION);

        expect(read.headers.get('Content-Type')).toContain('application/json');
        expect(read.headers.get('X-Content-Type-Options')).toBe('nosniff');
        expect(await rowOf('shopping_items', id(20))).toMatchObject({
          name: payload,
          note: payload,
        });
      },
    );
  });

  describe('SEG-02: limits on what comes in', () => {
    it('accepts the longest name and note and refuses one character more, changing nothing', async () => {
      const before = await snapshot();

      const { body } = await send(cookieA, [
        itemUpsert(1, 20, 1, { name: textOfLength(MAX_ITEM_NAME_LENGTH + 1) }),
        itemUpsert(2, 21, 1, { note: textOfLength(MAX_NOTE_LENGTH + 1) }),
        listUpsert(3, 22, { name: textOfLength(MAX_ITEM_NAME_LENGTH + 1) }),
      ]);

      expect(body.results.map((result) => result.status)).toEqual([
        'rejected',
        'rejected',
        'rejected',
      ]);
      expect(await snapshot()).toEqual(before);
      const ok = await send(cookieA, [
        itemUpsert(4, 23, 1, {
          name: textOfLength(MAX_ITEM_NAME_LENGTH),
          note: textOfLength(MAX_NOTE_LENGTH),
        }),
      ]);
      expect(ok.body.results[0]?.status).toBe('applied');
    });

    it.each(CONTROL_CHARACTER_PAYLOADS)('refuses the name %j', async (payload) => {
      const { body } = await send(cookieA, [itemUpsert(1, 20, 1, { name: payload })]);

      expect(body.results[0]?.status).toBe('rejected');
      expect(await rowOf('shopping_items', id(20))).toBeNull();
    });

    it.each(WEIRD_UNICODE_PAYLOADS)(
      'stores the odd text %j without breaking the read',
      async (payload) => {
        const { body } = await send(cookieA, [itemUpsert(1, 20, 1, { note: payload })]);

        expect(body.results[0]?.status).toBe('applied');
        const read = await getWithCookie(`${SYNC_PATH}?since=0`, cookieA, VERSION);
        expect(read.status).toBe(200);
        expect(await rowOf('shopping_items', id(20))).toMatchObject({ note: payload });
      },
    );

    it.each(OUT_OF_RANGE_NUMBER_JSON)('refuses the quantity %s', async (quantityJson) => {
      const before = await snapshot();
      const mutation = itemUpsert(1, 20, 1, { quantity: '__QUANTITY__' });
      const rawBody = JSON.stringify({ mutations: [mutation] }).replace(
        '"__QUANTITY__"',
        quantityJson,
      );

      const response = await postJson(SYNC_PATH, null, {
        cookie: cookieA,
        headers: VERSION,
        rawBody,
      });

      const body = (await response.json()) as SyncAnswer;
      expect(response.status).toBe(200);
      expect(body.results[0]?.status).toBe('rejected');
      expect(await snapshot()).toEqual(before);
    });

    it.each(FORBIDDEN_KEYS)('refuses the extra key %s in a record', async (key) => {
      const mutation = itemUpsert(1, 20, 1);
      const rawBody = JSON.stringify({ mutations: [mutation] }).replace(
        '"name":"Arroz"',
        `"name":"Arroz","${key}":{"admin":true}`,
      );

      const response = await postJson(SYNC_PATH, null, {
        cookie: cookieA,
        headers: VERSION,
        rawBody,
      });

      const body = (await response.json()) as SyncAnswer;
      expect(body.results[0]?.status).toBe('rejected');
      expect(await rowOf('shopping_items', id(20))).toBeNull();
    });

    it.each([
      ['a body that is not JSON', 'not json'],
      ['a null body', 'null'],
      ['mutations as an object', '{"mutations":{}}'],
      ['mutations as text', '{"mutations":"x"}'],
      ['a mutation that is a number', '{"mutations":[1]}'],
      ['a mutation with a list as id', '{"mutations":[{"id":[1]}]}'],
    ])('answers 400 to %s', async (_label, rawBody) => {
      const response = await postJson(SYNC_PATH, null, {
        cookie: cookieA,
        headers: VERSION,
        rawBody,
      });

      expect(response.status).toBe(400);
    });

    it('refuses 11 mutations and a body over 64 KB without writing anything', async () => {
      const before = await snapshot();
      const eleven = Array.from({ length: 11 }, (_, index) => listUpsert(index + 1, index + 100));
      const big = postJson(
        SYNC_PATH,
        { mutations: [itemUpsert(1, 20, 1, { note: textOfLength(70 * 1024) })] },
        { cookie: cookieA, headers: VERSION },
      );

      expect((await send(cookieA, eleven)).status).toBe(400);
      expect((await big).status).toBe(413);
      expect(await snapshot()).toEqual(before);
    });

    it('refuses a write from another site or without JSON (SEG-04)', async () => {
      const before = await snapshot();

      const foreign = await postJson(
        SYNC_PATH,
        { mutations: [listUpsert(1, 10)] },
        {
          cookie: cookieA,
          headers: VERSION,
          origin: 'https://outro-site.example.org',
        },
      );
      const notJson = await postJson(
        SYNC_PATH,
        { mutations: [listUpsert(1, 10)] },
        {
          cookie: cookieA,
          headers: VERSION,
          contentType: 'text/plain',
        },
      );

      expect([foreign.status, notJson.status]).toEqual([403, 415]);
      expect(await snapshot()).toEqual(before);
    });
  });

  describe('SEG-06: one household never reaches another', () => {
    it('cannot change, delete or point to the records of another household', async () => {
      const before = await rowsSnapshot();

      const { body } = await send(cookieOther, [
        listUpsert(1, 1, { name: 'Invasão' }),
        itemUpsert(2, 2, 1, { name: 'Invasão' }),
        itemUpsert(3, 30, 1, { name: 'Novo item em lista alheia' }),
        deleteMutation(4, 'shopping_items', 2),
        deleteMutation(5, 'shopping_lists', 1),
      ]);

      expect(body.results.map((result) => result.status)).toEqual([
        'ignored',
        'rejected',
        'rejected',
        'ignored',
        'ignored',
      ]);
      expect(await rowsSnapshot()).toEqual(before);
    });

    it('never shows the other household its rows, not even as `current` of a refused mutation', async () => {
      const { body } = await send(cookieOther, [
        listUpsert(1, 1, { name: 'Invasão' }),
        itemUpsert(2, 30, 1),
        { id: id(3), table: 'shopping_lists', op: 'upsert', record: { id: id(1), name: '' } },
      ]);

      for (const result of body.results) expect(result.current ?? null).toBeNull();
      expect(JSON.stringify(body)).not.toContain('Lista do lar 1');
      const read = await getWithCookie(`${SYNC_PATH}?since=0`, cookieOther, VERSION);
      expect(JSON.stringify(await read.json())).not.toContain('lar 1');
    });

    it('takes the household, author and numbers from the session, whatever the client sends', async () => {
      await send(cookieOther, [
        listUpsert(1, 40, {
          household_id: 'h1',
          created_by: 'u1',
          updated_by: 'u1',
          server_seq: 1,
          deleted_at: EARLIER_DELETE,
        }),
      ]);

      expect(await rowOf('shopping_lists', id(40))).toMatchObject({
        household_id: 'h2',
        created_by: 'u3',
        updated_by: 'u3',
        deleted_at: null,
      });
    });

    it('refuses to mark an item as checked by a member of another household', async () => {
      const { body } = await send(cookieA, [
        itemUpsert(1, 20, 1, { checked_by: 'u3', checked_at: '2026-01-01T11:00:00.000Z' }),
      ]);

      expect(body.results[0]).toMatchObject({
        status: 'rejected',
        error: { code: 'REFERENCE_NOT_FOUND' },
      });
    });

    it("lets two members of the same household see and change each other's records", async () => {
      const cookieB = await sessionCookieFor('u2');

      const { body } = await send(cookieB, [
        listUpsert(1, 1, { name: 'Renomeada pelo outro membro' }),
      ]);

      expect(body.results[0]?.status).toBe('applied');
      expect(await rowOf('shopping_lists', id(1))).toMatchObject({
        name: 'Renomeada pelo outro membro',
        updated_by: 'u2',
        created_by: 'u1',
      });
    });
  });

  describe('SEG-07: no session, no work', () => {
    it.each([
      ['no cookie', ''],
      ['a made-up token', '__Host-session=nao-existe'],
      ['a cookie with the wrong name', 'session=abc'],
    ])('answers 401 to %s before looking at the version or the body', async (_label, cookie) => {
      const before = await snapshot();

      const read = await getWithCookie(`${SYNC_PATH}?since=abc`, cookie);
      const write = await postJson(SYNC_PATH, { mutations: 'lixo' }, { cookie });

      expect([read.status, write.status]).toEqual([401, 401]);
      expect(await snapshot()).toEqual(before);
    });

    it('answers other methods with a plain 404', async () => {
      for (const method of ['PUT', 'DELETE', 'PATCH']) {
        const response = await (
          await import('cloudflare:workers')
        ).exports.default.fetch(
          new Request(`${ORIGIN}${SYNC_PATH}`, {
            method,
            headers: {
              Origin: ORIGIN,
              'Content-Type': 'application/json',
              Cookie: cookieA,
              ...VERSION,
            },
            body: '{}',
          }),
        );
        expect(response.status).toBe(404);
      }
    });
  });

  describe('SEG-11: errors give no clues', () => {
    it('answers an unexpected failure with a generic 500 that names no table, SQL or stack', async () => {
      await env.DB.prepare('DELETE FROM sync_counter WHERE household_id = ?').bind('h1').run();

      const response = await getWithCookie(`${SYNC_PATH}?since=0`, cookieA, VERSION);

      const text = await response.text();
      expect(response.status).toBe(500);
      expect(text).not.toMatch(/sync_counter|SELECT|at \S+\.ts|household/i);
      expect(JSON.parse(text)).toEqual({
        error: { code: 'INTERNAL_ERROR', message: 'Algo deu errado. Tente novamente.' },
      });
    });

    it('never repeats what was sent when it rejects a mutation', async () => {
      const { body } = await send(cookieA, [
        itemUpsert(1, 20, 1, { name: 'Segredo do cartão 1234', quantity: -5 }),
        itemUpsert(2, 21, 1, { name: 'Explode' }),
      ]);

      expect(body.results.map((result) => result.status)).toEqual(['rejected', 'rejected']);
      expect(JSON.stringify(body)).not.toMatch(/Segredo|1234|Explode|boom|SQLITE|trigger/i);
      expect(body.results.map((result) => result.error?.code)).toEqual([
        'VALIDATION_ERROR',
        'WRITE_FAILED',
      ]);
    });
  });

  describe('SEG-08: a failed attempt never costs data', () => {
    it('resending a batch whose answer was lost changes nothing and answers `ignored`', async () => {
      const mutations = [listUpsert(1, 10), itemUpsert(2, 20, 10)];
      await send(cookieA, mutations);
      const afterFirst = await snapshot();

      const second = await send(cookieA, mutations);

      expect(second.body.results.map((result) => result.status)).toEqual(['ignored', 'ignored']);
      const lists = await env.DB.prepare('SELECT id, name FROM shopping_lists ORDER BY id').all();
      expect(lists.results).toHaveLength(2);
      expect((afterFirst as unknown[][])[0]).toHaveLength(2);
    });

    it('a database failure in one mutation never loses the others of the same batch', async () => {
      const { body } = await send(cookieA, [
        itemUpsert(1, 20, 1),
        itemUpsert(2, 21, 1, { name: 'Explode' }),
        itemUpsert(3, 22, 1),
      ]);

      expect(body.results.map((result) => result.status)).toEqual([
        'applied',
        'rejected',
        'applied',
      ]);
      expect(await rowOf('shopping_items', id(20))).not.toBeNull();
      expect(await rowOf('shopping_items', id(22))).not.toBeNull();
    });

    it('a stale app (426) and a restored database (409) refuse without touching the queue the client keeps', async () => {
      const before = await snapshot();

      const stale = await postJson(
        SYNC_PATH,
        { mutations: [listUpsert(1, 10)] },
        {
          cookie: cookieA,
          headers: { [CLIENT_SCHEMA_HEADER]: '0' },
        },
      );
      const restored = await getWithCookie(`${SYNC_PATH}?since=999`, cookieA, VERSION);

      expect([stale.status, restored.status]).toEqual([426, 409]);
      expect(await snapshot()).toEqual(before);
    });
  });
});

const EARLIER_DELETE = '2026-01-01T09:00:00.000Z';
