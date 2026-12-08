import { Hono } from 'hono';
import { changePasswordSchema } from '../../shared/schemas/auth';
import { ApiError } from '../errors';
import { requireSession, type SessionEnv } from '../middleware/session';
import { hashPassword, verifyPassword } from '../services/password';
import { readJsonBody } from './read-json-body';

export const meRoutes = new Hono<SessionEnv>();
meRoutes.use('/api/me', requireSession);
meRoutes.use('/api/me/*', requireSession);

interface MemberRow {
  id: string;
  email: string;
  display_name: string;
  color: string;
  theme: string;
  must_change_password: number;
}

/** Parses the stored theme JSON, falling back to an empty preference when it is damaged. */
function parseTheme(raw: string): unknown {
  try {
    return JSON.parse(raw);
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

/** GET /api/me: the member, the household and its members; the household comes from the session (SEG-06). */
meRoutes.get('/api/me', async (context) => {
  const { userId, householdId } = context.get('session');
  const db = context.env.DB;
  const [members, household] = await db.batch([
    db
      .prepare(
        `SELECT id, email, display_name, color, theme, must_change_password
         FROM users WHERE household_id = ? ORDER BY created_at, id`,
      )
      .bind(householdId),
    db
      .prepare('SELECT id, name, currency, timezone FROM households WHERE id = ?')
      .bind(householdId),
  ]);
  const views = (members?.results as MemberRow[]).map(toMemberView);
  const user = views.find((member) => member.id === userId);
  return context.json({ user, household: household?.results[0], members: views });
});

/** POST /api/me/password: checks the current password, saves the new one, ends the other sessions (AUTH-05). */
meRoutes.post('/api/me/password', async (context) => {
  const { userId, sessionId } = context.get('session');
  const body = await readJsonBody(context, changePasswordSchema);
  const db = context.env.DB;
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
  return context.body(null, 204);
});
