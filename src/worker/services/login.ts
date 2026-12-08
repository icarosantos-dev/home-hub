import { PASSWORD_ITERATIONS, verifyPassword, type StoredPassword } from './password';
import { createSession } from './sessions';

/** Failed logins allowed per account inside one window (SEG-05, docs/07). */
export const LOGIN_FAILURE_LIMIT = 20;
const FAILURE_WINDOW_MS = 60 * 60 * 1000;

/**
 * Fixed fictional hash checked when the e-mail does not exist, so the answer takes as long as a real
 * check and the time reveals nothing about who has an account (AUTH-01). It matches no real password.
 */
const DUMMY_PASSWORD: StoredPassword = {
  hash: 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=',
  salt: 'AAECAwQFBgcICQoLDA0ODw==',
  iterations: PASSWORD_ITERATIONS,
};

export interface LoginRequest {
  email: string;
  password: string;
  userAgent: string;
  now: Date;
  /** Runs work after the answer is sent (in the Worker: `waitUntil`), so it never shows in the response time. */
  defer: (task: Promise<void>) => void;
}

export type LoginResult =
  { ok: true; token: string; expiresAt: string; mustChangePassword: boolean } | { ok: false };

interface MemberRow {
  id: string;
  password_hash: string;
  password_salt: string;
  password_iterations: number;
  must_change_password: number;
  disabled_at: string | null;
}

/** Hashes the normalized e-mail into the key of login_attempts, so the address itself is never stored. */
async function hashLoginKey(email: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(email));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Tells whether the account already used up its failures inside the current window. */
async function isLockedOut(db: D1Database, key: string, now: Date): Promise<boolean> {
  const row = await db
    .prepare('SELECT count FROM login_attempts WHERE key = ? AND window_start > ?')
    .bind(key, new Date(now.getTime() - FAILURE_WINDOW_MS).toISOString())
    .first<{ count: number }>();
  return row !== null && row.count >= LOGIN_FAILURE_LIMIT;
}

/** Counts one more failure, starting a fresh window when the previous one is over. */
async function recordFailure(db: D1Database, key: string, now: Date): Promise<void> {
  const windowStart = now.toISOString();
  const expiredBefore = new Date(now.getTime() - FAILURE_WINDOW_MS).toISOString();
  await db
    .prepare(
      `INSERT INTO login_attempts (key, count, window_start) VALUES (?, 1, ?)
       ON CONFLICT(key) DO UPDATE SET
         count = CASE WHEN window_start > ? THEN count + 1 ELSE 1 END,
         window_start = CASE WHEN window_start > ? THEN window_start ELSE excluded.window_start END`,
    )
    .bind(key, windowStart, expiredBefore, expiredBefore)
    .run();
}

/** Removes the attempt windows that already ended. */
async function deleteExpiredWindows(db: D1Database, now: Date): Promise<void> {
  await db
    .prepare('DELETE FROM login_attempts WHERE window_start <= ?')
    .bind(new Date(now.getTime() - FAILURE_WINDOW_MS).toISOString())
    .run();
}

/**
 * Checks the credentials and opens a session. Every failure (unknown e-mail, wrong password, disabled
 * account, locked account) returns the same result after the same database reads and PBKDF2 work; the
 * failure write is deferred, so the response time cannot tell which e-mails have an account (AUTH-01, SEG-05).
 */
export async function login(db: D1Database, request: LoginRequest): Promise<LoginResult> {
  const email = request.email.trim().toLowerCase();
  const member = await db
    .prepare(
      `SELECT id, password_hash, password_salt, password_iterations, must_change_password, disabled_at
       FROM users WHERE email = ?`,
    )
    .bind(email)
    .first<MemberRow>();
  const key = await hashLoginKey(email);
  const locked = await isLockedOut(db, key, request.now);
  if (member === null) {
    await verifyPassword(request.password, DUMMY_PASSWORD);
    return { ok: false };
  }
  const matches = await verifyPassword(request.password, {
    hash: member.password_hash,
    salt: member.password_salt,
    iterations: member.password_iterations,
  });
  if (locked || !matches || member.disabled_at !== null) {
    if (!locked) request.defer(recordFailure(db, key, request.now));
    return { ok: false };
  }
  await deleteExpiredWindows(db, request.now);
  const session = await createSession(db, member.id, request.userAgent, request.now);
  return {
    ok: true,
    token: session.token,
    expiresAt: session.expiresAt,
    mustChangePassword: member.must_change_password === 1,
  };
}
