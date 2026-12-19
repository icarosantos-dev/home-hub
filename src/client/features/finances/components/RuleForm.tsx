import { useState, type FormEvent, type ReactNode } from 'react';
import { activeAccounts, type Account } from '../../../../shared/accounts';
import { activeCards, type Card } from '../../../../shared/cards';
import { activeCategories, type Category } from '../../../../shared/categories';
import { FREQUENCIES, type Frequency } from '../../../../shared/recurring';
import { MAX_DESCRIPTION_LENGTH } from '../../../../shared/schemas/sync';
import type { MemberView } from '../../../../shared/types/me';
import { BottomSheet } from '../../../components/ui/BottomSheet';
import { ptBR } from '../../../i18n/pt-BR';
import type { RuleDraft } from '../recurring-data';
import { readRuleForm, type RuleFields } from './read-rule-form';

interface RuleFormProps {
  /** Heading and accessible name of the form. */
  title: string;
  initial: RuleFields;
  accounts: readonly Account[];
  cards: readonly Card[];
  categories: readonly Category[];
  members: readonly MemberView[];
  /** The oldest start date accepted, so a mistyped year does not create years of overdue bills. */
  earliestStart: string;
  onSubmit: (draft: RuleDraft) => void;
  onCancel: () => void;
  /** Present when editing: the kind then stays as it was, and the rule can be paused or resumed, and deleted. */
  editing?: {
    paused: boolean;
    /** True for a paused rule whose end has passed: it needs a new end before it can be resumed. */
    ended: boolean;
    onTogglePause: () => void;
    onDelete: () => void;
  };
}

const FIELD_CLASS = 'bg-bg border-line min-h-12 w-full rounded-control border px-4';
const LABEL_CLASS = 'flex flex-col gap-1 text-sm font-semibold';
const KINDS = ['expense', 'income'] as const;
const MONTHS_IN_A_YEAR = 12;

/** A labelled drop-down. */
function SelectField({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <label className={LABEL_CLASS}>
      {label}
      <select
        className={FIELD_CLASS}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {children}
      </select>
    </label>
  );
}

/** Records that have an id and a name, as options of a drop-down. */
function options(records: readonly { id: string; name: string }[], prefix = '') {
  return records.map((record) => (
    <option key={record.id} value={`${prefix}${record.id}`}>
      {record.name}
    </option>
  ));
}

/** The records in use plus the one already chosen, so editing a rule still shows what was put away since. */
function withChosen<T extends { id: string }>(
  inUse: readonly T[],
  all: readonly T[],
  chosenId: string,
): T[] {
  return [...new Set([...inUse, ...all.filter((record) => record.id === chosenId)])];
}

/** Buttons to pick whether a new rule is an expense or an income. */
function KindButtons({
  current,
  onPick,
}: {
  current: RuleFields['kind'];
  onPick: (kind: RuleFields['kind']) => void;
}) {
  return (
    <div className="flex gap-2">
      {KINDS.map((kind) => (
        <button
          key={kind}
          type="button"
          aria-pressed={kind === current}
          className={`min-h-11 flex-1 rounded-control px-2 text-sm font-bold ${
            kind === current ? 'bg-accent text-on-accent' : 'bg-icon-bg text-accent'
          }`}
          onClick={() => onPick(kind)}
        >
          {ptBR.recurring.kinds[kind]}
        </button>
      ))}
    </div>
  );
}

/** Pause or resume, and delete in two taps: the second one confirms, since a deleted rule cannot come back. */
function EditingActions({ editing }: { editing: NonNullable<RuleFormProps['editing']> }) {
  const copy = ptBR.recurring;
  const [asking, setAsking] = useState(false);
  return (
    <div className="flex flex-col items-start gap-1">
      <div className="flex w-full flex-wrap items-center gap-3">
        {!editing.ended && (
          <button
            type="button"
            className="text-accent min-h-12 px-2 font-bold"
            onClick={editing.onTogglePause}
          >
            {editing.paused ? copy.resume : copy.pause}
          </button>
        )}
        <button
          type="button"
          className="text-attention ml-auto min-h-12 px-2 font-bold"
          onClick={asking ? editing.onDelete : () => setAsking(true)}
        >
          {asking ? copy.confirmDelete : copy.delete}
        </button>
      </div>
      {editing.ended && <p className="text-sm">{copy.endedHint}</p>}
      {asking && <p className="text-sm">{copy.deleteHint}</p>}
    </div>
  );
}

interface FieldsProps {
  fields: RuleFields;
  change: (changed: Partial<RuleFields>) => void;
}

/** When the rule falls: how often, on which day (and month, if yearly), from when and until when. */
function ScheduleFields({ fields, change }: FieldsProps) {
  const copy = ptBR.recurring;
  return (
    <>
      <SelectField
        label={copy.frequency}
        value={fields.frequency}
        onChange={(frequency) => change({ frequency: frequency as Frequency })}
      >
        {FREQUENCIES.map((frequency) => (
          <option key={frequency} value={frequency}>
            {copy.frequencies[frequency]}
          </option>
        ))}
      </SelectField>
      <div className="flex gap-3">
        <label className={`${LABEL_CLASS} flex-1`}>
          {copy.day}
          <input
            className={`${FIELD_CLASS} tabular-nums`}
            inputMode="numeric"
            maxLength={2}
            autoComplete="off"
            value={fields.day}
            onChange={(event) => change({ day: event.target.value })}
          />
        </label>
        {fields.frequency === 'yearly' && (
          <div className="flex-1">
            <SelectField
              label={copy.month}
              value={String(fields.month)}
              onChange={(month) => change({ month: Number(month) })}
            >
              {Array.from({ length: MONTHS_IN_A_YEAR }, (_, index) => (
                <option key={index} value={index + 1}>
                  {copy.months[index]}
                </option>
              ))}
            </SelectField>
          </div>
        )}
      </div>
      <label className={LABEL_CLASS}>
        {copy.startDate}
        <input
          type="date"
          className={FIELD_CLASS}
          value={fields.startDate}
          onChange={(event) => change({ startDate: event.target.value })}
        />
      </label>
      <label className={LABEL_CLASS}>
        {copy.endDate}
        <input
          type="date"
          className={FIELD_CLASS}
          value={fields.endDate}
          onChange={(event) => change({ endDate: event.target.value })}
        />
      </label>
    </>
  );
}

/** Bottom sheet to create or edit a fixed expense or income (FIN-16). */
export function RuleForm(props: RuleFormProps) {
  const { title, initial, accounts, cards, categories, members, editing } = props;
  const copy = ptBR.recurring;
  const [fields, setFields] = useState(initial);
  const [problem, setProblem] = useState<string | null>(null);
  const isExpense = fields.kind === 'expense';
  const accountList = withChosen(activeAccounts(accounts), accounts, fields.accountId);
  const cardList = isExpense ? withChosen(activeCards(cards), cards, fields.cardId) : [];
  const categoryList = withChosen(
    activeCategories(categories, fields.kind),
    categories.filter((category) => category.kind === fields.kind),
    fields.categoryId,
  );

  /** Keeps changed fields. */
  function change(changed: Partial<RuleFields>) {
    setFields((current) => ({ ...current, ...changed }));
  }

  /** Chooses what the rule is paid with or received in: an account, or a card. */
  function pickPayment(value: string) {
    const [type, id = ''] = value.split(':');
    change(type === 'card' ? { cardId: id } : { accountId: id, cardId: '' });
  }

  /** Saves the form when every field is valid, else says what is wrong. */
  function submit(event: FormEvent) {
    event.preventDefault();
    const paymentAccountOf = Object.fromEntries(
      cards.map((card) => [card.id, card.payment_account_id]),
    );
    const reading = readRuleForm(fields, paymentAccountOf, props.earliestStart);
    if (reading.ok) props.onSubmit(reading.draft);
    else setProblem(reading.message);
  }

  return (
    <BottomSheet title={title} onSubmit={submit}>
      {editing === undefined && (
        <KindButtons
          current={fields.kind}
          onPick={(kind) => change({ kind, categoryId: '', cardId: '' })}
        />
      )}
      <label className={LABEL_CLASS}>
        {copy.description}
        <input
          className={FIELD_CLASS}
          autoComplete="off"
          autoFocus
          maxLength={MAX_DESCRIPTION_LENGTH}
          placeholder={copy.descriptionPlaceholder}
          value={fields.description}
          onChange={(event) => change({ description: event.target.value })}
        />
      </label>
      <label className={LABEL_CLASS}>
        {copy.amount}
        <input
          className={`${FIELD_CLASS} tabular-nums`}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0,00"
          value={fields.amount}
          onChange={(event) => change({ amount: event.target.value })}
        />
      </label>
      <SelectField
        label={isExpense ? copy.payWith : copy.receiveIn}
        value={fields.cardId === '' ? `account:${fields.accountId}` : `card:${fields.cardId}`}
        onChange={pickPayment}
      >
        <optgroup label={ptBR.transactions.accountsGroup}>
          {options(accountList, 'account:')}
        </optgroup>
        {cardList.length > 0 && (
          <optgroup label={ptBR.transactions.cardsGroup}>{options(cardList, 'card:')}</optgroup>
        )}
      </SelectField>
      <SelectField
        label={copy.category}
        value={fields.categoryId}
        onChange={(categoryId) => change({ categoryId })}
      >
        <option value="">{ptBR.transactions.chooseCategory}</option>
        {options(categoryList)}
      </SelectField>
      <ScheduleFields fields={fields} change={change} />
      <SelectField
        label={ptBR.transactions.member[fields.kind]}
        value={fields.memberId}
        onChange={(memberId) => change({ memberId })}
      >
        {members.map((member) => (
          <option key={member.id} value={member.id}>
            {member.displayName}
          </option>
        ))}
      </SelectField>
      {problem !== null && (
        <p role="alert" className="text-attention text-sm font-semibold">
          {problem}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          className="bg-accent text-on-accent min-h-12 rounded-control px-6 font-bold"
        >
          {copy.save}
        </button>
        <button
          type="button"
          className="text-accent min-h-12 px-4 font-bold"
          onClick={props.onCancel}
        >
          {copy.cancel}
        </button>
      </div>
      {editing !== undefined && <EditingActions editing={editing} />}
    </BottomSheet>
  );
}
