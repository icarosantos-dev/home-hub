import type { MeResponse } from '../../../shared/types/me';

const CONFLICT = 409;

/** The fields a member can change on their own account (AUTH-04, TEMA-01). */
export interface ProfilePatch {
  displayName?: string;
  color?: string;
  theme?: { themeId: string };
}

export type UpdateProfileOutcome =
  | { kind: 'ok'; me: MeResponse }
  | { kind: 'color-taken' }
  | { kind: 'invalid' }
  | { kind: 'offline' };

/** Saves the changed profile fields; failures become outcomes the screen can explain, never exceptions. */
export async function updateProfile(patch: ProfilePatch): Promise<UpdateProfileOutcome> {
  try {
    const response = await fetch('/api/me', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(patch),
    });
    if (response.status === CONFLICT) return { kind: 'color-taken' };
    if (!response.ok) return { kind: 'invalid' };
    return { kind: 'ok', me: (await response.json()) as MeResponse };
  } catch {
    return { kind: 'offline' };
  }
}
