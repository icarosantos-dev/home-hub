import { useState } from 'react';
import { todayInTimeZone } from '../../../../shared/date';
import { monthOf, NO_FILTERS, type StatementFilters } from '../../../../shared/statement';

/** What the statement is showing, and how to change it. */
export interface StatementView {
  month: string;
  currentMonth: string;
  filters: StatementFilters;
  setMonth: (month: string) => void;
  setFilters: (filters: StatementFilters) => void;
  /** Goes to the month of a transaction just created, with nothing on that could hide it. */
  showNew: (date: string) => void;
}

/**
 * The month and filters of the statement (FIN-09). They live above the sections because a payment or an adjustment is
 * saved outside the statement and still has to show up in it. Until another month is chosen it follows the calendar,
 * so an app left open over the turn of the month does not stay on the old one.
 */
export function useStatementView(timeZone: string): StatementView {
  const currentMonth = monthOf(todayInTimeZone(new Date(), timeZone));
  const [chosenMonth, setChosenMonth] = useState<string | null>(null);
  const [filters, setFilters] = useState(NO_FILTERS);

  /** Shows a month; choosing the current one goes back to following the calendar. */
  function setMonth(month: string) {
    setChosenMonth(month === currentMonth ? null : month);
  }

  /** See `StatementView.showNew`. */
  function showNew(date: string) {
    setMonth(monthOf(date));
    setFilters(NO_FILTERS);
  }

  return {
    month: chosenMonth ?? currentMonth,
    currentMonth,
    filters,
    setMonth,
    setFilters,
    showNew,
  };
}
