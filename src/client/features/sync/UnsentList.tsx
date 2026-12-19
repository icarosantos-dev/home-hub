import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { formatCents } from '../../../shared/money';
import { ADJUSTMENT_KIND } from '../../../shared/transactions';
import { ptBR } from '../../i18n/pt-BR';
import { db, type UnsentEntry } from '../../lib/db/database';

const REASONS: Record<string, string> = ptBR.sync.unsent.reasons;

/** The sentence for why the server refused a change; never the data that was typed. */
function reasonOf(code: string): string {
  return REASONS[code] ?? ptBR.sync.unsent.reasons.UNKNOWN;
}

/**
 * What tells the refused record apart, when it has something: its name, a chore's title, or a transaction's
 * description and amount.
 * It is the member's own text, shown as text (SEG-03).
 */
function nameOf(entry: UnsentEntry): string | null {
  const { name, title, description, kind, amount_cents, reported_balance_cents } =
    entry.record ?? {};
  // An adjustment keeps 0 as its amount; what was typed is the reported balance (FIN-08).
  const amount = kind === ADJUSTMENT_KIND ? reported_balance_cents : amount_cents;
  const text = name ?? title ?? description;
  const parts = [
    typeof text === 'string' ? `“${text}”` : null,
    typeof amount === 'number' ? formatCents(amount) : null,
  ].filter((part) => part !== null);
  return parts.length > 0 ? parts.join(' ') : null;
}

/** One refused change with a two-step dismiss (AUTH-03: only the member can empty this list). */
function UnsentRow({ entry }: { entry: UnsentEntry }) {
  const [confirming, setConfirming] = useState(false);
  const copy = ptBR.sync.unsent;
  const name = nameOf(entry);
  const buttonClass = 'bg-icon-bg text-accent min-h-11 rounded-control px-4 text-sm font-bold';
  return (
    <li className="flex flex-col gap-2">
      <p className="text-sm">
        <strong>{copy.tables[entry.table]}</strong>
        {name !== null && ` ${name}`} · {copy.operations[entry.op]}
        <br />
        <span className="text-muted">{reasonOf(entry.code)}</span>
      </p>
      {confirming ? (
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold">{copy.confirmQuestion}</span>
          <button
            type="button"
            className={buttonClass}
            onClick={() => void db.unsent.delete(entry.id)}
          >
            {copy.confirm}
          </button>
          <button type="button" className={buttonClass} onClick={() => setConfirming(false)}>
            {copy.cancel}
          </button>
        </div>
      ) : (
        <button
          type="button"
          className={`${buttonClass} self-start`}
          onClick={() => setConfirming(true)}
        >
          {copy.dismiss}
        </button>
      )}
    </li>
  );
}

/** Settings section with the changes the server refused; hidden when there are none (docs/06). */
export function UnsentList() {
  const entries = useLiveQuery(() => db.unsent.toArray(), []);
  if (entries === undefined || entries.length === 0) return null;
  return (
    <section aria-labelledby="unsent-heading" className="flex flex-col gap-3">
      <h3 id="unsent-heading" className="font-heading text-lg font-semibold">
        {ptBR.sync.unsent.heading}
      </h3>
      <p className="text-muted text-sm">{ptBR.sync.unsent.intro}</p>
      <ul className="flex flex-col gap-4">
        {entries.map((entry) => (
          <UnsentRow key={entry.id} entry={entry} />
        ))}
      </ul>
    </section>
  );
}
