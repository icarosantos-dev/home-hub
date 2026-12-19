import { useId } from 'react';
import { formatCents } from '../../../../shared/money';
import { incomeShare, monthSummary } from '../../../../shared/month-summary';
import type { Transaction } from '../../../../shared/transactions';
import { ptBR } from '../../../i18n/pt-BR';
import { useCurrentMonth } from '../hooks/useCurrentMonth';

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

interface MonthSummaryCardProps {
  transactions: readonly Transaction[];
  timeZone: string;
}

/** A thin bar split between income (green) and expenses (red), neutral when nothing moved; decorative, since both values are written below it. */
function IncomeExpenseBar({
  incomeCents,
  expenseCents,
}: {
  incomeCents: number;
  expenseCents: number;
}) {
  const moved = incomeCents + expenseCents > 0;
  return (
    <div
      aria-hidden="true"
      data-testid="income-expense-bar"
      className={`flex h-2 overflow-hidden rounded-pill ${moved ? 'bg-attention' : 'bg-icon-bg'}`}
    >
      {moved && (
        <div
          className="bg-success h-full"
          style={{ width: `${incomeShare(incomeCents, expenseCents)}%` }}
        />
      )}
    </div>
  );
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
      <IncomeExpenseBar incomeCents={incomeCents} expenseCents={expenseCents} />
      <dl className="flex flex-col gap-2">
        <AmountRow label={copy.income} cents={incomeCents} valueClass="text-success" />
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
