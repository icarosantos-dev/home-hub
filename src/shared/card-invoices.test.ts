import { describe, expect, it } from 'vitest';
import {
  cardInvoices,
  hasInvoiceDue,
  invoiceEntries,
  invoiceList,
  invoiceStatus,
  owedSplit,
  type CardInvoice,
} from './card-invoices';
import { invoiceMonthFor } from './invoice';
import type { Transaction } from './transactions';

/** A confirmed transaction on card `k1`, overridable per case. */
function onCard(overrides: Partial<Transaction>): Transaction {
  return {
    id: 't',
    kind: 'expense',
    amount_cents: 1_000,
    date: '2026-03-05',
    account_id: 'a1',
    to_account_id: null,
    category_id: 'c1',
    member_id: 'u1',
    card_id: 'k1',
    invoice_month: '2026-04',
    description: null,
    status: 'confirmed',
    created_at: '2026-03-05T10:00:00.000Z',
    deleted_at: null,
    ...overrides,
  };
}

/** A payment of an invoice of card `k1`. */
function payment(overrides: Partial<Transaction>): Transaction {
  return onCard({ kind: 'card_payment', category_id: null, ...overrides });
}

describe('invoices of a card (FIN-13, FIN-15)', () => {
  it('FIN-13: the total of an invoice is the sum of the purchases on it', () => {
    const list = [
      onCard({ id: 't1', amount_cents: 1_000 }),
      onCard({ id: 't2', amount_cents: 2_500 }),
    ];

    expect(cardInvoices('k1', list)).toEqual<CardInvoice[]>([
      { month: '2026-04', totalCents: 3_500, paidCents: 0, dueCents: 3_500 },
    ]);
  });

  it('FIN-15: what was paid is the sum of the payments, and what is due is the rest', () => {
    const list = [
      onCard({ id: 't1', amount_cents: 10_000 }),
      payment({ id: 'p1', amount_cents: 4_000 }),
      payment({ id: 'p2', amount_cents: 1_000 }),
    ];

    expect(cardInvoices('k1', list)).toEqual<CardInvoice[]>([
      { month: '2026-04', totalCents: 10_000, paidCents: 5_000, dueCents: 5_000 },
    ]);
  });

  it('FIN-15: an invoice paid beyond its total has a negative balance, not a hidden one', () => {
    const list = [onCard({ amount_cents: 1_000 }), payment({ id: 'p1', amount_cents: 1_500 })];

    expect(cardInvoices('k1', list)[0]?.dueCents).toBe(-500);
  });

  it('FIN-13: lists each month apart, oldest first', () => {
    const list = [
      onCard({ id: 't1', invoice_month: '2026-06' }),
      onCard({ id: 't2', invoice_month: '2026-04' }),
      onCard({ id: 't3', invoice_month: '2026-05' }),
    ];

    expect(cardInvoices('k1', list).map((each) => each.month)).toEqual([
      '2026-04',
      '2026-05',
      '2026-06',
    ]);
  });

  it('FIN-13: leaves out other cards, deleted records, planned ones and incomes', () => {
    const list = [
      onCard({ id: 't1', amount_cents: 1_000 }),
      onCard({ id: 't2', card_id: 'k2' }),
      onCard({ id: 't3', deleted_at: '2026-03-06T00:00:00.000Z' }),
      onCard({ id: 't4', status: 'planned' }),
      onCard({ id: 't5', card_id: null }),
      payment({ id: 'p1', card_id: 'k2', amount_cents: 900 }),
    ];

    expect(cardInvoices('k1', list)).toEqual<CardInvoice[]>([
      { month: '2026-04', totalCents: 1_000, paidCents: 0, dueCents: 1_000 },
    ]);
  });

  it('FIN-15: a payment alone still shows its month, so the money is not lost from view', () => {
    expect(cardInvoices('k1', [payment({ amount_cents: 700 })])).toEqual<CardInvoice[]>([
      { month: '2026-04', totalCents: 0, paidCents: 700, dueCents: -700 },
    ]);
  });

  it('FIN-15: has an invoice due only while some month still owes money', () => {
    const owing = [onCard({ amount_cents: 1_000 })];
    const settled = [...owing, payment({ id: 'p1', amount_cents: 1_000 })];
    const overpaid = [...owing, payment({ id: 'p1', amount_cents: 1_500 })];

    expect(hasInvoiceDue('k1', owing)).toBe(true);
    expect(hasInvoiceDue('k1', settled)).toBe(false);
    expect(hasInvoiceDue('k1', overpaid)).toBe(false);
    expect(hasInvoiceDue('k1', [])).toBe(false);
  });
});

describe('the invoice screen', () => {
  const card = 'card-a';
  /** A purchase or payment on an invoice of the card, with whatever a case changes. */
  function entry(id: string, month: string, overrides: Partial<Transaction> = {}): Transaction {
    return {
      id,
      kind: 'expense',
      amount_cents: 10_000,
      date: `${month}-05`,
      card_id: card,
      invoice_month: month,
      status: 'confirmed',
      deleted_at: null,
      ...overrides,
    } as Transaction;
  }

  describe('FIN-15: the status of an invoice', () => {
    /** An invoice of March 2026 with the given totals. */
    const march = (totalCents: number, paidCents: number) => ({
      month: '2026-03',
      totalCents,
      paidCents,
      dueCents: totalCents - paidCents,
    });

    it.each([
      ['open while it still takes purchases', march(10_000, 0), '2026-03', 'open'],
      ['open even if something was already paid', march(10_000, 4_000), '2026-03', 'open'],
      ['open even if all of it was already paid', march(10_000, 10_000), '2026-03', 'open'],
      ['open when it is a future one', march(10_000, 0), '2026-02', 'open'],
      ['closed with nothing paid', march(10_000, 0), '2026-04', 'closed'],
      ['partly paid', march(10_000, 1), '2026-04', 'partly_paid'],
      ['partly paid by all but one cent', march(10_000, 9_999), '2026-04', 'partly_paid'],
      ['paid', march(10_000, 10_000), '2026-04', 'paid'],
      ['paid when more was paid than bought', march(10_000, 12_000), '2026-04', 'paid'],
      ['paid with only a payment on it', march(0, 5_000), '2026-04', 'paid'],
    ])('is %s', (_name, invoice, openMonth, expected) => {
      expect(invoiceStatus(invoice, openMonth)).toBe(expected);
    });
  });

  describe('FIN-13: which invoice is the open one', () => {
    /** The status, on a given day, of an unpaid invoice of a card with these days. */
    function statusOn(today: string, month: string, closingDay: number, dueDay: number) {
      const invoice = { month, totalCents: 10_000, paidCents: 0, dueCents: 10_000 };
      return invoiceStatus(invoice, invoiceMonthFor(today, closingDay, dueDay));
    }

    it.each<[string, string, string, number, number, string]>([
      ['the day before the closing day', '2026-03-09', '2026-03', 10, 20, 'open'],
      ['on the closing day', '2026-03-10', '2026-03', 10, 20, 'closed'],
      ['closing on the 31st, on the 27th of February', '2026-02-27', '2026-03', 31, 10, 'open'],
      ['closing on the 31st, on the 28th of February', '2026-02-28', '2026-03', 31, 10, 'closed'],
      [
        'closing on the 31st, on the 28th of a leap February',
        '2028-02-28',
        '2028-03',
        31,
        10,
        'open',
      ],
      [
        'closing on the 31st, on the 29th of a leap February',
        '2028-02-29',
        '2028-03',
        31,
        10,
        'closed',
      ],
      ['due on the closing day, so next month', '2026-03-09', '2026-04', 10, 10, 'open'],
      ['across the year, before closing', '2026-12-24', '2027-01', 25, 5, 'open'],
      ['across the year, after closing', '2026-12-25', '2027-01', 25, 5, 'closed'],
    ])('%s: %s, invoice %s is %s', (_name, today, month, closingDay, dueDay, expected) => {
      expect(statusOn(today, month, closingDay, dueDay)).toBe(expected);
    });
  });

  describe('FIN-13: the invoices a card shows', () => {
    const months = (rows: Transaction[], openMonth = '2026-03') =>
      invoiceList(card, rows, openMonth).map((invoice) => invoice.month);

    it('always has the current and the next one, empty as they may be', () => {
      expect(invoiceList(card, [], '2026-03')).toEqual([
        { month: '2026-04', totalCents: 0, paidCents: 0, dueCents: 0 },
        { month: '2026-03', totalCents: 0, paidCents: 0, dueCents: 0 },
      ]);
    });

    it('has every month with a purchase, newest first, without repeating', () => {
      const rows = [entry('a', '2025-11'), entry('b', '2026-03'), entry('c', '2026-01')];
      expect(months(rows)).toEqual(['2026-04', '2026-03', '2026-01', '2025-11']);
    });

    it('keeps a purchase moved by hand past the next invoice in view', () => {
      expect(months([entry('a', '2026-07')])).toEqual(['2026-07', '2026-04', '2026-03']);
    });

    it('keeps a month that has only a payment', () => {
      const payment = entry('p', '2026-01', { kind: 'card_payment' });
      expect(invoiceList(card, [payment], '2026-03').at(-1)).toEqual({
        month: '2026-01',
        totalCents: 0,
        paidCents: 10_000,
        dueCents: -10_000,
      });
    });

    it('takes the next one across the year', () => {
      expect(months([], '2026-12')).toEqual(['2027-01', '2026-12']);
    });

    it('carries the totals of each month', () => {
      const rows = [
        entry('a', '2026-03'),
        entry('p', '2026-03', { kind: 'card_payment', amount_cents: 4_000 }),
      ];
      expect(invoiceList(card, rows, '2026-03')[1]).toEqual({
        month: '2026-03',
        totalCents: 10_000,
        paidCents: 4_000,
        dueCents: 6_000,
      });
    });
  });

  describe('FIN-13: what is on an invoice', () => {
    const ids = (rows: Transaction[]) =>
      invoiceEntries(card, '2026-03', rows).map((each) => each.id);

    it('has its purchases and its payments, most recent first', () => {
      const rows = [
        entry('old', '2026-03', { date: '2026-02-12' }),
        entry('paid', '2026-03', { date: '2026-03-20', kind: 'card_payment' }),
        entry('new', '2026-03', { date: '2026-03-08' }),
      ];
      expect(ids(rows)).toEqual(['paid', 'new', 'old']);
    });

    it('breaks a tie of date by id, newest id first, whatever the input order', () => {
      const rows = [entry('a', '2026-03'), entry('c', '2026-03'), entry('b', '2026-03')];
      expect(ids(rows)).toEqual(['c', 'b', 'a']);
      expect(ids([...rows].reverse())).toEqual(['c', 'b', 'a']);
    });

    it.each<[string, Partial<Transaction>]>([
      ['of another invoice', { invoice_month: '2026-04' }],
      ['of another card', { card_id: 'card-b' }],
      ['deleted', { deleted_at: '2026-03-06T10:00:00.000Z' }],
      ['not confirmed', { status: 'planned' as Transaction['status'] }],
    ])('leaves out one that is %s', (_name, overrides) => {
      expect(ids([entry('a', '2026-03', overrides)])).toEqual([]);
    });

    it('does not reorder the list it was given', () => {
      const rows = [entry('a', '2026-03'), entry('b', '2026-03')];
      invoiceEntries(card, '2026-03', rows);
      expect(rows.map((each) => each.id)).toEqual(['a', 'b']);
    });
  });
});

describe('FIN-14, FIN-15: what a card owes now and what is for later', () => {
  /** An invoice of the month with this much left to pay. */
  function owing(month: string, dueCents: number): CardInvoice {
    return {
      month,
      totalCents: Math.max(dueCents, 0),
      paidCents: Math.max(-dueCents, 0),
      dueCents,
    };
  }

  it('counts the open invoice as owed now and the ones after it as later', () => {
    const invoices = [owing('2026-03', 10_000), owing('2026-04', 10_000), owing('2026-05', 10_000)];

    expect(owedSplit(invoices, '2026-03')).toEqual({ nowCents: 10_000, laterCents: 20_000 });
  });

  it('keeps an unpaid earlier invoice in what is owed now', () => {
    const invoices = [owing('2026-02', 4_000), owing('2026-03', 1_000)];

    expect(owedSplit(invoices, '2026-03')).toEqual({ nowCents: 5_000, laterCents: 0 });
  });

  it('does not let an invoice paid beyond its total reduce what the others owe', () => {
    const invoices = [owing('2026-02', -3_000), owing('2026-03', 1_000), owing('2026-04', 2_000)];

    expect(owedSplit(invoices, '2026-03')).toEqual({ nowCents: 1_000, laterCents: 2_000 });
  });

  it('is nothing for a card without invoices', () => {
    expect(owedSplit([], '2026-03')).toEqual({ nowCents: 0, laterCents: 0 });
  });
});
