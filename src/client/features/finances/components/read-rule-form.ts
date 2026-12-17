import { z } from 'zod';
import { MAX_AMOUNT_CENTS, parseCents } from '../../../../shared/money';
import { cleanName } from '../../../../shared/names';
import type { Frequency, RecurringRule } from '../../../../shared/recurring';
import {
  descriptionSchema,
  MAX_TRANSACTION_DATE,
  MIN_TRANSACTION_DATE,
} from '../../../../shared/schemas/sync';
import { ptBR } from '../../../i18n/pt-BR';
import type { RuleDraft } from '../recurring-data';

/** The fields of the recurring rule form as typed or chosen. */
export interface RuleFields {
  kind: RecurringRule['kind'];
  description: string;
  amount: string;
  accountId: string;
  /** The card an expense is paid with, empty when it is paid from the account. */
  cardId: string;
  categoryId: string;
  memberId: string;
  frequency: Frequency;
  day: string;
  /** 1 to 12; only read on a yearly rule. */
  month: number;
  startDate: string;
  /** Empty for a rule with no end. */
  endDate: string;
}

export type RuleReading = { ok: true; draft: RuleDraft } | { ok: false; message: string };

const DAY_OF_MONTH = /^([1-9]|[12]\d|3[01])$/;

/** Whether a text is a calendar date a rule can start or end on (SEG-02). */
function isRuleDate(text: string): boolean {
  return (
    z.iso.date().safeParse(text).success &&
    text >= MIN_TRANSACTION_DATE &&
    text <= MAX_TRANSACTION_DATE
  );
}

/** The message for the first thing wrong with when the rule falls; null when it all fits. */
function scheduleProblem(fields: RuleFields, earliestStart: string): string | null {
  const copy = ptBR.recurring;
  if (!DAY_OF_MONTH.test(fields.day.trim())) return copy.invalidDay;
  if (!isRuleDate(fields.startDate)) return ptBR.transactions.invalidDate;
  if (fields.startDate < earliestStart) return copy.startTooOld;
  if (fields.endDate === '') return null;
  if (!isRuleDate(fields.endDate)) return ptBR.transactions.invalidDate;
  return fields.endDate < fields.startDate ? copy.endBeforeStart : null;
}

/** The draft of fields that passed every check. A rule on a card keeps the card's payment account, as a purchase does. */
function draftOf(
  fields: RuleFields,
  paymentAccountOf: Readonly<Record<string, string>>,
  checked: { amount: number; description: string },
): RuleDraft {
  const cardId = fields.kind === 'expense' && fields.cardId !== '' ? fields.cardId : null;
  return {
    kind: fields.kind,
    description: checked.description,
    amount_cents: checked.amount,
    category_id: fields.categoryId,
    account_id: cardId === null ? fields.accountId : (paymentAccountOf[cardId] ?? fields.accountId),
    card_id: cardId,
    member_id: fields.memberId,
    frequency: fields.frequency,
    day_of_month: Number(fields.day),
    month_of_year: fields.frequency === 'yearly' ? fields.month : null,
    start_date: fields.startDate,
    end_date: fields.endDate === '' ? null : fields.endDate,
  };
}

/** Turns what was typed into a rule the server accepts, or says which field is wrong (FIN-16, SEG-02). */
export function readRuleForm(
  fields: RuleFields,
  paymentAccountOf: Readonly<Record<string, string>>,
  earliestStart: string,
): RuleReading {
  const description = cleanName(fields.description);
  if (description === '' || !descriptionSchema.safeParse(description).success) {
    return { ok: false, message: ptBR.recurring.invalidDescription };
  }
  const amount = parseCents(fields.amount);
  if (amount === null || amount <= 0 || amount > MAX_AMOUNT_CENTS) {
    return { ok: false, message: ptBR.transactions.invalidAmount };
  }
  if (fields.accountId === '' && fields.cardId === '') {
    return { ok: false, message: ptBR.transactions.chooseHowPaid };
  }
  if (fields.categoryId === '')
    return { ok: false, message: ptBR.transactions.chooseCategoryFirst };
  const problem = scheduleProblem(fields, earliestStart);
  if (problem !== null) return { ok: false, message: problem };
  return { ok: true, draft: draftOf(fields, paymentAccountOf, { amount, description }) };
}
