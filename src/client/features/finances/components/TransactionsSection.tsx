import { useEffect, useRef } from 'react';
import { activeAccounts } from '../../../../shared/accounts';
import { cleanName } from '../../../../shared/names';
import { tagId, tagKey } from '../../../../shared/tags';
import { formatCalendarDate } from '../../../../shared/date';
import {
  NO_FILTERS,
  passesFilters,
  monthOf,
  statementDays,
  usableFilters,
} from '../../../../shared/statement';
import type { Transaction } from '../../../../shared/transactions';
import { Fab } from '../../../components/ui/Fab';
import { ptBR } from '../../../i18n/pt-BR';
import type { TransactionDraft } from '../transactions-data';
import type { StatementView } from '../hooks/useStatementView';
import { useTransactionEditor, type EditorData } from '../hooks/useTransactionEditor';
import { StatementControls } from './StatementControls';
import { TransactionList } from './TransactionList';

interface TransactionsSectionProps extends EditorData {
  view: StatementView;
}

/** The transaction as an edit will leave it, with the ids its tag names will have. */
function afterEdit(
  transaction: Transaction,
  draft: TransactionDraft,
  householdId: string,
): Transaction {
  const { tag_names: names, kept_tag_ids: kept, ...columns } = draft;
  const named = names.map((name) => tagId(householdId, tagKey(cleanName(name))));
  return { ...transaction, ...columns, tag_ids: JSON.stringify([...named, ...kept]) };
}

/** What shows that the person has taken over the screen, so it must not be scrolled for them any more. */
const TAKE_OVER_EVENTS = ['pointerdown', 'wheel', 'keydown'] as const;

/**
 * Scrolls to the statement once it has rows, when a link brought the person here to read it (FIN-23). The blocks above
 * it load on their own and push it down, so it is kept in place until the person touches the screen.
 */
function useScrollToStatement(wanted: boolean) {
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    const element = section.current;
    // jsdom has no layout and no `scrollIntoView`.
    if (!wanted || element === null || !('scrollIntoView' in element)) return;
    element.scrollIntoView();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => element.scrollIntoView());
    observer.observe(document.body);
    /** Lets go of the scroll position. */
    const release = () => observer.disconnect();
    for (const event of TAKE_OVER_EVENTS) window.addEventListener(event, release, { once: true });
    return () => {
      release();
      for (const event of TAKE_OVER_EVENTS) window.removeEventListener(event, release);
    };
  }, [wanted]);
  return section;
}

/** The statement of a month and the form to register, edit and delete transactions, with the button to add one (FIN-02..05, FIN-09). */
export function TransactionsSection(props: TransactionsSectionProps) {
  const copy = ptBR.transactions;
  const { accounts, cards, categories, tags, transactions, me, view } = props;
  const { month, currentMonth, setMonth, setFilters } = view;
  const filters = usableFilters(view.filters, { accounts, cards, categories, tags });
  const editor = useTransactionEditor(props, showSaved);
  const days = statementDays(transactions, month, filters);
  const hasTransactions = transactions.some((each) => (each.deleted_at ?? null) === null);
  const section = useScrollToStatement(view.openedFromLink && hasTransactions);
  const monthIsEmpty = statementDays(transactions, month, NO_FILTERS).length === 0;

  /**
   * Goes to the month of what is being saved, so it is on screen. The search and the filters are turned off when they
   * would hide it.
   */
  function showSaved(draft: TransactionDraft, edited: Transaction | null) {
    if (edited === null) {
      view.showNew(draft.date);
      return;
    }
    setMonth(monthOf(draft.date));
    if (!passesFilters(afterEdit(edited, draft, me.household.id), filters)) {
      setFilters(NO_FILTERS);
    }
  }

  const hasAccount = activeAccounts(accounts).length > 0;
  return (
    <section ref={section} className="flex flex-col gap-4">
      {!hasAccount && <p className="text-muted">{copy.needAccount}</p>}
      {hasAccount && !hasTransactions && <p className="text-muted">{copy.empty}</p>}
      {hasTransactions && (
        <>
          <h3 className="font-heading text-xl font-semibold">{copy.title}</h3>
          <StatementControls
            month={month}
            currentMonth={currentMonth}
            onMonth={setMonth}
            filters={filters}
            onFilters={setFilters}
            accounts={accounts}
            cards={cards}
            categories={categories}
            tags={tags}
            members={me.members}
          />
          {days.length === 0 && (
            <p className="text-muted">
              {monthIsEmpty ? ptBR.statement.emptyMonth : ptBR.statement.noMatches}
            </p>
          )}
          {days.length > 0 && (
            <ol aria-label={copy.title} className="flex flex-col gap-5">
              {days.map((day) => (
                <li key={day.date} className="flex flex-col gap-2">
                  <h4 className="text-muted text-sm font-semibold tabular-nums">
                    {formatCalendarDate(day.date)}
                  </h4>
                  <TransactionList
                    label={formatCalendarDate(day.date)}
                    transactions={day.transactions}
                    accounts={accounts}
                    cards={cards}
                    categories={categories}
                    tags={tags}
                    differenceOf={editor.differenceOf}
                    onEdit={editor.open}
                  />
                </li>
              ))}
            </ol>
          )}
        </>
      )}
      {editor.sheets}
      {hasAccount && <Fab label={copy.newTransaction} onClick={editor.openNew} />}
    </section>
  );
}
