import { env } from 'cloudflare:workers';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { applyAllMigrations } from '../db/test-helpers';
import {
  getWithCookie,
  patchJson,
  resetDatabase,
  seedMember,
  sessionCookieFor,
} from './test-helpers';

const ME_PATH = '/api/me';

/** Everything a hostile client could try to put in the body, each expected to be a plain 400. */
const BAD_BODIES: [string, unknown][] = [
  ['an empty object', {}],
  ['an unknown field', { displayName: 'Nome', role: 'admin' }],
  ['another member id', { id: 'u2', displayName: 'Nome' }],
  ['a household id', { householdId: 'h2', displayName: 'Nome' }],
  ['the password fields', { displayName: 'Nome', password_hash: 'x' }],
  ['a name that is only spaces', { displayName: '   ' }],
  ['a name over 60 characters', { displayName: 'a'.repeat(61) }],
  ['a name with a control character', { displayName: 'Nome\u0000Novo' }],
  ['a name that is not text', { displayName: 42 }],
  ['a color outside the 8 fixed ones', { color: '#ff0000' }],
  ['a color that is a CSS payload', { color: 'red; background:url(//x)' }],
  ['a theme that does not exist', { theme: { themeId: 'tema-z' } }],
  ['a theme with extra data', { theme: { themeId: 'tema-a', css: 'body{}' } }],
  ['a theme that is a string', { theme: 'tema-a' }],
];

describe('PATCH /api/me security', () => {
  beforeAll(applyAllMigrations);
  beforeEach(async () => {
    await resetDatabase();
    await seedMember();
    await seedMember({ id: 'u2', email: 'membro-b@example.com', color: '#00796b' });
    await seedMember({
      id: 'u3',
      householdId: 'h2',
      email: 'membro-c@example.com',
      color: '#455a64',
    });
  });

  it('SEG-06: without a session it is refused before anything is read', async () => {
    const response = await patchJson(ME_PATH, { displayName: 'Nome Novo' });

    expect(response.status).toBe(401);
  });

  it.each(BAD_BODIES)('SEG-02: %s is refused with 400 and nothing changes', async (_name, body) => {
    const cookie = await sessionCookieFor('u1');
    const before = await env.DB.prepare(
      'SELECT id, display_name, color, theme FROM users ORDER BY id',
    ).all();

    const response = await patchJson(ME_PATH, body, { cookie });

    expect(response.status).toBe(400);
    expect(JSON.stringify(await response.json())).not.toContain('Nome');
    expect(
      (await env.DB.prepare('SELECT id, display_name, color, theme FROM users ORDER BY id').all())
        .results,
    ).toEqual(before.results);
  });

  it('SEG-06: it only ever changes the member of the session, never another one', async () => {
    const cookie = await sessionCookieFor('u1');

    await patchJson(ME_PATH, { displayName: 'Nome Novo', color: '#1565c0' }, { cookie });

    const rows = await env.DB.prepare('SELECT id, display_name, color FROM users ORDER BY id').all<{
      id: string;
      display_name: string;
      color: string;
    }>();
    expect(rows.results.map((row) => [row.id, row.display_name])).toEqual([
      ['u1', 'Nome Novo'],
      ['u2', 'Membro u2'],
      ['u3', 'Membro u3'],
    ]);
    expect(rows.results.map((row) => row.color)).toEqual(['#1565c0', '#00796b', '#455a64']);
  });

  it('SEG-06: a color used in another household does not count as taken', async () => {
    const cookie = await sessionCookieFor('u1');

    const response = await patchJson(ME_PATH, { color: '#455a64' }, { cookie });

    expect(response.status).toBe(200);
  });

  it('SEG-04: from another site, or without JSON, it is refused and nothing changes', async () => {
    const cookie = await sessionCookieFor('u1');

    const foreign = await patchJson(
      ME_PATH,
      { displayName: 'Nome Novo' },
      { cookie, origin: 'https://outro-site.example.org' },
    );
    const noOrigin = await patchJson(
      ME_PATH,
      { displayName: 'Nome Novo' },
      { cookie, origin: null },
    );
    const notJson = await patchJson(
      ME_PATH,
      { displayName: 'Nome Novo' },
      { cookie, contentType: 'text/plain' },
    );

    expect([foreign.status, noOrigin.status, notJson.status]).toEqual([403, 403, 415]);
    const row = await env.DB.prepare("SELECT display_name FROM users WHERE id = 'u1'").first<{
      display_name: string;
    }>();
    expect(row?.display_name).toBe('Membro u1');
  });

  it('SEG-02: a body over 64 KB is refused with 413', async () => {
    const cookie = await sessionCookieFor('u1');

    const response = await patchJson(
      ME_PATH,
      {},
      { cookie, rawBody: `{"displayName":"${'a'.repeat(70_000)}"}` },
    );

    expect(response.status).toBe(413);
  });

  it('SEG-01, SEG-03: SQL and HTML in the name are stored and returned as plain text, with no side effect', async () => {
    const cookie = await sessionCookieFor('u1');
    const payload = "Robert'); DROP TABLE users;-- <img src=x onerror=alert(1)>";

    const response = await patchJson(ME_PATH, { displayName: payload }, { cookie });
    const read = await getWithCookie(ME_PATH, cookie);

    expect(response.status).toBe(200);
    expect(read.headers.get('content-type')).toContain('application/json');
    expect(((await read.json()) as { user: { displayName: string } }).user.displayName).toBe(
      payload,
    );
    const users = await env.DB.prepare('SELECT COUNT(*) AS total FROM users').first<{
      total: number;
    }>();
    expect(users?.total).toBe(3);
  });
});
