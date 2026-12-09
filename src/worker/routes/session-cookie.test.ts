import { env } from 'cloudflare:workers';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { applyAllMigrations } from '../db/test-helpers';
import { createSession } from '../services/sessions';
import { getWithCookie, resetDatabase, seedMember } from './test-helpers';

const DAY_MS = 24 * 60 * 60 * 1000;
const THIRTY_DAYS_IN_SECONDS = 30 * 24 * 60 * 60;

/** Opens a session as if the member had signed in the given number of days ago. */
async function cookieFromDaysAgo(days: number): Promise<{ cookie: string; token: string }> {
  const { token } = await createSession(
    env.DB,
    'u1',
    'teste',
    new Date(Date.now() - days * DAY_MS),
  );
  return { cookie: `__Host-session=${token}`, token };
}

describe('session cookie renewal (AUTH-02)', () => {
  beforeAll(applyAllMigrations);
  beforeEach(async () => {
    await resetDatabase();
    await seedMember();
  });

  it('AUTH-02: when the server renews the session, the cookie is renewed with the same token and a new 30-day life', async () => {
    const { cookie, token } = await cookieFromDaysAgo(20);

    const response = await getWithCookie('/api/me', cookie);

    expect(response.status).toBe(200);
    const setCookie = response.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain(`__Host-session=${token}`);
    expect(setCookie).toContain(`Max-Age=${THIRTY_DAYS_IN_SECONDS}`);
  });

  it('SEG-03: the renewed cookie keeps every protection of the login cookie', async () => {
    const { cookie } = await cookieFromDaysAgo(20);

    const setCookie = (await getWithCookie('/api/me', cookie)).headers.get('set-cookie') ?? '';

    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('Secure');
    expect(setCookie).toContain('SameSite=Lax');
    expect(setCookie).toContain('Path=/');
    expect(setCookie).not.toContain('Domain');
  });

  it('SEG-07: a session with more than 15 days left sends no cookie, so there is no extra write or header', async () => {
    const { cookie } = await cookieFromDaysAgo(5);

    const response = await getWithCookie('/api/me', cookie);

    expect(response.status).toBe(200);
    expect(response.headers.get('set-cookie')).toBeNull();
  });

  it('AUTH-02: a refused request never sets a cookie', async () => {
    const response = await getWithCookie('/api/me', '__Host-session=token-que-nao-existe');

    expect(response.status).toBe(401);
    expect(response.headers.get('set-cookie')).toBeNull();
  });
});
