import type { MeResponse } from '../../../shared/types/me';

const JSON_HEADERS = { 'Content-Type': 'application/json' };
const TOO_MANY_REQUESTS = 429;
const UNAUTHORIZED = 401;
const FORBIDDEN = 403;

export type LoginOutcome =
  | { kind: 'ok'; mustChangePassword: boolean }
  | { kind: 'invalid' }
  | { kind: 'busy' }
  | { kind: 'offline' };

export type MeOutcome =
  { kind: 'ok'; me: MeResponse } | { kind: 'anonymous' } | { kind: 'offline' };

export type ChangePasswordOutcome =
  | { kind: 'ok' }
  | { kind: 'wrong-current' }
  | { kind: 'busy' }
  | { kind: 'invalid' }
  | { kind: 'offline' };

/** Signs in; failures become outcomes the screen can explain, never exceptions (AUTH-01). */
export async function login(email: string, password: string): Promise<LoginOutcome> {
  try {
    const response = await fetch('/api/auth/login', {
      method: 'POST',
      headers: JSON_HEADERS,
      credentials: 'same-origin',
      body: JSON.stringify({ email, password }),
    });
    if (response.status === TOO_MANY_REQUESTS) return { kind: 'busy' };
    if (!response.ok) return { kind: 'invalid' };
    const body = (await response.json()) as { mustChangePassword: boolean };
    return { kind: 'ok', mustChangePassword: body.mustChangePassword };
  } catch {
    return { kind: 'offline' };
  }
}

/**
 * How long to wait for `GET /api/me` before treating the connection as offline, in milliseconds. A phone on a weak
 * signal or a Wi-Fi with no internet does not fail the request, it leaves it hanging, and without a limit the app
 * stays on "Carregando…" until the browser gives up minutes later (PWA-01).
 */
export const FETCH_ME_TIMEOUT_MS = 4000;

/** Loads the signed-in member; 401 means there is no session, a failed request means offline. */
export async function fetchMe(): Promise<MeOutcome> {
  try {
    const response = await fetch('/api/me', {
      credentials: 'same-origin',
      signal: AbortSignal.timeout(FETCH_ME_TIMEOUT_MS),
    });
    if (response.status === UNAUTHORIZED) return { kind: 'anonymous' };
    if (!response.ok) return { kind: 'offline' };
    return { kind: 'ok', me: (await response.json()) as MeResponse };
  } catch {
    return { kind: 'offline' };
  }
}

/** Ends the session on the server; the cookie is cleared by the answer (AUTH-03). */
export async function logout(): Promise<void> {
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: JSON_HEADERS,
      credentials: 'same-origin',
      body: '{}',
    });
  } catch {
    // Offline: the session cookie stays; the next request decides.
  }
}

/** Changes the password (AUTH-05); a wrong current password is told apart from other failures. */
export async function changePassword(
  current: string,
  next: string,
): Promise<ChangePasswordOutcome> {
  try {
    const response = await fetch('/api/me/password', {
      method: 'POST',
      headers: JSON_HEADERS,
      credentials: 'same-origin',
      body: JSON.stringify({ current, next }),
    });
    if (response.status === TOO_MANY_REQUESTS) return { kind: 'busy' };
    if (response.status === FORBIDDEN) return { kind: 'wrong-current' };
    return response.ok ? { kind: 'ok' } : { kind: 'invalid' };
  } catch {
    return { kind: 'offline' };
  }
}
