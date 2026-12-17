import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { z } from 'zod';
import { STORED_TRANSACTION_KINDS } from '../../../../shared/transactions';
import { monthOf, NO_FILTERS, type StatementFilters } from '../../../../shared/statement';
import { useCurrentMonth } from './useCurrentMonth';

/** What a link to Finanças may carry to open the statement on a month, already narrowed. */
const linkStateSchema = z.object({
  statement: z.object({
    month: z.string().regex(/^\d{4}-\d{2}$/),
    filters: z.object({
      accountId: z.string(),
      cardId: z.string(),
      categoryId: z.string(),
      tagId: z.string(),
      memberId: z.string(),
      kind: z.union([z.literal(''), z.enum(STORED_TRANSACTION_KINDS)]),
      search: z.string(),
    }),
  }),
});

/** The router state of a link that opens the statement of a month with some filters on (FIN-23). */
export function statementLinkState(month: string, filters: StatementFilters) {
  return { statement: { month, filters } };
}

/**
 * The month and filters a link asked for, read once. The history entry is then emptied of them, or coming back to it
 * would put back filters the person has cleared.
 */
function useLinkRequest() {
  const location = useLocation();
  const navigate = useNavigate();
  // The router's state is kept by the browser and typed as anything, so it is checked before use.
  const [asked] = useState(() => linkStateSchema.safeParse(location.state).data?.statement);
  const pending = asked !== undefined && location.state !== null;
  useEffect(() => {
    if (pending) void navigate('.', { replace: true, state: null });
  }, [pending, navigate]);
  return asked;
}

/** What the statement is showing, and how to change it. */
export interface StatementView {
  month: string;
  currentMonth: string;
  /** Whether a link asked for this month and these filters, so the statement is what the person came to see. */
  openedFromLink: boolean;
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
  const currentMonth = useCurrentMonth(timeZone);
  const asked = useLinkRequest();
  const [chosenMonth, setChosenMonth] = useState<string | null>(() =>
    asked === undefined || asked.month === currentMonth ? null : asked.month,
  );
  const [filters, setFilters] = useState(asked?.filters ?? NO_FILTERS);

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
    openedFromLink: asked !== undefined,
    filters,
    setMonth,
    setFilters,
    showNew,
  };
}
