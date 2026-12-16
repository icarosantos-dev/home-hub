import { z } from 'zod';
import { formatCalendarDate } from '../../../../shared/date';
import { MAX_AMOUNT_CENTS, parseCents } from '../../../../shared/money';
import { ptBR } from '../../../i18n/pt-BR';

/** The fields of the adjustment form as typed. */
export interface AdjustmentFields {
  balance: string;
  negative: boolean;
  date: string;
}

export type AdjustmentReading =
  { ok: true; reportedCents: number } | { ok: false; message: string };

/** The balance typed, with its sign, or null when it is not a number within the limit. Zero is a balance. */
export function readReportedCents(fields: AdjustmentFields): number | null {
  const cents = parseCents(fields.balance);
  if (cents === null || Math.abs(cents) > MAX_AMOUNT_CENTS) return null;
  const size = Math.abs(cents);
  return (fields.negative || cents < 0) && size > 0 ? -size : size;
}

/**
 * Checks what was typed (FIN-08, SEG-02). A date before the account was opened would be ignored by the balance, and a
 * future one would do nothing until its day came, so both are refused; so is a date before `lastAdjustmentDate`, since
 * the later adjustment would go on being the one that counts.
 */
export function readAdjustmentForm(
  fields: AdjustmentFields,
  openingDate: string,
  today: string,
  lastAdjustmentDate: string | undefined,
): AdjustmentReading {
  const copy = ptBR.adjustments;
  const reportedCents = readReportedCents(fields);
  if (reportedCents === null) return { ok: false, message: copy.invalidBalance };
  if (!z.iso.date().safeParse(fields.date).success) return { ok: false, message: copy.invalidDate };
  if (fields.date < openingDate) {
    return { ok: false, message: copy.beforeOpening(formatCalendarDate(openingDate)) };
  }
  if (fields.date > today) return { ok: false, message: copy.futureDate };
  if (lastAdjustmentDate !== undefined && fields.date < lastAdjustmentDate) {
    return {
      ok: false,
      message: copy.beforeLaterAdjustment(formatCalendarDate(lastAdjustmentDate)),
    };
  }
  return { ok: true, reportedCents };
}
