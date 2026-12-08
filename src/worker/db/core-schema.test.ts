import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import { applyAllMigrations } from './test-helpers';

/** Lists the column names of a table of the test database. */
async function columnsOf(table: string): Promise<string[]> {
  const result = await env.DB.prepare(`SELECT name FROM pragma_table_info('${table}')`).all<{
    name: string;
  }>();
  return result.results.map((row) => row.name).sort();
}

/** Inserts a household and returns its id. */
async function insertHousehold(id: string): Promise<void> {
  await env.DB.prepare(
    "INSERT INTO households (id, name, currency, timezone, created_at) VALUES (?, 'Casa', 'BRL', 'America/Sao_Paulo', '2026-01-01T00:00:00Z')",
  )
    .bind(id)
    .run();
}

/** Inserts a user with fixed fictional values. */
async function insertUser(id: string, householdId: string, email: string): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO users (id, household_id, email, display_name, password_hash, password_salt,
       password_iterations, color, theme, must_change_password, created_at, updated_at)
     VALUES (?, ?, ?, 'Membro A', 'hash', 'salt', 100000, '#c2185b', '{"themeId":"tema-a"}', 1,
       '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')`,
  )
    .bind(id, householdId, email)
    .run();
}

describe('core schema (phase 1b)', () => {
  beforeAll(applyAllMigrations);

  it('AUTH-05: users has the identity, password and lifecycle columns of docs/04', async () => {
    expect(await columnsOf('users')).toEqual(
      [
        'id',
        'household_id',
        'email',
        'display_name',
        'password_hash',
        'password_salt',
        'password_iterations',
        'color',
        'theme',
        'must_change_password',
        'disabled_at',
        'created_at',
        'updated_at',
      ].sort(),
    );
  });

  it('AUTH-02: sessions stores only the token hash and the renewal timestamps', async () => {
    expect(await columnsOf('sessions')).toEqual(
      ['id', 'user_id', 'expires_at', 'created_at', 'last_seen_at', 'user_agent'].sort(),
    );
  });

  it('SEG-05: login_attempts counts failures per hashed account key and window', async () => {
    expect(await columnsOf('login_attempts')).toEqual(['key', 'count', 'window_start'].sort());
  });

  it('SYNC-01: sync_counter holds the value and the epoch per household', async () => {
    expect(await columnsOf('sync_counter')).toEqual(['household_id', 'value', 'epoch'].sort());
  });

  it('AUTH-01: two users cannot share an e-mail', async () => {
    await insertHousehold('lar-1');
    await insertUser('u1', 'lar-1', 'membro-a@example.com');

    await expect(insertUser('u2', 'lar-1', 'membro-a@example.com')).rejects.toThrow();
  });

  it('SEG-06: a user cannot point to a household that does not exist', async () => {
    await expect(insertUser('u3', 'lar-inexistente', 'membro-b@example.com')).rejects.toThrow();
  });

  it('AUTH-06: deleting a user removes their sessions', async () => {
    await env.DB.prepare(
      "INSERT INTO sessions (id, user_id, expires_at, created_at) VALUES ('s1', 'u1', '2026-02-01T00:00:00Z', '2026-01-01T00:00:00Z')",
    ).run();

    await env.DB.prepare("DELETE FROM users WHERE id = 'u1'").run();

    const remaining = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM sessions WHERE id = 's1'",
    ).first<{ total: number }>();
    expect(remaining?.total).toBe(0);
  });
});
