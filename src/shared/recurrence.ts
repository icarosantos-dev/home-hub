import { shiftMonth } from './invoice';

/** How often a chore can come back (AF-02). */
export const RECURRENCES = ['daily', 'weekly', 'monthly', 'yearly'] as const;
export type Recurrence = (typeof RECURRENCES)[number];

const DAYS_IN_A_WEEK = 7;
const MONTHS_IN_A_YEAR = 12;

/** The calendar date `days` after `date`. Counted in UTC, where every day has the same length. */
export function addDays(date: string, days: number): string {
  const moved = new Date(`${date}T00:00:00.000Z`);
  moved.setUTCDate(moved.getUTCDate() + days);
  return moved.toISOString().slice(0, 'YYYY-MM-DD'.length);
}

/** The same day `months` later, or the last day of that month when it is shorter. */
export function addMonths(date: string, months: number): string {
  const month = shiftMonth(date.slice(0, 'YYYY-MM'.length), months);
  const [year = 0, number = 0] = month.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, number, 0)).getUTCDate();
  const day = Math.min(Number(date.slice(-2)), lastDay);
  return `${month}-${String(day).padStart(2, '0')}`;
}

/** The date of the occurrence after the one due on `due`: one period later (AF-02, docs/04). */
export function nextOccurrence(due: string, recurrence: Recurrence): string {
  switch (recurrence) {
    case 'daily':
      return addDays(due, 1);
    case 'weekly':
      return addDays(due, DAYS_IN_A_WEEK);
    case 'monthly':
      return addMonths(due, 1);
    case 'yearly':
      return addMonths(due, MONTHS_IN_A_YEAR);
  }
}
