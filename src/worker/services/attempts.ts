/** How long one window of failures lasts (SEG-05). */
const FAILURE_WINDOW_MS = 60 * 60 * 1000;

/** Hashes what identifies the attempts (the e-mail, or a member id with a purpose) into the key of login_attempts, so it is never stored in clear. */
export async function hashAttemptKey(identity: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(identity));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Tells whether the key already used up `limit` failures inside the current window. */
export async function isLockedOut(
  db: D1Database,
  key: string,
  now: Date,
  limit: number,
): Promise<boolean> {
  const row = await db
    .prepare('SELECT count FROM login_attempts WHERE key = ? AND window_start > ?')
    .bind(key, new Date(now.getTime() - FAILURE_WINDOW_MS).toISOString())
    .first<{ count: number }>();
  return row !== null && row.count >= limit;
}

/** Counts one more failure, starting a fresh window when the previous one is over. */
export async function recordFailure(db: D1Database, key: string, now: Date): Promise<void> {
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

/** Forgets the failures of a key (after a success). */
export async function clearFailures(db: D1Database, key: string): Promise<void> {
  await db.prepare('DELETE FROM login_attempts WHERE key = ?').bind(key).run();
}

/** Removes the attempt windows that already ended. */
export async function deleteExpiredWindows(db: D1Database, now: Date): Promise<void> {
  await db
    .prepare('DELETE FROM login_attempts WHERE window_start <= ?')
    .bind(new Date(now.getTime() - FAILURE_WINDOW_MS).toISOString())
    .run();
}
