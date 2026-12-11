import { describe, expect, it } from 'vitest';
import {
  formatInvoiceMonth,
  invoiceAfterChange,
  invoiceAfterPick,
  invoiceMonthFor,
  invoiceMonthOptions,
  shiftMonth,
} from './invoice';

describe('invoice month of a purchase (FIN-11, FIN-12)', () => {
  it('FIN-11: a purchase before the closing day goes to the invoice that closes this month', () => {
    // closes on the 10th, due on the 20th: due in the same month
    expect(invoiceMonthFor('2026-03-09', 10, 20)).toBe('2026-03');
  });

  it('FIN-11: a purchase on the closing day goes to the next invoice', () => {
    expect(invoiceMonthFor('2026-03-10', 10, 20)).toBe('2026-04');
  });

  it('FIN-11: a purchase after the closing day goes to the next invoice', () => {
    expect(invoiceMonthFor('2026-03-11', 10, 20)).toBe('2026-04');
  });

  it('FIN-11: when the due day is not after the closing day the invoice is due the month after it closes', () => {
    expect(invoiceMonthFor('2026-03-09', 25, 5)).toBe('2026-04');
    expect(invoiceMonthFor('2026-03-26', 25, 5)).toBe('2026-05');
  });

  it('FIN-11: a due day equal to the closing day is due the month after it closes', () => {
    expect(invoiceMonthFor('2026-03-09', 10, 10)).toBe('2026-04');
  });

  it('FIN-11: a closing day past the end of the month counts as the last day (non-leap February)', () => {
    expect(invoiceMonthFor('2026-02-27', 31, 10)).toBe('2026-03');
    expect(invoiceMonthFor('2026-02-28', 31, 10)).toBe('2026-04');
  });

  it('FIN-11: a closing day past the end of the month counts as the last day (leap February)', () => {
    expect(invoiceMonthFor('2028-02-28', 31, 10)).toBe('2028-03');
    expect(invoiceMonthFor('2028-02-29', 31, 10)).toBe('2028-04');
  });

  it('FIN-11: day 31 in a 30-day month closes on the 30th', () => {
    expect(invoiceMonthFor('2026-04-29', 31, 10)).toBe('2026-05');
    expect(invoiceMonthFor('2026-04-30', 31, 10)).toBe('2026-06');
  });

  it('FIN-11: December rolls into January of the next year', () => {
    expect(invoiceMonthFor('2026-12-20', 10, 20)).toBe('2027-01');
    expect(invoiceMonthFor('2026-12-05', 25, 5)).toBe('2027-01');
    expect(invoiceMonthFor('2026-12-28', 25, 5)).toBe('2027-02');
  });

  it('FIN-11: the first day of the month with closing day 1 goes to the next invoice', () => {
    expect(invoiceMonthFor('2026-03-01', 1, 10)).toBe('2026-04');
  });
});

describe('shifting a month (FIN-11)', () => {
  it('moves forward across a year', () => {
    expect(shiftMonth('2026-11', 3)).toBe('2027-02');
  });

  it('moves back across a year', () => {
    expect(shiftMonth('2026-02', -3)).toBe('2025-11');
  });

  it('does not move by zero', () => {
    expect(shiftMonth('2026-06', 0)).toBe('2026-06');
  });
});

describe('months the invoice field offers (FIN-11)', () => {
  it('lists a few months around the calculated one, oldest first, and always includes it', () => {
    const options = invoiceMonthOptions('2026-03');
    expect(options).toContain('2026-03');
    expect([...options].sort()).toEqual(options);
    expect(options[0]).toBe('2025-12');
    expect(options.at(-1)).toBe('2026-06');
  });

  it('includes the current value even when it is far from the calculated month', () => {
    const options = invoiceMonthOptions('2026-03', '2024-01');
    expect(options).toContain('2024-01');
    expect([...options].sort()).toEqual(options);
  });
});

describe('what the invoice field holds after an edit (FIN-11)', () => {
  const CARD = { closing_day: 10, due_day: 20 };

  it('FIN-11: follows the date while nobody corrected it', () => {
    const current = { month: '2026-03', corrected: false };

    expect(invoiceAfterChange(CARD, '2026-03-15', current, false)).toEqual({
      month: '2026-04',
      corrected: false,
    });
  });

  it('FIN-11: keeps a month picked by hand when only the date changes', () => {
    const current = { month: '2026-07', corrected: true };

    expect(invoiceAfterChange(CARD, '2026-03-15', current, false)).toEqual(current);
  });

  it('FIN-11: a change of card recalculates and clears the correction', () => {
    const current = { month: '2026-07', corrected: true };

    expect(invoiceAfterChange(CARD, '2026-03-15', current, true)).toEqual({
      month: '2026-04',
      corrected: false,
    });
  });

  it('FIN-11: without a card there is no invoice', () => {
    expect(
      invoiceAfterChange(null, '2026-03-15', { month: '2026-04', corrected: true }, true),
    ).toEqual({
      month: null,
      corrected: false,
    });
  });

  it('FIN-11: picking another month marks the correction', () => {
    expect(invoiceAfterPick(CARD, '2026-03-05', '2026-06')).toEqual({
      month: '2026-06',
      corrected: true,
    });
  });

  it('FIN-11: picking the calculated month again clears the correction', () => {
    expect(invoiceAfterPick(CARD, '2026-03-05', '2026-03')).toEqual({
      month: '2026-03',
      corrected: false,
    });
  });
});

describe('writing an invoice month (FIN-11)', () => {
  it('shows the short month name and the year', () => {
    expect(formatInvoiceMonth('2026-01')).toBe('jan/2026');
    expect(formatInvoiceMonth('2026-04')).toBe('abr/2026');
    expect(formatInvoiceMonth('2026-12')).toBe('dez/2026');
  });

  it('names every month', () => {
    const names = Array.from({ length: 12 }, (_, index) =>
      formatInvoiceMonth(`2026-${String(index + 1).padStart(2, '0')}`),
    );

    expect(new Set(names).size).toBe(12);
    expect(names[1]).toBe('fev/2026');
    expect(names[8]).toBe('set/2026');
  });
});
