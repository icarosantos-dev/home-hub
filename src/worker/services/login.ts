import { deleteExpiredWindows, hashAttemptKey, isLockedOut, recordFailure } from './attempts';
import { PASSWORD_ITERATIONS, verifyPassword, type StoredPassword } from './password';
import { createSession } from './sessions';

/** Failed logins allowed per account inside one window (SEG-05, docs/07). */
export const LOGIN_FAILURE_LIMIT = 20;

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
  const key = await hashAttemptKey(email);
  const locked = await isLockedOut(db, key, request.now, LOGIN_FAILURE_LIMIT);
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
