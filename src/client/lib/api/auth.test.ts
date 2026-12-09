import { afterEach, describe, expect, it, vi } from 'vitest';
import { ME_REPLY, mockApi } from '../../test/mock-api';
import { changePassword, fetchMe, login, logout } from './auth';

const SAMPLE_PHRASE = 'frase-de-exemplo';

afterEach(() => vi.unstubAllGlobals());

describe('auth API client', () => {
  it('AUTH-01: login sends JSON to /api/auth/login and reports success', async () => {
    const spy = mockApi({
      'POST /api/auth/login': { status: 200, body: { mustChangePassword: true } },
    });

    const result = await login('membro-a@example.com', SAMPLE_PHRASE);

    expect(result).toEqual({ kind: 'ok', mustChangePassword: true });
    const [, init] = spy.mock.calls[0] ?? [];
    expect(init?.credentials).toBe('same-origin');
    expect(new Headers(init?.headers).get('Content-Type')).toBe('application/json');
    expect(JSON.parse(String(init?.body))).toEqual({
      email: 'membro-a@example.com',
      password: SAMPLE_PHRASE,
    });
  });

  it('AUTH-01: a 401 is "invalid", a 429 is "busy", a failed request is "offline"', async () => {
    mockApi({
      'POST /api/auth/login': { status: 401, body: { error: { code: 'INVALID_CREDENTIALS' } } },
    });
    expect(await login('a@example.com', 'x')).toEqual({ kind: 'invalid' });

    mockApi({ 'POST /api/auth/login': { status: 429 } });
    expect(await login('a@example.com', 'x')).toEqual({ kind: 'busy' });

    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('network'))),
    );
    expect(await login('a@example.com', 'x')).toEqual({ kind: 'offline' });
  });

  it('AUTH-01: fetchMe returns the member, null on 401, and "offline" when the request fails', async () => {
    mockApi({ 'GET /api/me': { status: 200, body: ME_REPLY } });
    expect(await fetchMe()).toEqual({ kind: 'ok', me: ME_REPLY });

    mockApi({ 'GET /api/me': { status: 401 } });
    expect(await fetchMe()).toEqual({ kind: 'anonymous' });

    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('network'))),
    );
    expect(await fetchMe()).toEqual({ kind: 'offline' });
  });

  it('AUTH-03: logout calls /api/auth/logout', async () => {
    const spy = mockApi({ 'POST /api/auth/logout': { status: 204 } });

    await logout();

    expect(spy).toHaveBeenCalledWith(
      '/api/auth/logout',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('AUTH-05: changePassword tells a wrong current password from success', async () => {
    mockApi({
      'POST /api/me/password': { status: 403, body: { error: { code: 'WRONG_PASSWORD' } } },
    });
    expect(await changePassword('errada', 'nova-frase-longa')).toEqual({ kind: 'wrong-current' });

    mockApi({ 'POST /api/me/password': { status: 204 } });
    expect(await changePassword('certa', 'nova-frase-longa')).toEqual({ kind: 'ok' });
  });

  it('SEG-05: changePassword reports too many attempts apart from a wrong password', async () => {
    mockApi({
      'POST /api/me/password': { status: 429, body: { error: { code: 'TOO_MANY_ATTEMPTS' } } },
    });

    expect(await changePassword('qualquer', 'nova-frase-longa')).toEqual({ kind: 'busy' });
  });
});
