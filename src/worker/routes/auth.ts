import { Hono } from 'hono';
import { deleteCookie, getCookie } from 'hono/cookie';
import { loginSchema } from '../../shared/schemas/auth';
import { ApiError } from '../errors';
import { SESSION_COOKIE, setSessionCookie } from '../middleware/session';
import { login } from '../services/login';
import { deleteSession } from '../services/sessions';
import { readJsonBody } from './read-json-body';

export const authRouter = new Hono<{ Bindings: { DB: D1Database } }>();

/** POST /api/auth/login: same answer for every kind of failure (AUTH-01, SEG-05). */
authRouter.post('/api/auth/login', async (context) => {
  const body = await readJsonBody(context, loginSchema);
  const result = await login(context.env.DB, {
    email: body.email,
    password: body.password,
    userAgent: context.req.header('User-Agent') ?? '',
    now: new Date(),
    defer: (task) => context.executionCtx.waitUntil(task),
  });
  if (!result.ok) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'E-mail ou senha incorretos.');
  }
  setSessionCookie(context, result.token);
  return context.json({ mustChangePassword: result.mustChangePassword });
});

/** POST /api/auth/logout: ends the session on the server and clears the cookie (AUTH-03). */
authRouter.post('/api/auth/logout', async (context) => {
  const token = getCookie(context, SESSION_COOKIE);
  if (token !== undefined && token !== '') await deleteSession(context.env.DB, token);
  deleteCookie(context, SESSION_COOKIE, { path: '/', secure: true });
  return context.body(null, 204);
});
