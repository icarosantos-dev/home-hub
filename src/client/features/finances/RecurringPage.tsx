import { useState } from 'react';
import { activeAccounts, type Account } from '../../../shared/accounts';
import type { Card } from '../../../shared/cards';
import type { Category } from '../../../shared/categories';
import { formatCalendarDate, todayInTimeZone } from '../../../shared/date';
import { formatCents, formatCentsForInput } from '../../../shared/money';
import { addMonths } from '../../../shared/recurrence';
import { nextOccurrenceDate, type RecurringRule } from '../../../shared/recurring';
import type { MeResponse } from '../../../shared/types/me';
import { Fab } from '../../components/ui/Fab';
import { ptBR } from '../../i18n/pt-BR';
import { useAuth } from '../auth/AuthProvider';
import type { RuleFields } from './components/read-rule-form';
import { RuleForm } from './components/RuleForm';
import { useAccounts } from './hooks/useAccounts';
import { useCards } from './hooks/useCards';
import { useCategories } from './hooks/useCategories';
import { useRules } from './hooks/useRules';
import {
  createRule,
  editRule,
  pauseRule,
  removeRule,
  resumeRule,
  type RuleDraft,
} from './recurring-data';

/** How far back a rule may start: a year of bills still to pay is plausible, more is almost always a mistyped year. */
const MAX_MONTHS_BACK = 12;

type Editing = { kind: 'new' } | { kind: 'edit'; rule: RecurringRule } | null;

/** What the form of a new rule starts with: a monthly expense from today on, by the signed-in member. */
function newRuleFields(today: string, accountId: string, memberId: string): RuleFields {
  return {
    kind: 'expense',
    description: '',
    amount: '',
    accountId,
    cardId: '',
    categoryId: '',
    memberId,
    frequency: 'monthly',
    day: String(Number(today.slice(-2))),
    month: Number(today.slice(5, 7)),
    startDate: today,
    endDate: '',
  };
}

/** What the form of an existing rule starts with. */
function ruleFields(rule: RecurringRule, today: string): RuleFields {
  return {
    kind: rule.kind,
    description: rule.description,
    amount: formatCentsForInput(rule.amount_cents),
    accountId: rule.account_id,
    cardId: rule.card_id ?? '',
    categoryId: rule.category_id,
    memberId: rule.member_id,
    frequency: rule.frequency,
    day: String(rule.day_of_month),
    month: rule.month_of_year ?? Number(today.slice(5, 7)),
    startDate: rule.start_date,
    endDate: rule.end_date ?? '',
  };
}

/** When a rule comes next, in words: the date, that it is paused, or that it has ended. */
function scheduleText(rule: RecurringRule, today: string): string {
  const copy = ptBR.recurring;
  if (rule.active === 0) return copy.paused;
  const next = nextOccurrenceDate(rule, today);
  return next === null ? copy.ended : copy.next(formatCalendarDate(next));
}

/** One rule of the list; a tap opens the edit form. */
function RuleRow({
  rule,
  today,
  onEdit,
}: {
  rule: RecurringRule;
  today: string;
  onEdit: () => void;
}) {
  const copy = ptBR.recurring;
  return (
    <li className="bg-surface shadow-card rounded-card">
      <button
        type="button"
        aria-label={copy.editRule(rule.description)}
        className="flex min-h-16 w-full flex-col justify-center gap-1 px-4 py-3 text-left"
        onClick={onEdit}
      >
        <span className="flex w-full items-baseline justify-between gap-3">
          <span className="font-heading min-w-0 text-lg font-semibold break-words">
            {rule.description}
          </span>
          <span className="shrink-0 font-bold tabular-nums">{formatCents(rule.amount_cents)}</span>
        </span>
        <span className="text-sm">
          {copy.kindOf[rule.kind]} · {copy.frequencies[rule.frequency]} ·{' '}
          {scheduleText(rule, today)}
        </span>
      </button>
    </li>
  );
}

/** What the form offers to choose from. */
interface Choices {
  accounts: readonly Account[];
  cards: readonly Card[];
  categories: readonly Category[];
}

/** The form that is open, wired to the local writes. */
function OpenForm({
  editing,
  choices,
  today,
  me,
  close,
}: {
  editing: NonNullable<Editing>;
  choices: Choices;
  today: string;
  me: MeResponse;
  close: () => void;
}) {
  const copy = ptBR.recurring;
  const { accounts, cards, categories } = choices;
  const oldestNewStart = addMonths(today, -MAX_MONTHS_BACK);
  const shared = { accounts, cards, categories, members: me.members, onCancel: close };

  /** Closes the form and runs the local write it asked for. */
  function closeAnd(write: (now: Date) => Promise<unknown>) {
    close();
    void write(new Date());
  }

  if (editing.kind === 'new') {
    const firstAccount = activeAccounts(accounts)[0]?.id ?? '';
    return (
      <RuleForm
        {...shared}
        title={copy.newRule}
        earliestStart={oldestNewStart}
        initial={newRuleFields(today, firstAccount, me.user.id)}
        onSubmit={(draft: RuleDraft) => closeAnd((now) => createRule(draft, now))}
      />
    );
  }
  const { rule } = editing;
  const paused = rule.active === 0;
  return (
    <RuleForm
      {...shared}
      title={copy.editTitle}
      // A rule that has been running for years keeps the start it has.
      earliestStart={rule.start_date < oldestNewStart ? rule.start_date : oldestNewStart}
      initial={ruleFields(rule, today)}
      onSubmit={(draft) => closeAnd((now) => editRule(rule.id, draft, now))}
      editing={{
        paused,
        ended: paused && rule.end_date !== null && rule.end_date < today,
        onTogglePause: () =>
          closeAnd((now) =>
            paused ? resumeRule(rule.id, me.household.timezone, now) : pauseRule(rule.id, now),
          ),
        onDelete: () => closeAnd((now) => removeRule(rule.id, now)),
      }}
    />
  );
}

/** Recorrentes, once the session is known: the fixed expenses and incomes, with create, edit, pause and delete (FIN-16). */
function RecurringScreen({ me }: { me: MeResponse }) {
  const copy = ptBR.recurring;
  const rules = useRules();
  const accounts = useAccounts();
  const cards = useCards();
  const categories = useCategories();
  const [editing, setEditing] = useState<Editing>(null);
  const today = todayInTimeZone(new Date(), me.household.timezone);

  return (
    // The extra bottom space lets the last row scroll clear of the floating button.
    <main className="flex flex-col gap-4 pb-20">
      <h2 className="font-heading text-2xl font-semibold">{copy.title}</h2>
      {rules?.length === 0 && <p>{copy.empty}</p>}
      <ul aria-label={copy.title} className="flex flex-col gap-3">
        {(rules ?? []).map((rule) => (
          <RuleRow
            key={rule.id}
            rule={rule}
            today={today}
            onEdit={() => setEditing({ kind: 'edit', rule })}
          />
        ))}
      </ul>
      {accounts !== undefined && activeAccounts(accounts).length === 0 && (
        <p className="text-muted">{ptBR.transactions.needAccount}</p>
      )}
      {/* The form takes its first values from these, the account included, so it waits until there are some. */}
      {accounts !== undefined && cards !== undefined && categories !== undefined && (
        <>
          {editing !== null && (
            <OpenForm
              editing={editing}
              choices={{ accounts, cards, categories }}
              today={today}
              me={me}
              close={() => setEditing(null)}
            />
          )}
          {activeAccounts(accounts).length > 0 && (
            <Fab label={copy.newRule} onClick={() => setEditing({ kind: 'new' })} />
          )}
        </>
      )}
    </main>
  );
}

/** The Recorrentes route, shown only to a signed-in member. */
export function RecurringPage() {
  const { state } = useAuth();
  if (state.status !== 'authenticated') return null;
  return <RecurringScreen me={state.me} />;
}
