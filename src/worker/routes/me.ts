import { Hono } from 'hono';
import { changePasswordSchema } from '../../shared/schemas/auth';
import { updateProfileSchema } from '../../shared/schemas/profile';
import type { MemberView, MeResponse } from '../../shared/types/me';
import { ApiError } from '../errors';
import { requireSession, type SessionEnv } from '../middleware/session';
import type { SessionInfo } from '../services/sessions';
import { clearFailures, hashAttemptKey, isLockedOut, recordFailure } from '../services/attempts';
import { hashPassword, verifyPassword } from '../services/password';
import { readJsonBody } from './read-json-body';

export const meRouter = new Hono<SessionEnv>();
meRouter.use('/api/me', requireSession);
meRouter.use('/api/me/*', requireSession);

/** Wrong current passwords allowed per member and hour before the change is blocked (SEG-05). */
const PASSWORD_CHANGE_FAILURE_LIMIT = 10;
/** Prefix that keeps these failures apart from the sign-in failures of the same account. */
const PASSWORD_CHANGE_KEY_PREFIX = 'password-change:';

interface MemberRow {
  id: string;
  email: string;
  display_name: string;
  color: string;
  theme: string;
  must_change_password: number;
}

/** Reads the stored theme JSON, passing on only a text theme id; anything damaged or unexpected is "no preference". */
function parseTheme(raw: string): MemberView['theme'] {
  try {
    const stored: unknown = JSON.parse(raw);
    const themeId = (stored as { themeId?: unknown } | null)?.themeId;
    return typeof themeId === 'string' ? { themeId } : {};
  } catch {
    return {};
  }
}

/** Public view of a member: never the password fields. */
function toMemberView(row: MemberRow) {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    color: row.color,
    theme: parseTheme(row.theme),
    mustChangePassword: row.must_change_password === 1,
  };
}

/** The member, the household and its members; the household comes from the session, never from the client (SEG-06). */
async function loadMe(db: D1Database, session: SessionInfo): Promise<MeResponse> {
  const [members, household] = await db.batch([
    db
      .prepare(
        `SELECT id, email, display_name, color, theme, must_change_password
         FROM users WHERE household_id = ? ORDER BY created_at, id`,
      )
      .bind(session.householdId),
    db
      .prepare('SELECT id, name, currency, timezone FROM households WHERE id = ?')
      .bind(session.householdId),
  ]);
  const views = (members?.results as MemberRow[]).map(toMemberView);
  const user = views.find((member) => member.id === session.userId);
  const householdRow = household?.results[0] as MeResponse['household'] | undefined;
  if (user === undefined || householdRow === undefined) {
    throw new Error('The session member or household no longer exists');
  }
  return { user, household: householdRow, members: views };
}

/** GET /api/me: who is signed in, with the household and its members. */
meRouter.get('/api/me', async (context) =>
  context.json(await loadMe(context.env.DB, context.get('session'))),
);

/**
 * PATCH /api/me: changes the session member's own name, color and theme (AUTH-04, TEMA-01). The target is always the
 * session member; the color check and the write are one statement, so two members cannot take the same color at once.
 */
meRouter.patch('/api/me', async (context) => {
  const session = context.get('session');
  const body = await readJsonBody(context, updateProfileSchema);
  const color = body.color ?? null;
  const result = await context.env.DB.prepare(
    `UPDATE users SET display_name = COALESCE(?, display_name), color = COALESCE(?, color),
         theme = COALESCE(?, theme), updated_at = ?
       WHERE id = ? AND household_id = ?
         AND (? IS NULL OR NOT EXISTS (
           SELECT 1 FROM users WHERE household_id = ? AND color = ? AND id != ?))`,
  )
    .bind(
      body.displayName ?? null,
      color,
      body.theme === undefined ? null : JSON.stringify(body.theme),
      new Date().toISOString(),
      session.userId,
      session.householdId,
      color,
      session.householdId,
      color,
      session.userId,
    )
    .run();
  if (result.meta.changes === 0) {
    throw new ApiError(409, 'COLOR_TAKEN', 'Outro membro já usa essa cor.');
  }
  return context.json(await loadMe(context.env.DB, session));
});

/** POST /api/me/password: checks the current password, saves the new one, ends the other sessions (AUTH-05). */
meRouter.post('/api/me/password', async (context) => {
  const { userId, sessionId } = context.get('session');
  const body = await readJsonBody(context, changePasswordSchema);
  const db = context.env.DB;
  const attemptKey = await hashAttemptKey(`${PASSWORD_CHANGE_KEY_PREFIX}${userId}`);
  if (await isLockedOut(db, attemptKey, new Date(), PASSWORD_CHANGE_FAILURE_LIMIT)) {
    throw new ApiError(429, 'TOO_MANY_ATTEMPTS', 'Muitas tentativas. Tente de novo mais tarde.');
  }
  const row = await db
    .prepare('SELECT password_hash, password_salt, password_iterations FROM users WHERE id = ?')
    .bind(userId)
    .first<{ password_hash: string; password_salt: string; password_iterations: number }>();
  const matches =
    row !== null &&
    (await verifyPassword(body.current, {
      hash: row.password_hash,
      salt: row.password_salt,
      iterations: row.password_iterations,
    }));
  if (!matches) {
    await recordFailure(db, attemptKey, new Date());
    throw new ApiError(403, 'WRONG_PASSWORD', 'A senha atual está incorreta.');
  }
  const next = await hashPassword(body.next);
  await db.batch([
    db
      .prepare(
        `UPDATE users SET password_hash = ?, password_salt = ?, password_iterations = ?,
           must_change_password = 0, updated_at = ? WHERE id = ?`,
      )
      .bind(next.hash, next.salt, next.iterations, new Date().toISOString(), userId),
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND id != ?').bind(userId, sessionId),
  ]);
  await clearFailures(db, attemptKey);
  return context.body(null, 204);
});
