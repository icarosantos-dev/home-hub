import { env } from 'cloudflare:workers';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { applyAllMigrations } from '../db/test-helpers';
import {
  GOOD_PHRASE,
  getWithCookie,
  postJson,
  resetDatabase,
  seedMember,
  sessionCookieFor,
} from './test-helpers';

const NEW_PHRASE = 'nova-frase-senha-longa';

describe('auth routes', () => {
  beforeAll(applyAllMigrations);
  beforeEach(async () => {
    await resetDatabase();
    await seedMember({ mustChangePassword: true });
  });

  it('AUTH-01: login sets the __Host-session cookie with the required attributes', async () => {
    const response = await postJson('/api/auth/login', {
      email: 'membro-a@example.com',
      password: GOOD_PHRASE,
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ mustChangePassword: true });
    const cookie = response.headers.get('set-cookie') ?? '';
    expect(cookie).toMatch(/^__Host-session=[A-Za-z0-9_-]{43};/);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Path=/');
    expect(cookie).toContain('Max-Age=2592000');
    expect(cookie).not.toContain('Domain');
  });

  it('AUTH-01: wrong password and unknown e-mail get the same 401 and no cookie', async () => {
    const wrong = await postJson('/api/auth/login', {
      email: 'membro-a@example.com',
      password: 'errada-errada',
    });
    const unknown = await postJson('/api/auth/login', {
      email: 'ninguem@example.com',
      password: 'errada-errada',
    });

    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(await wrong.json()).toEqual(await unknown.json());
    expect(wrong.headers.get('set-cookie')).toBeNull();
  });

  it('AUTH-01: /api/me without a session answers 401', async () => {
    expect((await getWithCookie('/api/me')).status).toBe(401);
    expect((await getWithCookie('/api/me', '__Host-session=token-invalido')).status).toBe(401);
  });

  it('AUTH-04: /api/me returns the member, the household and the household members only (SEG-06)', async () => {
    await seedMember({ id: 'u2', email: 'membro-b@example.com' });
    await seedMember({ id: 'u3', householdId: 'h2', email: 'membro-c@example.com' });
    const cookie = await sessionCookieFor('u1');

    const response = await getWithCookie('/api/me', cookie);
    const body = (await response.json()) as {
      user: { id: string; email: string; mustChangePassword: boolean };
      household: { id: string; currency: string };
      members: { id: string }[];
    };

    expect(response.status).toBe(200);
    expect(body.user).toMatchObject({
      id: 'u1',
      email: 'membro-a@example.com',
      mustChangePassword: true,
    });
    expect(body.household).toMatchObject({ id: 'h1', currency: 'BRL' });
    expect(body.members.map((member) => member.id).sort()).toEqual(['u1', 'u2']);
    expect(JSON.stringify(body)).not.toContain('password');
  });

  it('AUTH-03: logout ends the session and clears the cookie', async () => {
    const cookie = await sessionCookieFor('u1');

    const response = await postJson('/api/auth/logout', {}, { cookie });

    expect(response.status).toBe(204);
    expect(response.headers.get('set-cookie')).toContain('Max-Age=0');
    expect((await getWithCookie('/api/me', cookie)).status).toBe(401);
  });

  it('AUTH-05: changing the password clears must_change_password and ends the other sessions', async () => {
    const current = await sessionCookieFor('u1');
    const other = await sessionCookieFor('u1');

    const response = await postJson(
      '/api/me/password',
      { current: GOOD_PHRASE, next: NEW_PHRASE },
      { cookie: current },
    );

    expect(response.status).toBe(204);
    expect((await getWithCookie('/api/me', other)).status).toBe(401);
    const me = (await (await getWithCookie('/api/me', current)).json()) as {
      user: { mustChangePassword: boolean };
    };
    expect(me.user.mustChangePassword).toBe(false);
    const login = await postJson('/api/auth/login', {
      email: 'membro-a@example.com',
      password: NEW_PHRASE,
    });
    expect(login.status).toBe(200);
  });

  it('AUTH-05: a wrong current password is refused and nothing changes', async () => {
    const cookie = await sessionCookieFor('u1');

    const response = await postJson(
      '/api/me/password',
      { current: 'errada-errada', next: NEW_PHRASE },
      { cookie },
    );

    expect(response.status).toBe(403);
    const row = await env.DB.prepare(
      "SELECT must_change_password FROM users WHERE id = 'u1'",
    ).first<{ must_change_password: number }>();
    expect(row?.must_change_password).toBe(1);
  });

  it('AUTH-05: a new password under 12 characters is a validation error', async () => {
    const cookie = await sessionCookieFor('u1');

    const response = await postJson(
      '/api/me/password',
      { current: GOOD_PHRASE, next: 'curta' },
      { cookie },
    );

    expect(response.status).toBe(400);
  });
});
