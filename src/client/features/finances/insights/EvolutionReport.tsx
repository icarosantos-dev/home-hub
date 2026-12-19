import { useState } from 'react';
import { formatCents } from '../../../../shared/money';
import { monthlyEvolution, type MonthEvolution } from '../../../../shared/reports';
import { useFirstSyncDone } from '../../../hooks/useFirstSyncDone';
import { ptBR } from '../../../i18n/pt-BR';
import { useCategories } from '../hooks/useCategories';
import { useCurrentMonth } from '../hooks/useCurrentMonth';
import { useTransactions } from '../hooks/useTransactions';
import { Bar } from './Bar';

/** What was left of a month, with its direction in front: "+ R$ 10,00" or "− R$ 10,00". */
function signed(cents: number): string {
  if (cents === 0) return formatCents(0);
  return `${cents < 0 ? '−' : '+'} ${formatCents(Math.abs(cents))}`;
}

/** One measure of a month: its name and amount, over its bar. */
function Measure({
  label,
  cents,
  maxCents,
  fillClass,
}: {
  label: string;
  cents: number;
  maxCents: number;
  fillClass: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="flex items-baseline justify-between gap-3 text-sm">
        <span className="text-muted">{label}</span>
        <span className="font-semibold tabular-nums">{formatCents(cents)}</span>
      </span>
      <Bar cents={cents} maxCents={maxCents} fillClass={fillClass} />
    </div>
  );
}

/** One month: what came in and what was spent, and what was left. With a category chosen there is only the spending. */
function MonthRow({
  row,
  maxCents,
  partial,
  whole,
}: {
  row: MonthEvolution;
  maxCents: number;
  partial: boolean;
  whole: boolean;
}) {
  const copy = ptBR.reports.evolution;
  return (
    <li className="bg-surface shadow-card rounded-card flex flex-col gap-2 px-5 py-3">
      <span className="flex items-baseline justify-between gap-3">
        <span className="font-heading font-semibold">
          {ptBR.reports.monthName(row.month)}
          {partial && <span className="text-muted text-sm font-normal"> · {copy.partial}</span>}
        </span>
        {whole && (
          <span
            className={`shrink-0 font-bold tabular-nums ${row.resultCents < 0 ? 'text-attention' : ''}`}
          >
            {signed(row.resultCents)}
          </span>
        )}
      </span>
      {whole && (
        <Measure
          label={copy.income}
          cents={row.incomeCents}
          maxCents={maxCents}
          fillClass="fill-muted"
        />
      )}
      <Measure
        label={copy.expense}
        cents={row.expenseCents}
        maxCents={maxCents}
        fillClass="fill-accent"
      />
    </li>
  );
}

/** Income, expenses and result of the last twelve months, or the spending of one category over them (FIN-24). */
export function EvolutionReport({ timeZone }: { timeZone: string }) {
  const copy = ptBR.reports.evolution;
  const transactions = useTransactions();
  const categories = useCategories();
  const synced = useFirstSyncDone();
  const currentMonth = useCurrentMonth(timeZone);
  const [categoryId, setCategoryId] = useState('');
  // Before the download ends, twelve months of zeros would be a false answer.
  if (transactions === undefined || categories === undefined || !synced) return null;
  const rows = monthlyEvolution(transactions, currentMonth, categoryId || null).reverse();
  // One scale for all twelve months: bars scaled month by month could not be compared.
  const maxCents = Math.max(...rows.flatMap((row) => [row.incomeCents, row.expenseCents]));
  const offered = categories
    .filter((category) => category.kind === 'expense' && (category.deleted_at ?? null) === null)
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  return (
    <section className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm font-semibold">
        {copy.category}
        <select
          className="bg-surface border-line min-h-12 w-full rounded-control border px-4"
          value={categoryId}
          onChange={(event) => setCategoryId(event.target.value)}
        >
          <option value="">{copy.everything}</option>
          {offered.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </select>
      </label>
      <ul aria-label={copy.title} className="flex flex-col gap-3">
        {rows.map((row) => (
          <MonthRow
            key={row.month}
            row={row}
            maxCents={maxCents}
            partial={row.month === currentMonth}
            whole={categoryId === ''}
          />
        ))}
      </ul>
    </section>
  );
}
