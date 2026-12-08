import type { MeResponse } from '../../shared/types/me';

/** Where this device keeps who signed in last, so the app shell opens without internet (docs/06 > Por fase). */
const LAST_ME_KEY = 'home-hub-last-me';

/** Remembers the signed-in member and household; no passwords or tokens are ever in `MeResponse`. */
export function cacheMe(me: MeResponse): void {
  try {
    localStorage.setItem(LAST_ME_KEY, JSON.stringify(me));
  } catch {
    // Blocked storage only costs the offline shell; the session itself lives in the cookie.
  }
}

/** Reads the remembered member, or null when absent or damaged. */
export function readCachedMe(): MeResponse | null {
  try {
    const raw = localStorage.getItem(LAST_ME_KEY);
    return raw === null ? null : (JSON.parse(raw) as MeResponse);
  } catch {
    return null;
  }
}

/** Forgets the member on logout or when the server says there is no session (AUTH-03). */
export function clearCachedMe(): void {
  try {
    localStorage.removeItem(LAST_ME_KEY);
  } catch {
    // Nothing to clear if storage is blocked.
  }
}
