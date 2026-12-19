import { ptBR } from '../../i18n/pt-BR';
import type { SyncStatus } from '../../lib/sync/sync-manager';
import { useSync } from './SyncProvider';

/** The color of the dot in front of the text: green when everything is saved, the attention color when something waits or needs the member. */
function dotClass(status: SyncStatus, pending: number): string {
  if (status === 'idle') return pending > 0 ? 'bg-attention' : 'bg-success';
  if (status === 'syncing' || status === 'updating') return 'bg-accent';
  if (status === 'offline') return 'bg-muted';
  return 'bg-attention';
}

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
      className="bg-surface text-muted shadow-card flex min-h-8 items-center gap-2 rounded-pill px-3 text-xs font-semibold"
    >
      <span aria-hidden="true" className={`size-2 rounded-pill ${dotClass(status, pending)}`} />
      <span>{statusText(status, pending)}</span>
      {status === 'outdated' && (
        <button
          type="button"
          onClick={updateApp}
          className="bg-accent text-on-accent min-h-11 rounded-control px-4 font-bold"
        >
          {ptBR.sync.updateApp}
        </button>
      )}
    </div>
  );
}
