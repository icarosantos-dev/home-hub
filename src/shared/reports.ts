import { countsInMonth, monthSummary, type MonthSummary } from './month-summary';
import { shiftMonth } from './invoice';
import { monthOf } from './statement';
import { parseTagIds, visibleTags, type Tag } from './tags';
import type { Transaction } from './transactions';

/** How many calendar months the evolution shows, the current one included (FIN-24). */
const EVOLUTION_MONTHS = 12;

/** What was spent in one category. A null id gathers the expenses that have none. */
export interface CategoryTotal {
  categoryId: string | null;
  cents: number;
}

/** What was spent with one tag. */
export interface TagTotal {
  tagId: string;
  cents: number;
}

/** One month of the evolution. */
export interface MonthEvolution extends MonthSummary {
  month: string;
}

/** A range of whole calendar months, both ends included, each as `YYYY-MM`. */
export interface MonthRange {
  from: string;
  to: string;
}

/** Sums amounts by key and orders them, the largest first and ties by key, so the order never depends on the input. */
function ranked<Key extends string | null>(
  entries: readonly (readonly [Key, number])[],
): { key: Key; cents: number }[] {
  const sums = new Map<Key, number>();
  for (const [key, cents] of entries) sums.set(key, (sums.get(key) ?? 0) + cents);
  return [...sums]
    .map(([key, cents]) => ({ key, cents }))
    .sort((a, b) => b.cents - a.cents || String(a.key).localeCompare(String(b.key)));
}

/**
 * What was spent in each category in a month (FIN-23). It counts what the month summary counts, so the rows add up to
 * its expenses.
 */
export function categoryTotals(
  transactions: readonly Transaction[],
  month: string,
): CategoryTotal[] {
  const expenses = transactions.filter(
    (each) => each.kind === 'expense' && countsInMonth(each, month),
  );
  return ranked(expenses.map((each) => [each.category_id ?? null, each.amount_cents] as const)).map(
    ({ key, cents }) => ({ categoryId: key, cents }),
  );
}

/**
 * Income, expenses and result of the twelve calendar months ending in `lastMonth`, oldest first (FIN-24). With a
 * category, only what is in that category counts.
 */
export function monthlyEvolution(
  transactions: readonly Transaction[],
  lastMonth: string,
  categoryId: string | null = null,
): MonthEvolution[] {
  const counted =
    categoryId === null
      ? transactions
      : transactions.filter((each) => each.category_id === categoryId);
  return Array.from({ length: EVOLUTION_MONTHS }, (_unused, index) => {
    const month = shiftMonth(lastMonth, index + 1 - EVOLUTION_MONTHS);
    return { month, ...monthSummary(counted, month) };
  });
}

/**
 * What was spent with each tag in a range of months (FIN-25). An expense with two tags counts under both, so the rows
 * do not add up to the spending of the period. Archived, deleted and unknown tags are ignored (docs/04).
 */
export function tagTotals(
  transactions: readonly Transaction[],
  tags: readonly Tag[],
  range: MonthRange,
): TagTotal[] {
  const entries = transactions
    .filter((each) => each.kind === 'expense' && countsInMonth(each, monthOf(each.date)))
    .filter((each) => monthOf(each.date) >= range.from && monthOf(each.date) <= range.to)
    .flatMap((each) => {
      const cited = [...new Set(parseTagIds(each.tag_ids ?? '[]'))];
      return visibleTags(cited, tags).map((tag) => [tag.id, each.amount_cents] as const);
    });
  return ranked(entries).map(({ key, cents }) => ({ tagId: key, cents }));
}
