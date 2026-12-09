import { useLiveQuery } from 'dexie-react-hooks';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { appSync, outdatedHandler } from '../../lib/sync/app-sync';
import type { SyncStatus } from '../../lib/sync/sync-manager';
import { pendingCount } from '../../lib/db/outbox';
import { useAuth } from '../auth/AuthProvider';

interface SyncContextValue {
  status: SyncStatus;
  /** Updates the service worker and reloads: what the "Atualizar o app" button does. */
  updateApp: () => void;
  /** Changes waiting to be sent plus refused ones not yet dismissed. */
  pending: number;
}

const SyncContext = createContext<SyncContextValue | null>(null);

interface SyncProviderProps {
  children: ReactNode;
  /** Updates the service worker and reloads; used once per app open when the server says the app is too old. */
  onOutdated: () => void;
}

/** Runs the sync while a member is signed in and shares its status; an expired session goes back to login (AUTH-02). */
export function SyncProvider({ children, onOutdated }: SyncProviderProps) {
  const { reload } = useAuth();
  const [status, setStatus] = useState<SyncStatus>(appSync.status);
  const counts = useLiveQuery(() => pendingCount(), []);
  const latestOnOutdated = useRef(onOutdated);
  useEffect(() => {
    latestOnOutdated.current = onOutdated;
  }, [onOutdated]);

  useEffect(() => {
    outdatedHandler.current = () => latestOnOutdated.current();
    const unsubscribe = appSync.subscribe((next) => {
      setStatus(next);
      if (next === 'signin-required') void reload();
    });
    appSync.start();
    return () => {
      unsubscribe();
      appSync.stop();
      outdatedHandler.current = null;
    };
  }, [reload]);

  const value = useMemo(
    () => ({ status, pending: counts?.total ?? 0, updateApp: () => latestOnOutdated.current() }),
    [status, counts],
  );
  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}

/** Gives screens the sync status and the pending count; throws outside a SyncProvider. */
export function useSync(): SyncContextValue {
  const context = useContext(SyncContext);
  if (context === null) throw new Error('useSync needs a SyncProvider');
  return context;
}
