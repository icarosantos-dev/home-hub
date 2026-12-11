/** How many months before and after the calculated one the invoice field offers (FIN-11). */
const OFFERED_MONTHS_BEFORE = 3;
const OFFERED_MONTHS_AFTER = 3;

/** Splits `YYYY-MM` into numbers. */
function parseMonth(month: string): { year: number; month: number } {
  const [year, monthNumber] = month.split('-').map(Number);
  return { year: year ?? 0, month: monthNumber ?? 0 };
}

/** Writes a year and a month (1..12) as `YYYY-MM`. */
function formatMonth(year: number, month: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
}

/** The month `count` months after `month` (negative: before), as `YYYY-MM`. */
export function shiftMonth(month: string, count: number): string {
  const { year, month: monthNumber } = parseMonth(month);
  const index = year * 12 + (monthNumber - 1) + count;
  return formatMonth(Math.floor(index / 12), (index % 12) + 1);
}

/** How many days a calendar month has (February of a leap year included). */
function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * The invoice month (`YYYY-MM`, the month it is due) a purchase falls in (docs/04 › invoice rule): before the closing
 * day it goes to the invoice that closes this month; on the closing day or after, to the next one. A closing day past
 * the end of the month counts as the last day. The invoice is due the month it closes when the due day is after the
 * closing day, otherwise the month after.
 */
export function invoiceMonthFor(purchaseDate: string, closingDay: number, dueDay: number): string {
  const purchaseMonth = purchaseDate.slice(0, 7);
  const { year, month } = parseMonth(purchaseMonth);
  const purchaseDay = Number(purchaseDate.slice(8, 10));
  const effectiveClosingDay = Math.min(closingDay, daysInMonth(year, month));
  const closingMonth =
    purchaseDay < effectiveClosingDay ? purchaseMonth : shiftMonth(purchaseMonth, 1);
  return dueDay > closingDay ? closingMonth : shiftMonth(closingMonth, 1);
}

/** The months the invoice field lists: a few around the calculated one plus the current value, oldest first. */
export function invoiceMonthOptions(calculated: string, current: string = calculated): string[] {
  const around = Array.from(
    { length: OFFERED_MONTHS_BEFORE + OFFERED_MONTHS_AFTER + 1 },
    (_, index) => shiftMonth(calculated, index - OFFERED_MONTHS_BEFORE),
  );
  return [...new Set([...around, current])].sort();
}
