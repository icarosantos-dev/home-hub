import { z } from 'zod';
import { formatCalendarDate } from '../../../../shared/date';
import { MAX_AMOUNT_CENTS, parseCents } from '../../../../shared/money';
import { CARD_PAYMENT_KIND } from '../../../../shared/transactions';
import { ptBR } from '../../../i18n/pt-BR';
import type { TransactionDraft } from '../transactions-data';

/** The fields of the invoice payment form as typed or chosen. */
export interface PaymentFields {
  invoiceMonth: string;
  accountId: string;
  amount: string;
  date: string;
  memberId: string;
}

export type PaymentReading = { ok: true; draft: TransactionDraft } | { ok: false; message: string };

/** The amount in cents, or null when it is not above zero, above the limit, or not a number. */
export function readPaymentAmount(text: string): number | null {
  const cents = parseCents(text);
  return cents !== null && cents > 0 && cents <= MAX_AMOUNT_CENTS ? cents : null;
}

/**
 * Turns what was typed into a payment the server accepts, or says which field is wrong (FIN-15, SEG-02). An amount
 * above what is left is accepted: the form only warns about it.
 */
export function readPaymentForm(
  fields: PaymentFields,
  cardId: string,
  openingDate: string | undefined,
): PaymentReading {
  const copy = ptBR.cards.payment;
  if (fields.invoiceMonth === '') return { ok: false, message: copy.chooseInvoice };
  const amount = readPaymentAmount(fields.amount);
  if (amount === null) return { ok: false, message: copy.invalidAmount };
  if (!z.iso.date().safeParse(fields.date).success) return { ok: false, message: copy.invalidDate };
  if (openingDate !== undefined && fields.date < openingDate) {
    return { ok: false, message: copy.beforeOpening(formatCalendarDate(openingDate)) };
  }
  return {
    ok: true,
    draft: {
      kind: CARD_PAYMENT_KIND,
      amount_cents: amount,
      date: fields.date,
      account_id: fields.accountId,
      to_account_id: null,
      category_id: null,
      member_id: fields.memberId,
      description: null,
      card_id: cardId,
      invoice_month: fields.invoiceMonth,
      invoice_corrected: 0,
      tag_names: [],
      kept_tag_ids: [],
    },
  };
}
