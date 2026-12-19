import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { backupCsvFiles, backupCsvName, isBackupOverdue } from '../../../shared/backup-csv';
import { backupFileName } from '../../../shared/backup-format';
import { zipStored } from '../../../shared/zip';
import { ptBR } from '../../i18n/pt-BR';
import { db, readMeta, writeMeta } from '../../lib/db/database';
import { appSync } from '../../lib/sync/app-sync';
import { useAuth } from '../auth/AuthProvider';
import { collectBackup } from './collect-backup';
import { downloadFile } from './download-file';

const LAST_EXPORT_KEY = 'lastExportAt';
type Message = { kind: 'working' | 'done' | 'error'; text: string } | null;
type Format = 'json' | 'csv';

/** Settings section that exports the household's data as a restorable JSON or a CSV zip (GER-05, docs/14-backup). */
export function ExportSection() {
  const { state } = useAuth();
  const [message, setMessage] = useState<Message>(null);
  const lastExport = useLiveQuery(
    async () => (await readMeta<string>(LAST_EXPORT_KEY)) ?? null,
    [],
  );
  const copy = ptBR.backup;
  const me = state.status === 'authenticated' ? state.me : null;
  if (me === null) return null;

  /** Syncs, builds the file in the phone and hands it to the browser; says why when it cannot. */
  async function exportAs(format: Format) {
    setMessage({ kind: 'working', text: copy.working });
    const now = new Date();
    const outcome = await collectBackup({
      database: db,
      me: me as NonNullable<typeof me>,
      now,
      syncNow: () => appSync.syncNow(),
      status: () => appSync.status,
    });
    if (outcome.kind !== 'ready') {
      setMessage({
        kind: 'error',
        text: outcome.kind === 'not-synced' ? copy.notSynced : copy.incomplete,
      });
      return;
    }
    if (format === 'json') {
      downloadFile(
        backupFileName(now),
        new Blob([JSON.stringify(outcome.file)], { type: 'application/json' }),
      );
    } else {
      const zip = zipStored(backupCsvFiles(outcome.file), now);
      downloadFile(backupCsvName(now), new Blob([zip], { type: 'application/zip' }));
    }
    await writeMeta(LAST_EXPORT_KEY, now.toISOString());
    setMessage({ kind: 'done', text: copy.done });
  }

  const overdue = lastExport !== undefined && isBackupOverdue(lastExport, new Date());
  const buttonClass = 'bg-icon-bg text-accent min-h-12 rounded-control px-6 font-bold';
  return (
    <section aria-labelledby="export-heading" className="flex flex-col gap-3">
      <h3 id="export-heading" className="font-heading text-lg font-semibold">
        {copy.heading}
      </h3>
      <p className="text-muted text-sm">{copy.warning}</p>
      {overdue && (
        <p role="status" className="text-attention text-sm font-semibold">
          {lastExport === null ? copy.reminderNever : copy.reminderOld}
        </p>
      )}
      <button type="button" className={buttonClass} onClick={() => void exportAs('json')}>
        {copy.exportJson}
      </button>
      <button type="button" className={buttonClass} onClick={() => void exportAs('csv')}>
        {copy.exportCsv}
      </button>
      <p className="text-muted text-sm">{copy.csvNote}</p>
      {message !== null && (
        <p
          role={message.kind === 'error' ? 'alert' : 'status'}
          className={`text-sm font-semibold ${message.kind === 'error' ? 'text-attention' : 'text-success'}`}
        >
          {message.text}
        </p>
      )}
    </section>
  );
}
