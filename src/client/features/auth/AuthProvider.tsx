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
import { cacheMe, clearCachedMe, readCachedMe } from '../../lib/session-cache';

export type AuthState =
  | { status: 'loading' }
  | { status: 'offline' }
  | { status: 'anonymous' }
  | { status: 'authenticated'; me: MeResponse };

interface AuthContextValue {
  state: AuthState;
  /** Asks the server who is signed in (after login, password change or a retry). */
  reload: () => Promise<void>;
  /** Takes in a fresh answer about the member (after a profile change) without asking the server again. */
  replaceMe: (me: MeResponse) => void;
  /** Ends the session on the server and shows the login screen. */
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Turns the server's answer into the auth state and keeps the offline cache in step: a known member is
 * remembered, "no session" forgets them, and "unreachable" falls back to the remembered member so the shell opens offline.
 */
function toAuthState(outcome: MeOutcome): AuthState {
  if (outcome.kind === 'ok') {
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
    setState(toAuthState(await fetchMe()));
  }, []);

  const replaceMe = useCallback((me: MeResponse) => {
    cacheMe(me);
    setState({ status: 'authenticated', me });
  }, []);

  const signOut = useCallback(async () => {
    await logout();
    clearCachedMe();
    setState({ status: 'anonymous' });
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetchMe().then((outcome) => {
      if (!cancelled) setState(toAuthState(outcome));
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
