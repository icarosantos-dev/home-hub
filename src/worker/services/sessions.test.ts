import { env } from 'cloudflare:test';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { applyAllMigrations } from '../db/test-helpers';
import {
  SESSION_LIFETIME_DAYS,
  createSession,
  deleteSession,
  findSession,
  generateSessionToken,
  hashSessionToken,
} from './sessions';

const DAY_MS = 24 * 60 * 60 * 1000;
const START = new Date('2026-03-01T12:00:00Z');

/** Inserts the household and the member the sessions belong to. */
async function seedUser(disabledAt: string | null = null): Promise<void> {
  await env.DB.prepare(
    "INSERT INTO households (id, name, currency, timezone, created_at) VALUES ('h1', 'Casa', 'BRL', 'America/Sao_Paulo', '2026-01-01T00:00:00Z')",
  ).run();
  await env.DB.prepare(
    `INSERT INTO users (id, household_id, email, display_name, password_hash, password_salt,
       password_iterations, color, theme, must_change_password, disabled_at, created_at, updated_at)
     VALUES ('u1', 'h1', 'membro-a@example.com', 'Membro A', 'x', 'y', 1000, '#c2185b', '{}', 0, ?,
       '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')`,
  )
    .bind(disabledAt)
    .run();
}

/** Counts the stored sessions. */
async function countSessions(): Promise<number> {
  const row = await env.DB.prepare('SELECT COUNT(*) AS total FROM sessions').first<{
    total: number;
  }>();
  return row?.total ?? 0;
}

describe('sessions service', () => {
  beforeAll(applyAllMigrations);
  beforeEach(async () => {
    await env.DB.prepare('DELETE FROM sessions').run();
    await env.DB.prepare('DELETE FROM users').run();
    await env.DB.prepare('DELETE FROM households').run();
    await seedUser();
  });

  it('AUTH-02: tokens are 32 random bytes in base64url and never repeat', () => {
    const first = generateSessionToken();
    const second = generateSessionToken();

    expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(first).not.toBe(second);
  });

  it('AUTH-02: only the SHA-256 of the token is stored, never the token', async () => {
    const { token } = await createSession(env.DB, 'u1', 'agente', START);

    const row = await env.DB.prepare('SELECT id FROM sessions').first<{ id: string }>();
    expect(row?.id).toBe(await hashSessionToken(token));
    expect(row?.id).not.toBe(token);
  });

  it('AUTH-02: a new session lasts 30 days', async () => {
    const { expiresAt } = await createSession(env.DB, 'u1', 'agente', START);

    expect(SESSION_LIFETIME_DAYS).toBe(30);
    expect(expiresAt).toBe(new Date(START.getTime() + 30 * DAY_MS).toISOString());
  });

  it('AUTH-01: finds the member and household of a valid token', async () => {
    const { token } = await createSession(env.DB, 'u1', 'agente', START);

    const found = await findSession(env.DB, token, START);

    expect(found?.userId).toBe('u1');
    expect(found?.householdId).toBe('h1');
    expect(found?.mustChangePassword).toBe(false);
  });

  it('AUTH-02: an unknown or expired token finds nothing', async () => {
    const { token } = await createSession(env.DB, 'u1', 'agente', START);
    const afterExpiry = new Date(START.getTime() + 31 * DAY_MS);

    expect(await findSession(env.DB, 'token-desconhecido', START)).toBeNull();
    expect(await findSession(env.DB, token, afterExpiry)).toBeNull();
  });

  it('AUTH-06: a disabled account finds nothing, even with a live token', async () => {
    const { token } = await createSession(env.DB, 'u1', 'agente', START);
    await env.DB.prepare("UPDATE users SET disabled_at = '2026-03-02T00:00:00Z'").run();

    expect(await findSession(env.DB, token, START)).toBeNull();
  });

  it('AUTH-02: renews only when less than 15 days remain, and writes last_seen_at only then', async () => {
    const { token } = await createSession(env.DB, 'u1', 'agente', START);

    await findSession(env.DB, token, new Date(START.getTime() + 10 * DAY_MS));
    const untouched = await env.DB.prepare('SELECT last_seen_at FROM sessions').first<{
      last_seen_at: string | null;
    }>();
    expect(untouched?.last_seen_at).toBeNull();

    const later = new Date(START.getTime() + 20 * DAY_MS);
    await findSession(env.DB, token, later);
    const renewed = await env.DB.prepare('SELECT expires_at, last_seen_at FROM sessions').first<{
      expires_at: string;
      last_seen_at: string;
    }>();
    expect(renewed?.last_seen_at).toBe(later.toISOString());
    expect(renewed?.expires_at).toBe(new Date(later.getTime() + 30 * DAY_MS).toISOString());
  });

  it('AUTH-02: the session id stays the base64url SHA-256 of the token, so live sessions keep matching', async () => {
    expect(await hashSessionToken('abc')).toBe('ungWv48Bz-pBQUDeXa4iI7ADYaOWF3qctBD_YfIAFa0');
  });

  it('AUTH-03: logout deletes only that session', async () => {
    const first = await createSession(env.DB, 'u1', 'agente', START);
    await createSession(env.DB, 'u1', 'agente', START);

    await deleteSession(env.DB, first.token);

    expect(await countSessions()).toBe(1);
  });

  it('AUTH-02: creating a session cleans the expired sessions of that member', async () => {
    await createSession(env.DB, 'u1', 'agente', START);

    await createSession(env.DB, 'u1', 'agente', new Date(START.getTime() + 40 * DAY_MS));

    expect(await countSessions()).toBe(1);
  });

  it('SEG-11: the user agent is cut to a safe length', async () => {
    await createSession(env.DB, 'u1', 'a'.repeat(1000), START);

    const row = await env.DB.prepare('SELECT user_agent FROM sessions').first<{
      user_agent: string;
    }>();
    expect(row?.user_agent.length).toBe(200);
  });
});
