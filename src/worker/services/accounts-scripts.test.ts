import { env } from 'cloudflare:workers';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildCreateUserSql, buildDisableUserSql } from '../../../scripts/accounts';
import { applyAllMigrations } from '../db/test-helpers';
import { login } from './login';
import { createSession, findSession } from './sessions';

const EMAIL = 'membro-a@example.com';
const TEMP_PHRASE = 'senha-temporaria-exemplo';
const OTHER_TEMP_PHRASE = 'outra-senha-temporaria';
const NOW = new Date('2026-03-01T12:00:00Z');

/** Runs the generated SQL the way `wrangler d1 execute` would: statement by statement. */
async function run(sql: string): Promise<void> {
  for (const statement of sql.split('\n').filter((line) => line.trim() !== '')) {
    await env.DB.prepare(statement).run();
  }
}

/** Builds the SQL that creates the first member and their household. */
async function createFirstMember(password: string): Promise<string> {
  const plan = await buildCreateUserSql({
    email: EMAIL,
    displayName: "Membro A d'Exemplo",
    password,
    color: '#c2185b',
    household: { kind: 'new', timezone: 'America/Sao_Paulo', currency: 'BRL' },
  });
  await run(plan.sql);
  return plan.householdId;
}

describe('account scripts SQL', () => {
  beforeAll(applyAllMigrations);
  beforeEach(async () => {
    for (const table of ['sessions', 'login_attempts', 'users', 'sync_counter', 'households']) {
      await env.DB.prepare(`DELETE FROM ${table}`).run();
    }
  });

  it('AUTH-05: the created member can log in with the temporary password and must change it', async () => {
    await createFirstMember(TEMP_PHRASE);

    const result = await login(env.DB, {
      email: EMAIL,
      password: TEMP_PHRASE,
      userAgent: '',
      now: NOW,
      defer: () => undefined,
    });

    expect(result.ok).toBe(true);
    if (result.ok) expect(result.mustChangePassword).toBe(true);
  });

  it('SYNC-01: a new household starts with its sync counter at 0 and an epoch', async () => {
    const householdId = await createFirstMember(TEMP_PHRASE);

    const row = await env.DB.prepare('SELECT value, epoch FROM sync_counter WHERE household_id = ?')
      .bind(householdId)
      .first<{ value: number; epoch: string }>();

    expect(row?.value).toBe(0);
    expect(row?.epoch).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('AUTH-05: a second member joins the existing household and the quote in the name is stored intact', async () => {
    const householdId = await createFirstMember(TEMP_PHRASE);
    const plan = await buildCreateUserSql({
      email: 'membro-b@example.com',
      displayName: 'Membro B',
      password: OTHER_TEMP_PHRASE,
      color: '#00796b',
      household: { kind: 'existing', id: householdId },
    });

    await run(plan.sql);

    const names = await env.DB.prepare('SELECT display_name FROM users ORDER BY email').all<{
      display_name: string;
    }>();
    expect(names.results.map((row) => row.display_name)).toEqual([
      "Membro A d'Exemplo",
      'Membro B',
    ]);
  });

  it('AUTH-06: disabling ends every session at once and blocks the next login', async () => {
    await createFirstMember(TEMP_PHRASE);
    const user = await env.DB.prepare('SELECT id FROM users').first<{ id: string }>();
    const { token } = await createSession(env.DB, user?.id ?? '', 'agente', NOW);

    await run(buildDisableUserSql(EMAIL, NOW));

    expect(await findSession(env.DB, token, NOW)).toBeNull();
    const sessions = await env.DB.prepare('SELECT COUNT(*) AS total FROM sessions').first<{
      total: number;
    }>();
    expect(sessions?.total).toBe(0);
    expect(
      await login(env.DB, {
        email: EMAIL,
        password: TEMP_PHRASE,
        userAgent: '',
        now: NOW,
        defer: () => undefined,
      }),
    ).toEqual({ ok: false });
  });

  it('SEG-01: a hostile e-mail is refused before any SQL is built', async () => {
    await expect(
      buildCreateUserSql({
        email: "x'); DROP TABLE users; --@example.com",
        displayName: 'Membro A',
        password: TEMP_PHRASE,
        color: '#c2185b',
        household: { kind: 'existing', id: 'h1' },
      }),
    ).rejects.toThrow();
    expect(() => buildDisableUserSql("x' OR '1'='1", NOW)).toThrow();
  });
});
