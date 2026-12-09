import { ptBR } from '../../i18n/pt-BR';
import type { SyncStatus } from '../../lib/sync/sync-manager';
import { useSync } from './SyncProvider';

/** The sentence for a status; null when nothing needs saying beyond the pending count. */
function statusText(status: SyncStatus, pending: number): string {
  if (status === 'offline')
    return pending > 0 ? `${ptBR.sync.offline} · ${ptBR.sync.pending(pending)}` : ptBR.sync.offline;
  if (status === 'syncing') return ptBR.sync.syncing;
  if (status === 'signin-required') return ptBR.sync.signInRequired;
  if (status === 'updating') return ptBR.sync.updating;
  if (status === 'outdated') return ptBR.sync.outdated;
  return pending > 0 ? ptBR.sync.pending(pending) : ptBR.sync.synced;
}

/** Discreet sync state in the header: "Sincronizado", "Pendente (3)", "Offline", or the button to update the app. */
export function SyncIndicator() {
  const { status, pending, updateApp } = useSync();
  return (
    <div
      role="status"
      aria-label={ptBR.sync.indicatorLabel}
      className="text-muted flex items-center gap-2 text-xs font-semibold"
    >
      <span>{statusText(status, pending)}</span>
      {status === 'outdated' && (
        <button
          type="button"
          onClick={updateApp}
          className="bg-accent text-on-accent min-h-11 rounded-full px-4 font-bold"
        >
          {ptBR.sync.updateApp}
        </button>
      )}
    </div>
  );
}
