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

export type AuthState =
  | { status: 'loading' }
  | { status: 'offline' }
  | { status: 'anonymous' }
  | { status: 'authenticated'; me: MeResponse };

interface AuthContextValue {
  state: AuthState;
  /** Asks the server who is signed in (after login, password change or a retry). */
  reload: () => Promise<void>;
  /** Ends the session on the server and shows the login screen. */
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** Turns the server's answer about the session into the auth state. */
function toAuthState(outcome: MeOutcome): AuthState {
  return outcome.kind === 'ok'
    ? { status: 'authenticated', me: outcome.me }
    : { status: outcome.kind };
}

/** Keeps who is signed in; the server cookie is the source of truth (AUTH-01, AUTH-02). */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' });

  const reload = useCallback(async () => {
    setState(toAuthState(await fetchMe()));
  }, []);

  const signOut = useCallback(async () => {
    await logout();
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

  const value = useMemo(() => ({ state, reload, signOut }), [state, reload, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/** Gives screens the auth state; throws if used outside an AuthProvider. */
export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (context === null) throw new Error('useAuth needs an AuthProvider');
  return context;
}
