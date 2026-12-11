import { hasInvoiceDue } from './card-invoices';
import type { Transaction } from './transactions';

/** The columns of a credit card the screens read (docs/04 › credit_cards). */
export interface Card {
  id: string;
  name: string;
  /** Purchases from this day of the month on go to the next invoice. */
  closing_day: number;
  due_day: number;
  /** The account the invoice is paid from unless a payment says otherwise. */
  payment_account_id: string;
  /** Only stored for now: no available limit is calculated. */
  limit_cents: number | null;
  sort_order: number;
  archived_at: string | null;
  deleted_at?: string | null;
}

/** By manual position and then by name as a person would order it. */
function byPositionThenName(a: Card, b: Card): number {
  return a.sort_order - b.sort_order || a.name.localeCompare(b.name, 'pt-BR');
}

/** The cards that exist and satisfy a test, in screen order. */
function cardsWhere(cards: readonly Card[], keep: (card: Card) => boolean): Card[] {
  return cards
    .filter((card) => (card.deleted_at ?? null) === null)
    .filter(keep)
    .sort(byPositionThenName);
}

/** Whether a card is archived and has nothing left to pay. */
function isPutAway(card: Card, transactions: readonly Transaction[]): boolean {
  return card.archived_at !== null && !hasInvoiceDue(card.id, transactions);
}

/**
 * The cards listed as in use (FIN-11): the ones not archived, and an archived one while an invoice still has money to
 * pay, so that it can still be paid (FIN-15).
 */
export function cardsInUse(cards: readonly Card[], transactions: readonly Transaction[]): Card[] {
  return cardsWhere(cards, (card) => !isPutAway(card, transactions));
}

/** The archived cards with nothing left to pay (FIN-11). */
export function cardsPutAway(cards: readonly Card[], transactions: readonly Transaction[]): Card[] {
  return cardsWhere(cards, (card) => isPutAway(card, transactions));
}

/** The cards a new purchase can use: the ones not archived (FIN-11). */
export function activeCards(cards: readonly Card[]): Card[] {
  return cardsWhere(cards, (card) => card.archived_at === null);
}
