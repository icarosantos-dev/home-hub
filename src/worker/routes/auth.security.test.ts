import { env, exports } from 'cloudflare:workers';
import { Hono } from 'hono';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { applyAllMigrations } from '../db/test-helpers';
import { handleUnexpectedError } from '../errors';
import { requireSession } from '../middleware/session';
import {
  GOOD_PHRASE,
  ORIGIN,
  getWithCookie,
  postJson,
  resetDatabase,
  seedMember,
  sessionCookieFor,
} from './test-helpers';

const LOGIN_BODY = { email: 'membro-a@example.com', password: GOOD_PHRASE };

describe('auth security', () => {
  beforeAll(applyAllMigrations);
  beforeEach(async () => {
    await resetDatabase();
    await seedMember();
  });

  it('SEG-04: a write without an Origin, or from another site, is refused', async () => {
    const missing = await postJson('/api/auth/login', LOGIN_BODY, { origin: null });
    const foreign = await postJson('/api/auth/login', LOGIN_BODY, {
      origin: 'https://outro-site.example.org',
    });

    expect(missing.status).toBe(403);
    expect(foreign.status).toBe(403);
    expect(foreign.headers.get('set-cookie')).toBeNull();
  });

  it('SEG-04: no response ever opens the API to another origin (no CORS), not even to a preflight', async () => {
    const foreign = { origin: 'https://outro-site.example.org' };
    const preflight = await exports.default.fetch(
      new Request(`${ORIGIN}/api/auth/login`, {
        method: 'OPTIONS',
        headers: { ...foreign, 'access-control-request-method': 'POST' },
      }),
    );
    const read = await exports.default.fetch(
      new Request(`${ORIGIN}/api/health`, { headers: foreign }),
    );
    const refused = await postJson('/api/auth/login', LOGIN_BODY, { origin: foreign.origin });

    for (const response of [preflight, read, refused]) {
      expect(response.headers.get('access-control-allow-origin')).toBeNull();
      expect(response.headers.get('access-control-allow-credentials')).toBeNull();
    }
    expect(preflight.status).toBeGreaterThanOrEqual(400);
  });

  it('SEG-04: a write that is not JSON is refused with 415', async () => {
    const form = await postJson('/api/auth/login', null, {
      contentType: 'application/x-www-form-urlencoded',
      rawBody: 'email=membro-a@example.com&password=x',
    });
    const text = await postJson('/api/auth/login', null, {
      contentType: 'text/plain',
      rawBody: '{}',
    });

    expect(form.status).toBe(415);
    expect(text.status).toBe(415);
  });

  it('SEG-02: a body over 64 KB is refused with 413 before it is parsed', async () => {
    const response = await postJson('/api/auth/login', null, {
      rawBody: JSON.stringify({ email: 'a'.repeat(70_000) }),
    });

    expect(response.status).toBe(413);
  });

  it('SEG-02: broken JSON and wrong shapes are a generic 400 that never echoes the input', async () => {
    const broken = await postJson('/api/auth/login', null, { rawBody: '{nao-e-json' });
    const wrong = await postJson('/api/auth/login', { email: 'segredo-do-usuario', password: 1 });

    expect(broken.status).toBe(400);
    expect(wrong.status).toBe(400);
    expect(await wrong.text()).not.toContain('segredo-do-usuario');
  });

  it('SEG-01: classic SQL injection payloads never log in and never touch the data', async () => {
    const payloads = ["' OR '1'='1", "x'; DROP TABLE users; --", "membro-a@example.com' --"];
    for (const payload of payloads) {
      const asEmail = await postJson('/api/auth/login', { email: payload, password: GOOD_PHRASE });
      const asPassword = await postJson('/api/auth/login', {
        email: LOGIN_BODY.email,
        password: payload,
      });
      expect(asEmail.status).toBe(400);
      expect(asPassword.status).toBe(401);
    }

    const users = await env.DB.prepare('SELECT COUNT(*) AS total FROM users').first<{
      total: number;
    }>();
    expect(users?.total).toBe(1);
  });

  it('SEG-10: API responses carry the security headers and no X-Powered-By', async () => {
    const response = await postJson('/api/auth/login', LOGIN_BODY);

    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('referrer-policy')).toBe('no-referrer');
    expect(response.headers.get('permissions-policy')).toBeTruthy();
    expect(response.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('x-powered-by')).toBeNull();
  });

  it('SEG-11: errors use the documented shape and never carry stack traces or SQL', async () => {
    const response = await postJson('/api/auth/login', {
      email: LOGIN_BODY.email,
      password: 'errada-errada',
    });

    const body = (await response.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe('INVALID_CREDENTIALS');
    expect(typeof body.error.message).toBe('string');
    expect(JSON.stringify(body)).not.toMatch(/stack|SELECT|sqlite/i);
  });

  it('SEG-06: a member of another household never appears in /api/me', async () => {
    await seedMember({ id: 'u9', householdId: 'h9', email: 'membro-z@example.com' });
    const cookie = await sessionCookieFor('u1');

    const body = await (await getWithCookie('/api/me', cookie)).text();

    expect(body).not.toContain('membro-z@example.com');
  });

  it('SEG-07: a request without the session cookie is refused before any database read', async () => {
    const app = new Hono<{ Bindings: { DB: D1Database } }>();
    app.onError(handleUnexpectedError);
    app.use('*', requireSession);
    app.get('/x', (context) => context.json({ ok: true }));
    const failingDb = new Proxy({} as D1Database, {
      get() {
        throw new Error('the database must not be touched');
      },
    });

    const response = await app.request('/x', {}, { DB: failingDb });

    expect(response.status).toBe(401);
  });

  it('AUTH-05: while the password is temporary, only /api/me, /api/me/password and logout work', async () => {
    await env.DB.prepare("UPDATE users SET must_change_password = 1 WHERE id = 'u1'").run();
    const cookie = await sessionCookieFor('u1');
    const app = new Hono<{ Bindings: { DB: D1Database } }>();
    app.onError(handleUnexpectedError);
    app.use('*', requireSession);
    app.get('/other', (context) => context.json({ ok: true }));
    app.get('/api/me', (context) => context.json({ ok: true }));

    const blocked = await app.request('/other', { headers: { Cookie: cookie } }, { DB: env.DB });
    const allowed = await app.request('/api/me', { headers: { Cookie: cookie } }, { DB: env.DB });

    expect(blocked.status).toBe(403);
    expect(((await blocked.json()) as { error: { code: string } }).error.code).toBe(
      'PASSWORD_CHANGE_REQUIRED',
    );
    expect(allowed.status).toBe(200);
  });
});
