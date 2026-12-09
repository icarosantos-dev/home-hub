import { env } from 'cloudflare:workers';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { applyAllMigrations } from '../db/test-helpers';
import { GOOD_PHRASE, postJson, resetDatabase, seedMember, sessionCookieFor } from './test-helpers';

const PASSWORD_PATH = '/api/me/password';
const NEW_PHRASE = 'nova-frase-senha-longa';
const WRONG_PHRASE = 'frase-errada-errada';
/** Failures allowed per member and hour before the password change is blocked (SEG-05). */
const FAILURE_LIMIT = 10;

/** Tries to change the password with a wrong current password, `times` times in a row. */
async function failTimes(cookie: string, times: number): Promise<void> {
  for (let attempt = 0; attempt < times; attempt += 1) {
    await postJson(PASSWORD_PATH, { current: WRONG_PHRASE, next: NEW_PHRASE }, { cookie });
  }
}

/** Reads the stored password hash of a member. */
async function hashOf(id: string): Promise<string | undefined> {
  const row = await env.DB.prepare('SELECT password_hash FROM users WHERE id = ?')
    .bind(id)
    .first<{ password_hash: string }>();
  return row?.password_hash;
}

/** Counts the rows of login_attempts. */
async function countAttemptRows(): Promise<number> {
  const row = await env.DB.prepare('SELECT COUNT(*) AS total FROM login_attempts').first<{
    total: number;
  }>();
  return row?.total ?? 0;
}

describe('POST /api/me/password attempt limit (SEG-05)', () => {
  beforeAll(applyAllMigrations);
  beforeEach(async () => {
    await resetDatabase();
    await seedMember();
    await seedMember({ id: 'u2', email: 'membro-b@example.com', color: '#00796b' });
  });

  it('SEG-05: after the failure limit even the right current password is refused with 429', async () => {
    const cookie = await sessionCookieFor('u1');
    const hashBefore = await hashOf('u1');
    await failTimes(cookie, FAILURE_LIMIT);

    const response = await postJson(
      PASSWORD_PATH,
      { current: GOOD_PHRASE, next: NEW_PHRASE },
      { cookie },
    );

    expect(response.status).toBe(429);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe('TOO_MANY_ATTEMPTS');
    expect(await hashOf('u1')).toBe(hashBefore);
  });

  it('SEG-05: below the limit the right current password still works', async () => {
    const cookie = await sessionCookieFor('u1');
    await failTimes(cookie, FAILURE_LIMIT - 1);

    const response = await postJson(
      PASSWORD_PATH,
      { current: GOOD_PHRASE, next: NEW_PHRASE },
      { cookie },
    );

    expect(response.status).toBe(204);
  });

  it('SEG-05: a successful change forgets the earlier failures', async () => {
    const cookie = await sessionCookieFor('u1');
    await failTimes(cookie, 3);

    await postJson(PASSWORD_PATH, { current: GOOD_PHRASE, next: NEW_PHRASE }, { cookie });

    expect(await countAttemptRows()).toBe(0);
  });

  it('SEG-05: the block is per member, so another member is not affected', async () => {
    await failTimes(await sessionCookieFor('u1'), FAILURE_LIMIT);
    const other = await sessionCookieFor('u2');

    const response = await postJson(
      PASSWORD_PATH,
      { current: GOOD_PHRASE, next: NEW_PHRASE },
      { cookie: other },
    );

    expect(response.status).toBe(204);
  });

  it('SEG-05: blocking the password change never blocks that member from signing in', async () => {
    await failTimes(await sessionCookieFor('u1'), FAILURE_LIMIT);

    const login = await postJson('/api/auth/login', {
      email: 'membro-a@example.com',
      password: GOOD_PHRASE,
    });

    expect(login.status).toBe(200);
  });

  it('SEG-05: the counter key is a hash, never the member id or e-mail', async () => {
    await failTimes(await sessionCookieFor('u1'), 1);

    const row = await env.DB.prepare('SELECT key FROM login_attempts').first<{ key: string }>();

    expect(row?.key).toMatch(/^[0-9a-f]{64}$/);
  });
});
