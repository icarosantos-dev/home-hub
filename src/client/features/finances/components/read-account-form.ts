import { z } from 'zod';
import { formatCalendarDate } from '../../../../shared/date';
import { cleanName } from '../../../../shared/names';
import { parseCents } from '../../../../shared/money';
import { nameSchema, type AccountType } from '../../../../shared/schemas/sync';
import { ptBR } from '../../../i18n/pt-BR';
import type { AccountDraft } from '../accounts-data';

/** The fields of the account form as typed. */
export interface AccountFields {
  name: string;
  type: AccountType;
  balance: string;
  negative: boolean;
  date: string;
}

export type AccountReading = { ok: true; draft: AccountDraft } | { ok: false; message: string };

/**
 * Turns what was typed into a draft the server accepts, or says which field is wrong (FIN-01, SEG-02). The opening date
 * may not pass `firstAdjustmentDate`: the balance ignores what is before it, so the adjustment would stop counting.
 */
export function readAccountForm(
  fields: AccountFields,
  firstAdjustmentDate?: string,
): AccountReading {
  const copy = ptBR.finances;
  const name = cleanName(fields.name);
  if (!nameSchema.safeParse(name).success) return { ok: false, message: copy.invalidName };
  const cents = parseCents(fields.balance);
  if (cents === null) return { ok: false, message: copy.invalidBalance };
  if (!z.iso.date().safeParse(fields.date).success) {
    return { ok: false, message: copy.invalidDate };
  }
  if (firstAdjustmentDate !== undefined && fields.date > firstAdjustmentDate) {
    return {
      ok: false,
      message: copy.openingAfterAdjustment(formatCalendarDate(firstAdjustmentDate)),
    };
  }
  const size = Math.abs(cents);
  const isNegative = fields.negative || cents < 0;
  return {
    ok: true,
    draft: {
      name,
      type: fields.type,
      opening_balance_cents: isNegative && size > 0 ? -size : size,
      opening_date: fields.date,
    },
  };
}
