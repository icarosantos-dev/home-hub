import { newId } from '../../lib/db/new-id';
import { saveRecord } from '../../lib/db/outbox';

/** What the card form saves (FIN-11). */
export interface CardDraft {
  name: string;
  closing_day: number;
  due_day: number;
  payment_account_id: string;
  limit_cents: number | null;
}

/** Creates a card; the id is made on the device so it works offline (FIN-11). */
export async function createCard(draft: CardDraft, now: Date): Promise<string> {
  const id = newId(now);
  await saveRecord(
    'credit_cards',
    { id, ...draft, color: null, sort_order: 0, archived_at: null },
    now,
  );
  return id;
}

/** Changes what the form edits; invoices already made keep their month (FIN-11). */
export async function editCard(cardId: string, draft: CardDraft, now: Date): Promise<void> {
  await saveRecord('credit_cards', { id: cardId, ...draft }, now);
}

/** Puts a card away without losing its history (FIN-11). */
export async function archiveCard(cardId: string, now: Date): Promise<void> {
  await saveRecord('credit_cards', { id: cardId, archived_at: now.toISOString() }, now);
}

/** Brings an archived card back (FIN-11). */
export async function unarchiveCard(cardId: string, now: Date): Promise<void> {
  await saveRecord('credit_cards', { id: cardId, archived_at: null }, now);
}
