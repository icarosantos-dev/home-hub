import { beforeEach, describe, expect, it } from 'vitest';
import type { MeResponse } from '../../shared/types/me';
import { cacheMe, clearCachedMe, readCachedMe } from './session-cache';

const MEMBER = {
  id: 'u1',
  email: 'membro-a@example.com',
  displayName: 'Membro A',
  color: '#c2185b',
  theme: { themeId: 'tema-a' },
  mustChangePassword: false,
};
const ME: MeResponse = {
  user: MEMBER,
  household: { id: 'h1', name: 'Casa', currency: 'BRL', timezone: 'America/Sao_Paulo' },
  members: [MEMBER],
};

describe('session cache', () => {
  beforeEach(() => localStorage.clear());

  it('AUTH-02: remembers the member and gives the same answer back', () => {
    cacheMe(ME);

    expect(readCachedMe()).toEqual(ME);
  });

  it('AUTH-03: forgets the member on logout', () => {
    cacheMe(ME);
    clearCachedMe();

    expect(readCachedMe()).toBeNull();
  });

  it.each([
    ['text that is not JSON', 'isto-nao-e-json'],
    ['JSON that is not an object', '42'],
    ['an empty object', '{}'],
    ['an answer without members', JSON.stringify({ user: MEMBER, household: ME.household })],
    ['a user without an id', JSON.stringify({ ...ME, user: { ...MEMBER, id: undefined } })],
  ])('AUTH-02: %s in the cache is ignored, so the shell opens as "offline"', (_name, raw) => {
    localStorage.setItem('home-hub-last-me', raw);

    expect(readCachedMe()).toBeNull();
  });
});
