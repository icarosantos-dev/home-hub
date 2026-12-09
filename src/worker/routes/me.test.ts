import { env } from 'cloudflare:workers';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { MeResponse } from '../../shared/types/me';
import { applyAllMigrations } from '../db/test-helpers';
import {
  getWithCookie,
  patchJson,
  resetDatabase,
  seedMember,
  sessionCookieFor,
} from './test-helpers';

const ME_PATH = '/api/me';

/** Reads a member row straight from the database. */
async function rowOf(id: string): Promise<{ display_name: string; color: string; theme: string }> {
  const row = await env.DB.prepare('SELECT display_name, color, theme FROM users WHERE id = ?')
    .bind(id)
    .first<{ display_name: string; color: string; theme: string }>();
  if (row === null) throw new Error(`no member ${id}`);
  return row;
}

describe('PATCH /api/me', () => {
  beforeAll(applyAllMigrations);
  beforeEach(async () => {
    await resetDatabase();
    await seedMember();
  });

  it('AUTH-04: changes the display name and answers with the updated member', async () => {
    const cookie = await sessionCookieFor('u1');

    const response = await patchJson(ME_PATH, { displayName: '  Nome Novo  ' }, { cookie });
    const body = (await response.json()) as MeResponse;

    expect(response.status).toBe(200);
    expect(body.user.displayName).toBe('Nome Novo');
    expect((await rowOf('u1')).display_name).toBe('Nome Novo');
  });

  it('AUTH-04, TEMA-03: changes the identification color to one of the 8 fixed colors', async () => {
    const cookie = await sessionCookieFor('u1');

    const response = await patchJson(ME_PATH, { color: '#00796b' }, { cookie });

    expect(response.status).toBe(200);
    expect(((await response.json()) as MeResponse).user.color).toBe('#00796b');
    expect((await rowOf('u1')).color).toBe('#00796b');
  });

  it('TEMA-01: saves the chosen theme in the account, so any device gets it', async () => {
    const cookie = await sessionCookieFor('u1');

    const response = await patchJson(ME_PATH, { theme: { themeId: 'tema-b' } }, { cookie });
    const later = await getWithCookie(ME_PATH, cookie);

    expect(response.status).toBe(200);
    expect(((await later.json()) as MeResponse).user.theme).toEqual({ themeId: 'tema-b' });
  });

  it('AUTH-04: a partial change leaves the other fields as they were', async () => {
    const cookie = await sessionCookieFor('u1');
    const before = await rowOf('u1');

    await patchJson(ME_PATH, { color: '#1565c0' }, { cookie });

    const after = await rowOf('u1');
    expect(after.display_name).toBe(before.display_name);
    expect(after.theme).toBe(before.theme);
  });

  it('AUTH-04, TEMA-03: a color another member of the household already has is refused with 409', async () => {
    await seedMember({ id: 'u2', email: 'membro-b@example.com', color: '#00796b' });
    const cookie = await sessionCookieFor('u1');

    const response = await patchJson(ME_PATH, { color: '#00796b' }, { cookie });

    expect(response.status).toBe(409);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe('COLOR_TAKEN');
    expect((await rowOf('u1')).color).toBe('#c2185b');
  });

  it('AUTH-04: keeping your own color is not a conflict', async () => {
    const cookie = await sessionCookieFor('u1');

    const response = await patchJson(ME_PATH, { color: '#c2185b' }, { cookie });

    expect(response.status).toBe(200);
  });

  it('AUTH-05: while the password is temporary, the profile cannot be changed yet', async () => {
    await resetDatabase();
    await seedMember({ mustChangePassword: true });
    const cookie = await sessionCookieFor('u1');

    const response = await patchJson(ME_PATH, { displayName: 'Nome Novo' }, { cookie });
    const read = await getWithCookie(ME_PATH, cookie);

    expect(response.status).toBe(403);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
      'PASSWORD_CHANGE_REQUIRED',
    );
    expect(read.status).toBe(200);
  });
});

describe('GET /api/me with a damaged stored theme', () => {
  beforeEach(async () => {
    await resetDatabase();
    await seedMember();
  });

  it.each([
    ['text that is not JSON', 'isto-nao-e-json'],
    ['JSON that is not an object', '"tema-a"'],
    ['a list', '[1,2]'],
    ['null', 'null'],
    ['a theme id that is not text', '{"themeId":5}'],
  ])('TEMA-01: %s is read as "no preference", never passed on', async (_name, stored) => {
    await env.DB.prepare("UPDATE users SET theme = ? WHERE id = 'u1'").bind(stored).run();
    const cookie = await sessionCookieFor('u1');

    const body = (await (await getWithCookie(ME_PATH, cookie)).json()) as MeResponse;

    expect(body.user.theme).toEqual({});
  });

  it('TEMA-01: only the theme id is passed on, not extra stored keys', async () => {
    await env.DB.prepare('UPDATE users SET theme = ? WHERE id = ?')
      .bind('{"themeId":"tema-b","css":"body{}"}', 'u1')
      .run();
    const cookie = await sessionCookieFor('u1');

    const body = (await (await getWithCookie(ME_PATH, cookie)).json()) as MeResponse;

    expect(body.user.theme).toEqual({ themeId: 'tema-b' });
  });
});
