import { useId, useSyncExternalStore } from 'react';
import { todayInTimeZone } from '../../../../shared/date';
import { formatCents } from '../../../../shared/money';
import { monthSummary } from '../../../../shared/month-summary';
import { monthOf } from '../../../../shared/statement';
import type { Transaction } from '../../../../shared/transactions';
import { ptBR } from '../../../i18n/pt-BR';

interface AmountRowProps {
  label: string;
  cents: number;
  valueClass?: string;
}

/** One line of the summary: what it is on the left, how much on the right. */
function AmountRow({ label, cents, valueClass = '' }: AmountRowProps) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-muted font-semibold">{label}</dt>
      <dd className={`font-bold tabular-nums ${valueClass}`}>{formatCents(cents)}</dd>
    </div>
  );
}

/** Calls back when the app leaves or comes back to the screen; returns how to stop. */
function onVisibilityChange(callback: () => void): () => void {
  document.addEventListener('visibilitychange', callback);
  return () => document.removeEventListener('visibilitychange', callback);
}

/**
 * The current month on the household's clock, read on every render and when the app comes back to the screen. An
 * external store and not an effect, because React reads it again on subscribing, so no change falls in between.
 */
function useCurrentMonth(timeZone: string): string {
  return useSyncExternalStore(onVisibilityChange, () =>
    monthOf(todayInTimeZone(new Date(), timeZone)),
  );
}

interface MonthSummaryCardProps {
  transactions: readonly Transaction[];
  timeZone: string;
}

/**
 * Income, expenses and result of the current month (FIN-10), on Finanças and on Início. The month is read on every
 * render and when the app comes back to the screen, so one left open over the turn of the month shows the new one.
 */
export function MonthSummaryCard({ transactions, timeZone }: MonthSummaryCardProps) {
  const copy = ptBR.summary;
  const headingId = useId();
  const month = useCurrentMonth(timeZone);
  const { incomeCents, expenseCents, resultCents } = monthSummary(transactions, month);
  return (
    <section
      aria-labelledby={headingId}
      className="bg-surface shadow-card rounded-card flex flex-col gap-3 p-5"
    >
      <h3 id={headingId} className="font-heading text-lg font-semibold">
        {copy.title(month)}
      </h3>
      <dl className="flex flex-col gap-2">
        <AmountRow label={copy.income} cents={incomeCents} />
        <AmountRow label={copy.expense} cents={expenseCents} valueClass="text-attention" />
        <div className="border-line border-t pt-2">
          <AmountRow
            label={copy.result}
            cents={resultCents}
            valueClass={resultCents < 0 ? 'text-attention text-lg' : 'text-lg'}
          />
        </div>
      </dl>
    </section>
  );
}
