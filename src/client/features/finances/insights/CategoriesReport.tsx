import type { ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import type { Category } from '../../../../shared/categories';
import { shiftMonth } from '../../../../shared/invoice';
import { formatCents } from '../../../../shared/money';
import { categoryTotals, type CategoryTotal } from '../../../../shared/reports';
import { NO_FILTERS } from '../../../../shared/statement';
import type { Transaction } from '../../../../shared/transactions';
import { useFirstSyncDone } from '../../../hooks/useFirstSyncDone';
import { ptBR } from '../../../i18n/pt-BR';
import { useCategories } from '../hooks/useCategories';
import { useCurrentMonth } from '../hooks/useCurrentMonth';
import { statementLinkState } from '../hooks/useStatementView';
import { useTransactions } from '../hooks/useTransactions';
import { Bar } from './Bar';

const ARROW_CLASS =
  'flex size-12 items-center justify-center text-2xl font-bold text-accent disabled:opacity-30';
const ROW_CLASS =
  'bg-surface shadow-card rounded-card flex min-h-16 w-full flex-col justify-center gap-2 px-5 py-3';

/** The query parameter that holds the month being read, so it is still there after going back to the report. */
const MONTH_PARAM = 'mes';
const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

/**
 * The month being read and how to change it. It lives in the address, and only while it is not the current one, so a
 * report left open follows the calendar.
 */
function useReportMonth(currentMonth: string): [string, (month: string) => void] {
  const [params, setParams] = useSearchParams();
  const asked = params.get(MONTH_PARAM) ?? '';
  const month = MONTH_PATTERN.test(asked) && asked < currentMonth ? asked : currentMonth;
  /** Puts the month in the address, in place: the arrows are not steps to go back through. */
  const setMonth = (chosen: string) =>
    setParams(chosen === currentMonth ? {} : { [MONTH_PARAM]: chosen }, { replace: true });
  return [month, setMonth];
}

/** The transactions with the category cleared where this device does not know it, so those share one row. */
function withKnownCategories(
  transactions: readonly Transaction[],
  categories: readonly Category[],
): Transaction[] {
  const known = new Set(categories.map((category) => category.id));
  return transactions.map((each) =>
    known.has(each.category_id ?? '') ? each : { ...each, category_id: null },
  );
}

/** One category with what was spent in it; a tap opens those expenses in the statement. */
function CategoryRow({
  total,
  name,
  month,
  maxCents,
}: {
  total: CategoryTotal;
  name: string;
  month: string;
  maxCents: number;
}) {
  const content: ReactNode = (
    <>
      <span className="flex items-baseline justify-between gap-3">
        <span className="font-heading min-w-0 font-semibold break-words">{name}</span>
        <span className="shrink-0 font-bold tabular-nums">{formatCents(total.cents)}</span>
      </span>
      <Bar cents={total.cents} maxCents={maxCents} fillClass="fill-accent" />
    </>
  );
  const { categoryId } = total;
  if (categoryId === null) return <li className={ROW_CLASS}>{content}</li>;
  const filters = { ...NO_FILTERS, kind: 'expense' as const, categoryId };
  return (
    <li>
      <Link to="/financas" state={statementLinkState(month, filters)} className={ROW_CLASS}>
        {content}
      </Link>
    </li>
  );
}

/** The month being read, with the way to the ones before it; there is nothing to report after the current one. */
function MonthPicker({
  month,
  currentMonth,
  onMonth,
}: {
  month: string;
  currentMonth: string;
  onMonth: (month: string) => void;
}) {
  const copy = ptBR.statement;
  return (
    <div className="flex items-center justify-between">
      <button
        type="button"
        className={ARROW_CLASS}
        aria-label={copy.previousMonth}
        onClick={() => onMonth(shiftMonth(month, -1))}
      >
        ‹
      </button>
      <span className="font-heading text-lg font-semibold">{ptBR.reports.monthName(month)}</span>
      <button
        type="button"
        className={ARROW_CLASS}
        aria-label={copy.nextMonth}
        disabled={month >= currentMonth}
        onClick={() => onMonth(shiftMonth(month, 1))}
      >
        ›
      </button>
    </div>
  );
}

/** What was spent in each category in a month, as bars with their amounts (FIN-23). */
export function CategoriesReport({ timeZone }: { timeZone: string }) {
  const copy = ptBR.reports.categories;
  const transactions = useTransactions();
  const categories = useCategories();
  const synced = useFirstSyncDone();
  const currentMonth = useCurrentMonth(timeZone);
  const [month, setMonth] = useReportMonth(currentMonth);
  if (transactions === undefined || categories === undefined) return null;
  const totals = categoryTotals(withKnownCategories(transactions, categories), month);
  const maxCents = totals[0]?.cents ?? 0;
  /** The name of a category, or what the row without one is called. */
  const nameOf = (id: string | null) =>
    categories.find((category) => category.id === id)?.name ?? copy.none;
  return (
    <section className="flex flex-col gap-3">
      <MonthPicker month={month} currentMonth={currentMonth} onMonth={setMonth} />
      {totals.length === 0 && synced && <p className="text-muted">{copy.empty}</p>}
      {totals.length > 0 && (
        <ul aria-label={copy.title} className="flex flex-col gap-3">
          {totals.map((total) => (
            <CategoryRow
              key={total.categoryId ?? 'none'}
              total={total}
              name={nameOf(total.categoryId)}
              month={month}
              maxCents={maxCents}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
