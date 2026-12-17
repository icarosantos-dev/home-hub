import { env } from 'cloudflare:test';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { applyAllMigrations } from '../db/test-helpers';
import { LOGIN_FAILURE_LIMIT, login } from './login';
import { hashPassword } from './password';

const NOW = new Date('2026-03-01T12:00:00Z');
const HOUR_MS = 60 * 60 * 1000;
const EMAIL = 'membro-a@example.com';
const GOOD_PHRASE = 'frase-senha-de-exemplo';
const WRONG_PHRASE = 'outra-frase-senha-errada';
/** Timing samples per kind of attempt in the SEG-05 time check. */
const SAMPLES = 9;

/** Inserts a household and one member whose password is GOOD_PHRASE. */
async function seedMember(disabledAt: string | null = null): Promise<void> {
  const stored = await hashPassword(GOOD_PHRASE);
  await env.DB.prepare(
    "INSERT INTO households (id, name, currency, timezone, created_at) VALUES ('h1', 'Casa', 'BRL', 'America/Sao_Paulo', '2026-01-01T00:00:00Z')",
  ).run();
  await env.DB.prepare(
    `INSERT INTO users (id, household_id, email, display_name, password_hash, password_salt,
       password_iterations, color, theme, must_change_password, disabled_at, created_at, updated_at)
     VALUES ('u1', 'h1', ?, 'Membro A', ?, ?, ?, '#c2185b', '{}', 1, ?, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')`,
  )
    .bind(EMAIL, stored.hash, stored.salt, stored.iterations, disabledAt)
    .run();
}

/** Runs a login attempt with fixed client details and waits for the work deferred past the response. */
async function attempt(email: string, password: string, now: Date = NOW) {
  const deferred: Promise<void>[] = [];
  const result = await login(env.DB, {
    email,
    password,
    userAgent: 'agente',
    now,
    defer: (task) => deferred.push(task),
  });
  await Promise.all(deferred);
  return result;
}

/** Tells whether a statement changes data. */
function isWrite(sql: string): boolean {
  return /^(INSERT|UPDATE|DELETE)\b/.test(sql.trim());
}

/** Wraps the database so writes wait until `release()` is called, to prove the answer does not depend on them. */
function holdWrites(db: D1Database): { db: D1Database; release: () => void } {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const wrapped = {
    prepare(sql: string) {
      const statement = db.prepare(sql);
      if (!isWrite(sql)) return statement;
      return {
        bind: (...values: unknown[]) => ({
          run: async () => {
            await gate;
            return statement.bind(...values).run();
          },
        }),
      };
    },
  };
  return { db: wrapped as unknown as D1Database, release };
}

/** Wraps the database so every statement run before the response is recorded. */
function recordStatements(db: D1Database): { db: D1Database; statements: string[] } {
  const statements: string[] = [];
  const wrapped = new Proxy(db, {
    get(target, property, receiver) {
      if (property === 'prepare') {
        return (sql: string) => {
          statements.push(sql);
          return target.prepare(sql);
        };
      }
      return Reflect.get(target, property, receiver) as unknown;
    },
  });
  return { db: wrapped, statements };
}

/** Puts the seeded member back in its initial state between failure scenarios. */
async function resetMember(): Promise<void> {
  for (const table of ['sessions', 'login_attempts', 'users', 'households']) {
    await env.DB.prepare(`DELETE FROM ${table}`).run();
  }
  await seedMember();
}

/** Counts the rows of login_attempts. */
async function countAttemptRows(): Promise<number> {
  const row = await env.DB.prepare('SELECT COUNT(*) AS total FROM login_attempts').first<{
    total: number;
  }>();
  return row?.total ?? 0;
}

/** Several password hashes in a row take more than the default 5 s on a busy machine. */
const MANY_HASHES_TIMEOUT_MS = 30_000;

describe('login service', () => {
  beforeAll(applyAllMigrations);
  beforeEach(async () => {
    for (const table of ['sessions', 'login_attempts', 'users', 'households']) {
      await env.DB.prepare(`DELETE FROM ${table}`).run();
    }
    await seedMember();
  });

  it('AUTH-01: the right e-mail and password open a session and say if the password must change', async () => {
    const result = await attempt(EMAIL, GOOD_PHRASE);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(result.mustChangePassword).toBe(true);
    }
  });

  it('AUTH-01: the e-mail is matched ignoring case and surrounding spaces', async () => {
    expect((await attempt('  Membro-A@Example.com ', GOOD_PHRASE)).ok).toBe(true);
  });

  it('AUTH-01: wrong password, unknown e-mail and disabled account all fail the same way', async () => {
    await env.DB.prepare(
      "INSERT INTO users SELECT 'u2', household_id, 'membro-b@example.com', display_name, password_hash, password_salt, password_iterations, color, theme, must_change_password, '2026-03-01T00:00:00Z', created_at, updated_at FROM users WHERE id = 'u1'",
    ).run();

    const wrong = await attempt(EMAIL, WRONG_PHRASE);
    const unknown = await attempt('ninguem@example.com', GOOD_PHRASE);
    const disabled = await attempt('membro-b@example.com', GOOD_PHRASE);

    expect(wrong).toEqual({ ok: false });
    expect(unknown).toEqual({ ok: false });
    expect(disabled).toEqual({ ok: false });
  });

  it('SEG-05: an unknown e-mail takes about as long as a wrong password (no account enumeration by time)', async () => {
    const timeOf = async (email: string): Promise<number> => {
      const start = performance.now();
      await attempt(email, WRONG_PHRASE);
      return performance.now() - start;
    };
    /** The middle value: one slow sample (a busy CI runner) cannot move it, a real missing hash would. */
    const median = (values: number[]): number =>
      values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)] as number;
    await timeOf(EMAIL);

    const knownTimes: number[] = [];
    const unknownTimes: number[] = [];
    for (let round = 0; round < SAMPLES; round += 1) {
      knownTimes.push(await timeOf(EMAIL));
      unknownTimes.push(await timeOf(`ninguem-${round}@example.com`));
    }
    const known = median(knownTimes);
    const unknown = median(unknownTimes);

    expect(unknown).toBeGreaterThan(known * 0.5);
  });

  it('SEG-05: an unknown e-mail and a wrong password run the same database reads', async () => {
    const reads = async (email: string): Promise<string[]> => {
      const { db, statements } = recordStatements(env.DB);
      await login(db, {
        email,
        password: WRONG_PHRASE,
        userAgent: '',
        now: NOW,
        defer: () => undefined,
      });
      return statements.filter((sql) => sql.trim().startsWith('SELECT'));
    };

    const known = await reads(EMAIL);
    const unknown = await reads('ninguem@example.com');

    expect(known).toHaveLength(2);
    expect(known).toEqual(unknown);
  });

  it('SEG-05: the answer never waits for the failure write, so its time cannot reveal the account', async () => {
    const gated = holdWrites(env.DB);
    const deferred: Promise<void>[] = [];

    const result = await login(gated.db, {
      email: EMAIL,
      password: WRONG_PHRASE,
      userAgent: '',
      now: NOW,
      defer: (task) => deferred.push(task),
    });

    expect(result).toEqual({ ok: false });
    expect(await countAttemptRows()).toBe(0);
    gated.release();
    await Promise.all(deferred);
    expect(await countAttemptRows()).toBe(1);
  });

  describe('regression guard: every kind of failure looks the same to the clock (AUTH-01, SEG-05)', () => {
    /** The four ways a login can fail, each set up against the seeded member. */
    const FAILURES: {
      name: string;
      email: string;
      password: string;
      setup?: () => Promise<void>;
    }[] = [
      { name: 'unknown e-mail', email: 'ninguem@example.com', password: WRONG_PHRASE },
      { name: 'wrong password', email: EMAIL, password: WRONG_PHRASE },
      {
        name: 'disabled account',
        email: EMAIL,
        password: GOOD_PHRASE,
        setup: async () => {
          await env.DB.prepare("UPDATE users SET disabled_at = '2026-01-02T00:00:00Z'").run();
        },
      },
      {
        name: 'locked account',
        email: EMAIL,
        password: GOOD_PHRASE,
        setup: async () => {
          for (let i = 0; i < LOGIN_FAILURE_LIMIT; i += 1) await attempt(EMAIL, WRONG_PHRASE);
        },
      },
    ];

    /** The statements a failing login runs before it answers. */
    async function statementsBeforeAnswer(failure: (typeof FAILURES)[number]): Promise<string[]> {
      await failure.setup?.();
      const { db, statements } = recordStatements(env.DB);
      const result = await login(db, {
        email: failure.email,
        password: failure.password,
        userAgent: '',
        now: NOW,
        defer: () => undefined,
      });
      expect(result).toEqual({ ok: false });
      return statements.filter((sql) => sql.trim().startsWith('SELECT'));
    }

    it(
      'SEG-05: all four failures run exactly the same reads before answering',
      async () => {
        const seen: string[][] = [];
        for (const failure of FAILURES) {
          await resetMember();
          seen.push(await statementsBeforeAnswer(failure));
        }

        expect(seen[0]).toHaveLength(2);
        for (const reads of seen) expect(reads).toEqual(seen[0]);
      },
      MANY_HASHES_TIMEOUT_MS,
    );

    it.each(FAILURES)(
      'SEG-05: $name never waits for a database write before answering',
      async (failure) => {
        await failure.setup?.();
        const gated = holdWrites(env.DB);
        const deferred: Promise<void>[] = [];

        const result = await login(gated.db, {
          email: failure.email,
          password: failure.password,
          userAgent: '',
          now: NOW,
          defer: (task) => deferred.push(task),
        });

        expect(result).toEqual({ ok: false });
        gated.release();
        await Promise.all(deferred);
      },
    );
  });

  it('SEG-05: failures are counted only for e-mails that exist, so random e-mails write nothing', async () => {
    await attempt('ninguem@example.com', WRONG_PHRASE);
    expect(await countAttemptRows()).toBe(0);

    await attempt(EMAIL, WRONG_PHRASE);
    expect(await countAttemptRows()).toBe(1);
  });

  it('SEG-05: the key is a hash, the e-mail is never stored in login_attempts', async () => {
    await attempt(EMAIL, WRONG_PHRASE);

    const row = await env.DB.prepare('SELECT key FROM login_attempts').first<{ key: string }>();
    expect(row?.key).not.toContain('membro-a');
  });

  it('SEG-05: after 20 failures in an hour even the right password is refused', async () => {
    for (let i = 0; i < LOGIN_FAILURE_LIMIT; i += 1) await attempt(EMAIL, WRONG_PHRASE);

    expect(LOGIN_FAILURE_LIMIT).toBe(20);
    expect(await attempt(EMAIL, GOOD_PHRASE)).toEqual({ ok: false });
  });

  it('SEG-05: the window expires after an hour and the account can log in again', async () => {
    for (let i = 0; i < LOGIN_FAILURE_LIMIT; i += 1) await attempt(EMAIL, WRONG_PHRASE);

    const later = new Date(NOW.getTime() + HOUR_MS + 1000);

    expect((await attempt(EMAIL, GOOD_PHRASE, later)).ok).toBe(true);
  });

  it('SEG-05: a successful login removes expired attempt windows', async () => {
    await env.DB.prepare(
      "INSERT INTO login_attempts (key, count, window_start) VALUES ('velha', 3, '2026-01-01T00:00:00Z')",
    ).run();

    await attempt(EMAIL, GOOD_PHRASE);

    expect(await countAttemptRows()).toBe(0);
  });
});
