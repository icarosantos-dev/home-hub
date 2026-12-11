import { z } from 'zod';
import { formatCalendarDate } from '../../../../shared/date';
import { MAX_AMOUNT_CENTS, parseCents } from '../../../../shared/money';
import { descriptionSchema } from '../../../../shared/schemas/sync';
import type { TransactionKind } from '../../../../shared/transactions';
import { cleanName } from '../../../../shared/names';
import { ptBR } from '../../../i18n/pt-BR';
import type { TransactionDraft } from '../transactions-data';

/** The fields of the transaction form as typed or chosen. */
export interface TransactionFields {
  kind: TransactionKind;
  amount: string;
  date: string;
  accountId: string;
  toAccountId: string;
  categoryId: string;
  memberId: string;
  description: string;
}

export type TransactionReading =
  { ok: true; draft: TransactionDraft } | { ok: false; message: string };

/** The amount in cents, or null when it is not above zero, above the limit, or not a number. */
function readAmount(text: string): number | null {
  const cents = parseCents(text);
  return cents !== null && cents > 0 && cents <= MAX_AMOUNT_CENTS ? cents : null;
}

/** The day the first of the accounts used was opened, when the date is before it; else undefined. */
function openingAfter(
  fields: TransactionFields,
  openingDates: Readonly<Record<string, string>>,
): string | undefined {
  const used =
    fields.kind === 'transfer' ? [fields.accountId, fields.toAccountId] : [fields.accountId];
  return used
    .map((id) => openingDates[id])
    .find((opening) => opening !== undefined && fields.date < opening);
}

/**
 * Turns what was typed into a draft the server accepts, or says which field is wrong (FIN-02..04, SEG-02).
 * A date before the account was opened is refused: the balance starts at that day and would ignore it.
 */
export function readTransactionForm(
  fields: TransactionFields,
  openingDates: Readonly<Record<string, string>>,
): TransactionReading {
  const copy = ptBR.transactions;
  const amount = readAmount(fields.amount);
  if (amount === null) return { ok: false, message: copy.invalidAmount };
  if (!z.iso.date().safeParse(fields.date).success) {
    return { ok: false, message: copy.invalidDate };
  }
  const opening = openingAfter(fields, openingDates);
  if (opening !== undefined)
    return { ok: false, message: copy.beforeOpening(formatCalendarDate(opening)) };
  const isTransfer = fields.kind === 'transfer';
  if (isTransfer && fields.toAccountId === fields.accountId) {
    return { ok: false, message: copy.sameAccount };
  }
  if (!isTransfer && fields.categoryId === '') {
    return { ok: false, message: copy.chooseCategoryFirst };
  }
  const description = cleanName(fields.description);
  if (description !== '' && !descriptionSchema.safeParse(description).success) {
    return { ok: false, message: copy.invalidDescription };
  }
  return {
    ok: true,
    draft: {
      kind: fields.kind,
      amount_cents: amount,
      date: fields.date,
      account_id: fields.accountId,
      to_account_id: isTransfer ? fields.toAccountId : null,
      category_id: isTransfer ? null : fields.categoryId,
      member_id: fields.memberId,
      description: description === '' ? null : description,
    },
  };
}
