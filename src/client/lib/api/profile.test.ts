import { afterEach, describe, expect, it, vi } from 'vitest';
import { ME_REPLY, mockApi } from '../../test/mock-api';
import { updateProfile } from './profile';

describe('updateProfile', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('AUTH-04: sends only the changed fields as a JSON PATCH and returns the updated member', async () => {
    const spy = mockApi({ 'PATCH /api/me': { status: 200, body: ME_REPLY } });

    const outcome = await updateProfile({ color: '#00796b' });

    expect(outcome).toEqual({ kind: 'ok', me: ME_REPLY });
    const init = spy.mock.calls[0]?.[1];
    expect(init?.method).toBe('PATCH');
    expect(init?.body).toBe('{"color":"#00796b"}');
    expect(new Headers(init?.headers).get('Content-Type')).toBe('application/json');
  });

  it('AUTH-04: tells a color taken by another member apart from other failures', async () => {
    mockApi({
      'PATCH /api/me': { status: 409, body: { error: { code: 'COLOR_TAKEN', message: 'x' } } },
    });

    expect(await updateProfile({ color: '#00796b' })).toEqual({ kind: 'color-taken' });
  });

  it('AUTH-04: other refusals are "invalid" and a network failure is "offline"', async () => {
    mockApi({ 'PATCH /api/me': { status: 400 } });
    expect(await updateProfile({ displayName: 'Nome' })).toEqual({ kind: 'invalid' });

    vi.stubGlobal('fetch', () => Promise.reject(new Error('down')));
    expect(await updateProfile({ displayName: 'Nome' })).toEqual({ kind: 'offline' });
  });
});
