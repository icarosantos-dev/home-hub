import { getCookie } from 'hono/cookie';
import { createMiddleware } from 'hono/factory';
import { ApiError } from '../errors';
import { findSession, type SessionInfo } from '../services/sessions';

/** Name of the session cookie; `__Host-` pins it to this exact origin (docs/07). */
export const SESSION_COOKIE = '__Host-session';
/** Calls (method and path) a member can make while the password is still temporary: reading who they are, changing the password, leaving (docs/05). */
const ALLOWED_WHILE_TEMPORARY = new Set([
  'GET /api/me',
  'POST /api/me/password',
  'POST /api/auth/logout',
]);

export interface SessionEnv {
  Bindings: { DB: D1Database };
  Variables: { session: SessionInfo };
}

/**
 * Loads the session from the cookie and exposes the member and household; the household always
 * comes from here, never from the client (SEG-06). No cookie means 401 without reading the database (SEG-07).
 */
export const requireSession = createMiddleware<SessionEnv>(async (context, next) => {
  const token = getCookie(context, SESSION_COOKIE);
  if (token === undefined || token === '') {
    throw new ApiError(401, 'UNAUTHENTICATED', 'Entre para continuar.');
  }
  const session = await findSession(context.env.DB, token, new Date());
  if (session === null) {
    throw new ApiError(401, 'UNAUTHENTICATED', 'Entre para continuar.');
  }
  const call = `${context.req.method} ${new URL(context.req.url).pathname}`;
  if (session.mustChangePassword && !ALLOWED_WHILE_TEMPORARY.has(call)) {
    throw new ApiError(
      403,
      'PASSWORD_CHANGE_REQUIRED',
      'Troque a senha temporária para continuar.',
    );
  }
  context.set('session', session);
  await next();
});
