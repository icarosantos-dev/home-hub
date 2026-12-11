import { describe, expect, it } from 'vitest';
import { activeCards, cardsInUse, cardsPutAway, type Card } from './cards';
import type { Transaction } from './transactions';

const CARD_A: Card = {
  id: 'k1',
  name: 'Cartão A',
  closing_day: 10,
  due_day: 20,
  payment_account_id: 'a1',
  limit_cents: null,
  sort_order: 0,
  archived_at: null,
};

/** A purchase on a card, confirmed. */
function purchase(cardId: string, amount = 1_000): Transaction {
  return {
    id: `t-${cardId}-${amount}`,
    kind: 'expense',
    amount_cents: amount,
    date: '2026-03-05',
    account_id: 'a1',
    to_account_id: null,
    category_id: 'c1',
    member_id: 'u1',
    card_id: cardId,
    invoice_month: '2026-04',
    description: null,
    status: 'confirmed',
    created_at: '2026-03-05T10:00:00.000Z',
  };
}

describe('cards in use and put away (FIN-11)', () => {
  it('FIN-11: lists the cards in use by position and then by name', () => {
    const cards = [
      { ...CARD_A, id: 'k2', name: 'Zeta', sort_order: 1 },
      { ...CARD_A, id: 'k3', name: 'Beta', sort_order: 0 },
      CARD_A,
    ];

    expect(cardsInUse(cards, []).map((card) => card.name)).toEqual(['Beta', 'Cartão A', 'Zeta']);
  });

  it('FIN-11: leaves out a card that was deleted', () => {
    const deleted = { ...CARD_A, deleted_at: '2026-03-01T00:00:00.000Z' };

    expect(cardsInUse([deleted], [])).toEqual([]);
    expect(cardsPutAway([deleted], [])).toEqual([]);
  });

  it('FIN-11: an archived card with nothing to pay goes to the archived ones', () => {
    const archived = { ...CARD_A, archived_at: '2026-03-20T00:00:00.000Z' };

    expect(cardsInUse([archived], [])).toEqual([]);
    expect(cardsPutAway([archived], [])).toEqual([archived]);
  });

  it('FIN-15: an archived card stays in use while an invoice still has money to pay', () => {
    const archived = { ...CARD_A, archived_at: '2026-03-20T00:00:00.000Z' };

    expect(cardsInUse([archived], [purchase('k1')])).toEqual([archived]);
    expect(cardsPutAway([archived], [purchase('k1')])).toEqual([]);
  });

  it('FIN-15: an archived card whose invoice is settled goes away again', () => {
    const archived = { ...CARD_A, archived_at: '2026-03-20T00:00:00.000Z' };
    const paid: Transaction = {
      ...purchase('k1', 1_000),
      id: 'p1',
      kind: 'card_payment',
      category_id: null,
    };

    expect(cardsPutAway([archived], [purchase('k1'), paid])).toEqual([archived]);
  });

  it('FIN-11: a card in use stays in use with or without invoices', () => {
    expect(cardsInUse([CARD_A], [purchase('k1')])).toEqual([CARD_A]);
    expect(cardsPutAway([CARD_A], [purchase('k1')])).toEqual([]);
  });

  it('FIN-11: the purchases of another card do not keep an archived card in use', () => {
    const archived = { ...CARD_A, archived_at: '2026-03-20T00:00:00.000Z' };

    expect(cardsInUse([archived], [purchase('k2')])).toEqual([]);
  });
});

describe('cards for a purchase (FIN-11)', () => {
  it('FIN-11: only a card not archived can be picked for a new purchase', () => {
    const archived = { ...CARD_A, id: 'k2', archived_at: '2026-03-20T00:00:00.000Z' };

    expect(activeCards([CARD_A, archived])).toEqual([CARD_A]);
  });
});
