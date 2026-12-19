import { useState, type ReactNode } from 'react';
import { shiftMonth } from '../../../../shared/invoice';
import { formatCents } from '../../../../shared/money';
import { tagTotals, type MonthRange } from '../../../../shared/reports';
import type { Tag } from '../../../../shared/tags';
import type { Transaction } from '../../../../shared/transactions';
import { useFirstSyncDone } from '../../../hooks/useFirstSyncDone';
import { ptBR } from '../../../i18n/pt-BR';
import { useCurrentMonth } from '../hooks/useCurrentMonth';
import { useTags } from '../hooks/useTags';
import { useTransactions } from '../hooks/useTransactions';
import { Bar } from './Bar';

/** How many months before the current one the period starts at, so it opens on the last twelve. */
const DEFAULT_MONTHS_BACK = 11;

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

/**
 * One end of the period. Only a whole month is taken: a cleared field, or one still being typed where the browser has
 * no month input, keeps the month it had.
 */
function MonthField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (month: string) => void;
}) {
  return (
    <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm font-semibold">
      {label}
      <input
        type="month"
        className="bg-surface border-line min-h-12 w-full min-w-0 rounded-control border px-3"
        defaultValue={value}
        onChange={(event) => {
          if (MONTH_PATTERN.test(event.target.value)) onChange(event.target.value);
        }}
      />
    </label>
  );
}

/** The bars of the tags of a period, or why there are none. */
function TagRows({
  transactions,
  tags,
  range,
  synced,
}: {
  transactions: readonly Transaction[];
  tags: readonly Tag[];
  range: MonthRange;
  synced: boolean;
}): ReactNode {
  const copy = ptBR.reports.tags;
  if (range.from > range.to) return <p className="text-muted">{copy.backwards}</p>;
  const totals = tagTotals(transactions, tags, range);
  if (totals.length === 0) return synced && <p className="text-muted">{copy.empty}</p>;
  const maxCents = totals[0]?.cents ?? 0;
  return (
    <>
      <ul aria-label={copy.title} className="flex flex-col gap-3">
        {totals.map((total) => (
          <li
            key={total.tagId}
            className="bg-surface shadow-card rounded-card flex min-h-16 flex-col justify-center gap-2 px-5 py-3"
          >
            <span className="flex items-baseline justify-between gap-3">
              <span className="font-heading min-w-0 font-semibold break-words">
                {tags.find((tag) => tag.id === total.tagId)?.name}
              </span>
              <span className="shrink-0 font-bold tabular-nums">{formatCents(total.cents)}</span>
            </span>
            <Bar cents={total.cents} maxCents={maxCents} fillClass="fill-accent" />
          </li>
        ))}
      </ul>
      <p className="text-muted text-sm">{copy.overlap}</p>
    </>
  );
}

/** What was spent with each tag over a range of months, the last twelve to begin with (FIN-25). */
export function TagsReport({ timeZone }: { timeZone: string }) {
  const copy = ptBR.reports.tags;
  const transactions = useTransactions();
  const tags = useTags();
  const synced = useFirstSyncDone();
  const currentMonth = useCurrentMonth(timeZone);
  // An end that was never touched is not stored, so it follows the calendar.
  const [chosen, setChosen] = useState<Partial<MonthRange>>({});
  const range: MonthRange = {
    from: chosen.from ?? shiftMonth(currentMonth, -DEFAULT_MONTHS_BACK),
    to: chosen.to ?? currentMonth,
  };
  if (transactions === undefined || tags === undefined) return null;
  return (
    <section className="flex flex-col gap-3">
      <div className="flex gap-3">
        <MonthField
          key={chosen.from === undefined ? `from-${range.from}` : 'from-chosen'}
          label={copy.from}
          value={range.from}
          onChange={(from) => setChosen({ ...chosen, from })}
        />
        <MonthField
          key={chosen.to === undefined ? `to-${range.to}` : 'to-chosen'}
          label={copy.to}
          value={range.to}
          onChange={(to) => setChosen({ ...chosen, to })}
        />
      </div>
      <TagRows {...{ transactions, tags, range, synced }} />
    </section>
  );
}
