import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { MeResponse } from '../../../shared/types/me';
import { fetchMe, logout, type MeOutcome } from '../../lib/api/auth';
import { claimDevice, clearDeviceForSignOut } from '../../lib/db/device-owner';
import { appSync } from '../../lib/sync/app-sync';
import { cacheMe, clearCachedMe, readCachedMe } from '../../lib/session-cache';

export type AuthState =
  | { status: 'loading' }
  | { status: 'offline' }
  /** `blockedPending` is set when another member's login was refused because changes still wait on this device. */
  | { status: 'anonymous'; blockedPending?: number }
  | { status: 'authenticated'; me: MeResponse };

interface AuthContextValue {
  state: AuthState;
  /** Asks the server who is signed in (after login, password change or a retry). */
  reload: () => Promise<void>;
  /** Takes in a fresh answer about the member (after a profile change) without asking the server again. */
  replaceMe: (me: MeResponse) => void;
  /** Sends what is pending, then ends the session and clears this device; blocked while changes are still unsent. */
  signOut: () => Promise<SignOutResult>;
}

export type SignOutResult = { kind: 'signed-out' } | { kind: 'blocked'; pending: number };

const AuthContext = createContext<AuthContextValue | null>(null);

/** Claims this device for the member; a damaged or blocked IndexedDB never stops the login (the queue lives there). */
async function claimOrAllow(userId: string): Promise<{ blocked: number | null }> {
  try {
    const claim = await claimDevice(userId);
    return { blocked: claim.kind === 'blocked' ? claim.pending : null };
  } catch {
    return { blocked: null };
  }
}

/**
 * Turns the server's answer into the auth state and keeps the offline cache in step: a known member is
 * remembered, "no session" forgets them, and "unreachable" falls back to the remembered member so the shell opens offline.
 * A member who is not the owner of this device is refused while changes still wait here (AUTH-03).
 */
async function toAuthState(outcome: MeOutcome): Promise<AuthState> {
  if (outcome.kind === 'ok') {
    const { blocked } = await claimOrAllow(outcome.me.user.id);
    if (blocked !== null) {
      await logout();
      clearCachedMe();
      return { status: 'anonymous', blockedPending: blocked };
    }
    cacheMe(outcome.me);
    return { status: 'authenticated', me: outcome.me };
  }
  if (outcome.kind === 'anonymous') {
    clearCachedMe();
    return { status: 'anonymous' };
  }
  const remembered = readCachedMe();
  return remembered === null ? { status: 'offline' } : { status: 'authenticated', me: remembered };
}

/** Keeps who is signed in; the server cookie is the source of truth (AUTH-01, AUTH-02). */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' });

  const reload = useCallback(async () => {
    setState(await toAuthState(await fetchMe()));
  }, []);

  const replaceMe = useCallback((me: MeResponse) => {
    cacheMe(me);
    setState({ status: 'authenticated', me });
  }, []);

  const signOut = useCallback(async (): Promise<SignOutResult> => {
    await appSync.syncNow();
    const cleared = await clearDeviceForSignOut();
    if (cleared.kind === 'blocked') return cleared;
    await logout();
    clearCachedMe();
    setState({ status: 'anonymous' });
    return { kind: 'signed-out' };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetchMe()
      .then(toAuthState)
      .then((next) => {
        if (!cancelled) setState(next);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const value = useMemo(
    () => ({ state, reload, replaceMe, signOut }),
    [state, reload, replaceMe, signOut],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/** Gives screens the auth state; throws if used outside an AuthProvider. */
export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (context === null) throw new Error('useAuth needs an AuthProvider');
  return context;
}
