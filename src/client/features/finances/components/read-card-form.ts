import { MAX_AMOUNT_CENTS, parseCents } from '../../../../shared/money';
import { cleanName } from '../../../../shared/names';
import { nameSchema } from '../../../../shared/schemas/sync';
import { ptBR } from '../../../i18n/pt-BR';
import type { CardDraft } from '../cards-data';

/** The fields of the card form as typed. */
export interface CardFields {
  name: string;
  closingDay: string;
  dueDay: string;
  paymentAccountId: string;
  limit: string;
}

export type CardReading = { ok: true; draft: CardDraft } | { ok: false; message: string };

const FIRST_DAY = 1;
const LAST_DAY = 31;

/** The day of the month typed, or null when it is not a whole number from 1 to 31. */
function readDay(text: string): number | null {
  if (!/^\d{1,2}$/.test(text.trim())) return null;
  const day = Number(text);
  return day >= FIRST_DAY && day <= LAST_DAY ? day : null;
}

/** The limit in cents, null when left blank, or undefined when it is not a valid amount above zero. */
function readLimit(text: string): number | null | undefined {
  if (text.trim() === '') return null;
  const cents = parseCents(text);
  return cents !== null && cents > 0 && cents <= MAX_AMOUNT_CENTS ? cents : undefined;
}

/** Turns what was typed into a draft the server accepts, or says which field is wrong (FIN-11, SEG-02). */
export function readCardForm(fields: CardFields): CardReading {
  const copy = ptBR.cards;
  const name = cleanName(fields.name);
  if (!nameSchema.safeParse(name).success) return { ok: false, message: copy.invalidName };
  const closingDay = readDay(fields.closingDay);
  const dueDay = readDay(fields.dueDay);
  if (closingDay === null || dueDay === null) return { ok: false, message: copy.invalidDay };
  const limit = readLimit(fields.limit);
  if (limit === undefined) return { ok: false, message: copy.invalidLimit };
  return {
    ok: true,
    draft: {
      name,
      closing_day: closingDay,
      due_day: dueDay,
      payment_account_id: fields.paymentAccountId,
      limit_cents: limit,
    },
  };
}
