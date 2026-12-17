import { z } from 'zod';
import { formatCalendarDate } from '../../../../shared/date';
import {
  IN_ONE_PAYMENT,
  installmentPlan,
  type InstallmentPart,
} from '../../../../shared/installments';
import type { InvoiceDays } from '../../../../shared/invoice';
import { MAX_AMOUNT_CENTS, parseCents } from '../../../../shared/money';
import {
  descriptionSchema,
  MAX_INVOICE_MONTH,
  MAX_TRANSACTION_DATE,
} from '../../../../shared/schemas/sync';
import type { EntryKind } from '../../../../shared/transactions';
import { cleanName } from '../../../../shared/names';
import { addTagName } from '../../../../shared/tags';
import { ptBR } from '../../../i18n/pt-BR';
import type { TransactionDraft } from '../transactions-data';

/** The fields of the transaction form as typed or chosen. */
export interface TransactionFields {
  kind: EntryKind;
  amount: string;
  date: string;
  /** The account of the movement; for a card purchase it is only the account offered if the card is dropped. */
  accountId: string;
  /** The card an expense was paid with, empty when it was paid from the account. */
  cardId: string;
  /** The invoice of a card purchase, empty without a card. */
  invoiceMonth: string;
  /** Whether a person picked the invoice month instead of the calculation. */
  invoiceCorrected: boolean;
  /** In how many parts a new card purchase is split; 1 is a purchase in one payment. */
  installments: number;
  toAccountId: string;
  categoryId: string;
  memberId: string;
  description: string;
  /** The names of the tags chosen. */
  tagNames: string[];
  /** What is typed in the tags field and not yet added; it is added on save. */
  tagTyped: string;
  /** Ids of tags the transaction cites that are not shown (archived or unknown); they are kept on save. */
  hiddenTagIds: string[];
}

export type TransactionReading =
  { ok: true; draft: TransactionDraft } | { ok: false; message: string };

/** The text that says why a typed tag was refused. */
const TAG_REFUSAL_COPY = { too_long: 'tooLong', too_many: 'tooMany', invalid: 'invalid' } as const;

/** The amount in cents, or null when it is not above zero, above the limit, or not a number. */
function readAmount(text: string): number | null {
  const cents = parseCents(text);
  return cents !== null && cents > 0 && cents <= MAX_AMOUNT_CENTS ? cents : null;
}

/** What the form needs to know about accounts and cards to check and complete what was typed. */
export interface TransactionContext {
  /** The day each account was opened. */
  openingDates: Readonly<Record<string, string>>;
  /** The account each card is paid from, kept on a card purchase. */
  paymentAccountOf: Readonly<Record<string, string>>;
  /** The closing and due days of each card, to date the invoices of a purchase in installments. */
  invoiceDaysOf: Readonly<Record<string, InvoiceDays>>;
}

/** Whether a cleaned description can be saved: none at all, or one the server accepts (SEG-02). */
function isAcceptableDescription(description: string): boolean {
  return description === '' || descriptionSchema.safeParse(description).success;
}

type InstallmentReading =
  { ok: true; parts: InstallmentPart[] | null } | { ok: false; message: string };

/** The installments of what was typed, null for a purchase in one payment, or why it cannot be split (FIN-14). */
function readInstallments(
  fields: TransactionFields,
  totalCents: number,
  context: TransactionContext,
): InstallmentReading {
  const card = context.invoiceDaysOf[fields.cardId];
  const split = fields.kind === 'expense' && fields.installments > IN_ONE_PAYMENT;
  if (!split || card === undefined) return { ok: true, parts: null };
  if (totalCents < fields.installments) return { ok: false, message: ptBR.installments.tooSmall };
  const parts = installmentPlan(
    {
      totalCents,
      count: fields.installments,
      date: fields.date,
      invoiceMonth: fields.invoiceMonth,
    },
    card,
  );
  const last = parts.at(-1);
  const fits =
    last !== undefined &&
    last.date <= MAX_TRANSACTION_DATE &&
    last.invoice_month <= MAX_INVOICE_MONTH;
  return fits ? { ok: true, parts } : { ok: false, message: ptBR.transactions.invalidDate };
}

/** The day the first of the accounts used was opened, when the date is before it; else undefined. A card purchase moves no account. */
function openingAfter(
  fields: TransactionFields,
  openingDates: Readonly<Record<string, string>>,
): string | undefined {
  if (fields.cardId !== '') return undefined;
  const used =
    fields.kind === 'transfer' ? [fields.accountId, fields.toAccountId] : [fields.accountId];
  return used
    .map((id) => openingDates[id])
    .find((opening) => opening !== undefined && fields.date < opening);
}

/** The message for the first thing wrong with how the account, category or card were chosen; null when all fit. */
function choiceProblem(fields: TransactionFields, context: TransactionContext): string | null {
  const copy = ptBR.transactions;
  const opening = openingAfter(fields, context.openingDates);
  if (opening !== undefined) return copy.beforeOpening(formatCalendarDate(opening));
  const isTransfer = fields.kind === 'transfer';
  if (isTransfer && fields.toAccountId === fields.accountId) return copy.sameAccount;
  if (!isTransfer && fields.categoryId === '') return copy.chooseCategoryFirst;
  const onCard = fields.kind === 'expense' && fields.cardId !== '';
  const knowsCard = context.paymentAccountOf[fields.cardId] !== undefined;
  if (onCard && (!knowsCard || fields.invoiceMonth === '')) return copy.chooseHowPaid;
  return null;
}

/** What was read out of the typed text, already checked. */
interface CheckedInput {
  amount: number;
  description: string;
  tagNames: string[];
  parts: InstallmentPart[] | null;
}

/** The draft of fields that passed every check. */
function draftOf(
  fields: TransactionFields,
  context: TransactionContext,
  { amount, description, tagNames, parts }: CheckedInput,
): TransactionDraft {
  const isTransfer = fields.kind === 'transfer';
  const onCard = fields.kind === 'expense' && fields.cardId !== '';
  return {
    ...(parts !== null && { installments: parts }),
    kind: fields.kind,
    amount_cents: amount,
    date: fields.date,
    account_id: onCard ? (context.paymentAccountOf[fields.cardId] ?? '') : fields.accountId,
    to_account_id: isTransfer ? fields.toAccountId : null,
    category_id: isTransfer ? null : fields.categoryId,
    member_id: fields.memberId,
    description: description === '' ? null : description,
    card_id: onCard ? fields.cardId : null,
    invoice_month: onCard ? fields.invoiceMonth : null,
    invoice_corrected: onCard && fields.invoiceCorrected ? 1 : 0,
    tag_names: tagNames,
    kept_tag_ids: fields.hiddenTagIds,
  };
}

/**
 * Turns what was typed into a draft the server accepts, or says which field is wrong (FIN-02..04, SEG-02).
 * A date before the account was opened is refused: the balance starts at that day and would ignore it.
 * A card purchase keeps the card's payment account in `account_id` and the invoice it falls in.
 */
export function readTransactionForm(
  fields: TransactionFields,
  context: TransactionContext,
): TransactionReading {
  const copy = ptBR.transactions;
  const amount = readAmount(fields.amount);
  if (amount === null) return { ok: false, message: copy.invalidAmount };
  if (!z.iso.date().safeParse(fields.date).success) {
    return { ok: false, message: copy.invalidDate };
  }
  const problem = choiceProblem(fields, context);
  if (problem !== null) return { ok: false, message: problem };
  const description = cleanName(fields.description);
  if (!isAcceptableDescription(description)) return { ok: false, message: copy.invalidDescription };
  const tags = addTagName(fields.tagNames, fields.tagTyped);
  if (!tags.ok) return { ok: false, message: copy.tags[TAG_REFUSAL_COPY[tags.reason]] };
  const installments = readInstallments(fields, amount, context);
  if (!installments.ok) return installments;
  const read = { amount, description, tagNames: tags.names, parts: installments.parts };
  return { ok: true, draft: draftOf(fields, context, read) };
}
