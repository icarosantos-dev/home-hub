import { useState, type FormEvent } from 'react';
import type { Account } from '../../../../shared/accounts';
import { activeAccounts } from '../../../../shared/accounts';
import { activeCategories, type Category, type CategoryKind } from '../../../../shared/categories';
import { activeCards, type Card } from '../../../../shared/cards';
import {
  formatInvoiceMonth,
  invoiceAfterChange,
  invoiceAfterPick,
  invoiceMonthFor,
  invoiceMonthOptions,
} from '../../../../shared/invoice';
import { IN_ONE_PAYMENT } from '../../../../shared/installments';
import { MAX_DESCRIPTION_LENGTH } from '../../../../shared/schemas/sync';
import type { Tag } from '../../../../shared/tags';
import { TRANSACTION_KINDS, type EntryKind } from '../../../../shared/transactions';
import type { MemberView } from '../../../../shared/types/me';
import { BottomSheet } from '../../../components/ui/BottomSheet';
import { ptBR } from '../../../i18n/pt-BR';
import type { InstallmentScope, TransactionDraft } from '../transactions-data';
import { InstallmentCountField, InstallmentScopeField } from './InstallmentFields';
import { readTransactionForm, type TransactionFields } from './read-transaction-form';
import { TagsField } from './TagsField';

interface TransactionFormProps {
  /** Heading and accessible name of the form. */
  title: string;
  initial: TransactionFields;
  /** Every account, card and category, so one put away that the transaction still uses can be shown. */
  accounts: readonly Account[];
  cards: readonly Card[];
  categories: readonly Category[];
  tags: readonly Tag[];
  members: readonly MemberView[];
  /** Present when the transaction being edited is an installment: it stays on a card (FIN-14). */
  installment?: { hasFollowing: boolean } | undefined;
  onSubmit: (draft: TransactionDraft, scope: InstallmentScope) => void;
  onCancel: () => void;
  /** Present when editing: the kind then stays as it was and the transaction can be deleted (FIN-05). */
  onDelete?: (scope: InstallmentScope) => void;
  /** What the two main buttons say when they are not "Salvar" and "Excluir", as when confirming a planned bill. */
  labels?: { submit: string; delete: string };
}

const FIELD_CLASS = 'bg-bg border-line min-h-12 w-full rounded-control border px-4';
const LABEL_CLASS = 'flex flex-col gap-1 text-sm font-semibold';

/** The accounts in use plus the ones already chosen, so editing an old transaction still shows its account. */
function accountOptions(accounts: readonly Account[], chosen: readonly string[]): Account[] {
  const wanted = accounts.filter(
    (account) => chosen.includes(account.id) && (account.deleted_at ?? null) === null,
  );
  return [...new Set([...activeAccounts(accounts), ...wanted])];
}

/** The categories of a kind in use plus the one already chosen. */
function categoryOptions(
  categories: readonly Category[],
  kind: CategoryKind,
  chosen: string,
): Category[] {
  const wanted = categories.filter((category) => category.id === chosen && category.kind === kind);
  return [...new Set([...activeCategories(categories, kind), ...wanted])];
}

/** The cards in use plus the one already chosen, so editing an old purchase still shows its card. */
function cardOptions(cards: readonly Card[], chosen: string): Card[] {
  const wanted = cards.filter((card) => card.id === chosen && (card.deleted_at ?? null) === null);
  return [...new Set([...activeCards(cards), ...wanted])];
}

/** The `YYYY-MM-DD` shape of a complete date; a half-typed one has no invoice yet. */
const COMPLETE_DATE = /^\d{4}-\d{2}-\d{2}$/;

interface SelectProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly { value: string; text: string }[];
  disabled?: boolean;
}

/** A labelled drop-down. */
function SelectField({ label, value, onChange, options, disabled = false }: SelectProps) {
  return (
    <label className={LABEL_CLASS}>
      {label}
      <select
        className={FIELD_CLASS}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.text}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Buttons to pick the kind of a new transaction. */
function KindButtons({
  current,
  onPick,
}: {
  current: EntryKind;
  onPick: (kind: EntryKind) => void;
}) {
  return (
    <div className="flex gap-2">
      {TRANSACTION_KINDS.map((kind) => (
        <button
          key={kind}
          type="button"
          aria-pressed={kind === current}
          className={`min-h-11 flex-1 rounded-control px-2 text-sm font-bold ${
            kind === current ? 'bg-accent text-on-accent' : 'bg-icon-bg text-accent'
          }`}
          onClick={() => onPick(kind)}
        >
          {ptBR.transactions.kinds[kind]}
        </button>
      ))}
    </div>
  );
}

interface PaymentSelectProps {
  /** `account:<id>` or `card:<id>`. */
  value: string;
  accounts: readonly { value: string; text: string }[];
  cards: readonly Card[];
  onChange: (value: string) => void;
  disabled: boolean;
}

/** The "Pago com" drop-down: the accounts, then the cards, each in its own group. */
function PaymentSelect({ value, accounts, cards, onChange, disabled }: PaymentSelectProps) {
  const copy = ptBR.transactions;
  return (
    <label className={LABEL_CLASS}>
      {copy.payWith}
      <select
        className={FIELD_CLASS}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      >
        {accounts.length > 0 && (
          <optgroup label={copy.accountsGroup}>
            {accounts.map((account) => (
              <option key={account.value} value={`account:${account.value}`}>
                {account.text}
              </option>
            ))}
          </optgroup>
        )}
        {cards.length > 0 && (
          <optgroup label={copy.cardsGroup}>
            {cards.map((card) => (
              <option key={card.id} value={`card:${card.id}`}>
                {card.name}
              </option>
            ))}
          </optgroup>
        )}
      </select>
    </label>
  );
}

/** Bottom sheet to create or edit a transaction: amount first, then the few things that vary (FIN-02..05). */
export function TransactionForm({
  title,
  initial,
  accounts,
  cards,
  categories,
  tags,
  members,
  installment,
  onSubmit,
  onCancel,
  onDelete,
  labels,
}: TransactionFormProps) {
  const copy = ptBR.transactions;
  const [fields, setFields] = useState(initial);
  const [problem, setProblem] = useState<string | null>(null);
  const [pickedScope, setScope] = useState<InstallmentScope>('this');
  // The later installments can disappear while the form is open (a sync); there is then nothing left to reach.
  const scope = installment?.hasFollowing === true ? pickedScope : 'this';
  const locked = scope === 'following';
  const invoiceDaysOf = Object.fromEntries(cards.map((card) => [card.id, card]));
  const isTransfer = fields.kind === 'transfer';
  const openingDates = Object.fromEntries(
    accounts.map((account) => [account.id, account.opening_date]),
  );
  const paymentAccountOf = Object.fromEntries(
    cards.map((card) => [card.id, card.payment_account_id]),
  );
  const chosenCard = cards.find((card) => card.id === fields.cardId) ?? null;
  const isExpense = fields.kind === 'expense';
  const cardList = cardOptions(cards, fields.cardId);
  const accountList = accountOptions(accounts, [fields.accountId, fields.toAccountId]).map(
    (account) => ({ value: account.id, text: account.name }),
  );

  /** Keeps changed fields. */
  function change(changed: Partial<TransactionFields>) {
    setFields((current) => ({ ...current, ...changed }));
  }

  /** Switches the kind; the category belongs to the kind, so it is chosen again, and a transfer gets a destination. */
  function pickKind(kind: EntryKind) {
    const other = accountList.find((account) => account.value !== fields.accountId);
    change({
      kind,
      categoryId: '',
      toAccountId: other?.value ?? fields.accountId,
      cardId: '',
      invoiceMonth: '',
      invoiceCorrected: false,
      installments: IN_ONE_PAYMENT,
    });
  }

  /** Chooses how far the edit reaches; date, card and invoice belong to one installment, so they go back to as they were. */
  function pickScope(picked: InstallmentScope) {
    setScope(picked);
    if (picked !== 'following') return;
    const { date, cardId, invoiceMonth, invoiceCorrected } = initial;
    change({ date, cardId, invoiceMonth, invoiceCorrected });
  }

  /** Chooses what the expense is paid with: an account, or a card, whose invoice is then calculated. */
  function pickPayment(value: string) {
    const [type, id = ''] = value.split(':');
    const card = type === 'card' ? (cards.find((each) => each.id === id) ?? null) : null;
    if (card === null) {
      change({
        accountId: id,
        cardId: '',
        invoiceMonth: '',
        invoiceCorrected: false,
        installments: IN_ONE_PAYMENT,
      });
      return;
    }
    const month = COMPLETE_DATE.test(fields.date)
      ? invoiceAfterChange(card, fields.date, { month: null, corrected: false }, true).month
      : null;
    change({ cardId: id, invoiceMonth: month ?? '', invoiceCorrected: false });
  }

  /** Changes the date; a card purchase follows it to its invoice unless a person picked the month. */
  function pickDate(date: string) {
    if (chosenCard === null || !COMPLETE_DATE.test(date)) {
      change({ date });
      return;
    }
    const choice = invoiceAfterChange(
      chosenCard,
      date,
      { month: fields.invoiceMonth, corrected: fields.invoiceCorrected },
      false,
    );
    change({ date, invoiceMonth: choice.month ?? '', invoiceCorrected: choice.corrected });
  }

  /** Picks the invoice month by hand; it counts as a correction unless it is the calculated one. */
  function pickInvoice(month: string) {
    if (chosenCard === null) return;
    const choice = invoiceAfterPick(chosenCard, fields.date, month);
    change({ invoiceMonth: month, invoiceCorrected: choice.corrected });
  }

  /** Saves the form when every field is valid, else says what is wrong. */
  function submit(event: FormEvent) {
    event.preventDefault();
    const reading = readTransactionForm(fields, { openingDates, paymentAccountOf, invoiceDaysOf });
    if (reading.ok) onSubmit(reading.draft, scope);
    else setProblem(reading.message);
  }

  return (
    <BottomSheet title={title} onSubmit={submit}>
      {onDelete === undefined && <KindButtons current={fields.kind} onPick={pickKind} />}
      <label className={LABEL_CLASS}>
        {copy.amount}
        <input
          className={`${FIELD_CLASS} text-xl font-bold tabular-nums`}
          inputMode="decimal"
          autoComplete="off"
          autoFocus
          placeholder="0,00"
          value={fields.amount}
          onChange={(event) => change({ amount: event.target.value })}
        />
      </label>
      {isExpense ? (
        <PaymentSelect
          value={fields.cardId === '' ? `account:${fields.accountId}` : `card:${fields.cardId}`}
          accounts={installment === undefined ? accountList : []}
          cards={cardList}
          disabled={locked}
          onChange={pickPayment}
        />
      ) : (
        <SelectField
          label={isTransfer ? copy.fromAccount : copy.account}
          value={fields.accountId}
          options={accountList}
          onChange={(accountId) => change({ accountId })}
        />
      )}
      {chosenCard !== null && isExpense && COMPLETE_DATE.test(fields.date) && (
        <SelectField
          label={copy.invoice}
          value={fields.invoiceMonth}
          disabled={locked}
          options={invoiceMonthOptions(
            invoiceMonthFor(fields.date, chosenCard.closing_day, chosenCard.due_day),
            fields.invoiceMonth,
          ).map((month) => ({ value: month, text: formatInvoiceMonth(month) }))}
          onChange={pickInvoice}
        />
      )}
      {chosenCard !== null && isExpense && onDelete === undefined && (
        <InstallmentCountField
          count={fields.installments}
          amount={fields.amount}
          onChange={(installments) => change({ installments })}
        />
      )}
      {isTransfer ? (
        <SelectField
          label={copy.toAccount}
          value={fields.toAccountId}
          options={accountList}
          onChange={(toAccountId) => change({ toAccountId })}
        />
      ) : (
        <SelectField
          label={copy.category}
          value={fields.categoryId}
          options={[
            { value: '', text: copy.chooseCategory },
            ...categoryOptions(categories, fields.kind as CategoryKind, fields.categoryId).map(
              (category) => ({ value: category.id, text: category.name }),
            ),
          ]}
          onChange={(categoryId) => change({ categoryId })}
        />
      )}
      <label className={LABEL_CLASS}>
        {copy.date}
        <input
          type="date"
          className={FIELD_CLASS}
          value={fields.date}
          disabled={locked}
          onChange={(event) => pickDate(event.target.value)}
        />
      </label>
      <SelectField
        label={copy.member[fields.kind]}
        value={fields.memberId}
        options={members.map((member) => ({ value: member.id, text: member.displayName }))}
        onChange={(memberId) => change({ memberId })}
      />
      <label className={LABEL_CLASS}>
        {copy.description}
        <input
          className={FIELD_CLASS}
          autoComplete="off"
          maxLength={MAX_DESCRIPTION_LENGTH}
          value={fields.description}
          onChange={(event) => change({ description: event.target.value })}
        />
      </label>
      <TagsField
        names={fields.tagNames}
        typed={fields.tagTyped}
        tags={tags}
        onChange={(edit) =>
          change({
            tagNames: edit.names ?? fields.tagNames,
            tagTyped: edit.typed ?? fields.tagTyped,
          })
        }
      />
      {installment?.hasFollowing === true && (
        <InstallmentScopeField scope={scope} onChange={pickScope} />
      )}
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
          {labels?.submit ?? copy.save}
        </button>
        <button type="button" className="text-accent min-h-12 px-4 font-bold" onClick={onCancel}>
          {copy.cancel}
        </button>
        {onDelete !== undefined && (
          <button
            type="button"
            className="text-attention ml-auto min-h-12 px-4 font-bold"
            onClick={() => onDelete(scope)}
          >
            {labels?.delete ?? copy.delete}
          </button>
        )}
      </div>
    </BottomSheet>
  );
}
