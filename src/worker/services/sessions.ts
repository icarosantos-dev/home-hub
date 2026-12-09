/** How long a session lives, and how little must remain before it is renewed (AUTH-02). */
export const SESSION_LIFETIME_DAYS = 30;
const RENEW_BELOW_DAYS = 15;
const MAX_USER_AGENT_LENGTH = 200;
const TOKEN_BYTES = 32;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface SessionInfo {
  sessionId: string;
  userId: string;
  householdId: string;
  mustChangePassword: boolean;
  /** True when this lookup extended the session, so the cookie must be extended too (AUTH-02). */
  renewed: boolean;
}

interface SessionRow {
  id: string;
  expires_at: string;
  user_id: string;
  household_id: string;
  must_change_password: number;
}

/** Encodes bytes as base64url, the format of the cookie token. */
function toBase64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

/** Adds whole days to a date, returning an ISO string. */
function isoAfterDays(from: Date, days: number): string {
  return new Date(from.getTime() + days * DAY_MS).toISOString();
}

/** Creates the random token that goes in the cookie: 32 bytes, base64url. */
export function generateSessionToken(): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(TOKEN_BYTES)));
}

/** Hashes a token with SHA-256; this hash is the session id in the database (the token is never stored). */
export async function hashSessionToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return toBase64Url(new Uint8Array(digest));
}

/** Starts a session for a member and removes that member's expired sessions (no Cron needed). */
export async function createSession(
  db: D1Database,
  userId: string,
  userAgent: string,
  now: Date,
): Promise<{ token: string; expiresAt: string }> {
  const token = generateSessionToken();
  const expiresAt = isoAfterDays(now, SESSION_LIFETIME_DAYS);
  await db.batch([
    db
      .prepare('DELETE FROM sessions WHERE user_id = ? AND expires_at <= ?')
      .bind(userId, now.toISOString()),
    db
      .prepare(
        'INSERT INTO sessions (id, user_id, expires_at, created_at, user_agent) VALUES (?, ?, ?, ?, ?)',
      )
      .bind(
        await hashSessionToken(token),
        userId,
        expiresAt,
        now.toISOString(),
        userAgent.slice(0, MAX_USER_AGENT_LENGTH),
      ),
  ]);
  return { token, expiresAt };
}

/**
 * Finds the live session of a token, refusing expired sessions and disabled accounts.
 * Renews the session (and writes last_seen_at) only when less than 15 days remain, to spare D1 writes (SEG-07).
 */
export async function findSession(
  db: D1Database,
  token: string,
  now: Date,
): Promise<SessionInfo | null> {
  const row = await db
    .prepare(
      `SELECT sessions.id, sessions.expires_at, users.id AS user_id, users.household_id, users.must_change_password
       FROM sessions JOIN users ON users.id = sessions.user_id
       WHERE sessions.id = ? AND sessions.expires_at > ? AND users.disabled_at IS NULL`,
    )
    .bind(await hashSessionToken(token), now.toISOString())
    .first<SessionRow>();
  if (row === null) return null;
  const remainingMs = new Date(row.expires_at).getTime() - now.getTime();
  const renewed = remainingMs < RENEW_BELOW_DAYS * DAY_MS;
  if (renewed) {
    await db
      .prepare('UPDATE sessions SET expires_at = ?, last_seen_at = ? WHERE id = ?')
      .bind(isoAfterDays(now, SESSION_LIFETIME_DAYS), now.toISOString(), row.id)
      .run();
  }
  return {
    sessionId: row.id,
    userId: row.user_id,
    householdId: row.household_id,
    mustChangePassword: row.must_change_password === 1,
    renewed,
  };
}

/** Ends one session (logout), given the cookie token. */
export async function deleteSession(db: D1Database, token: string): Promise<void> {
  await db
    .prepare('DELETE FROM sessions WHERE id = ?')
    .bind(await hashSessionToken(token))
    .run();
}

/** Ends every session of a member (disabling the account, changing the password). */
export async function deleteSessionsOfUser(db: D1Database, userId: string): Promise<void> {
  await db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId).run();
}
