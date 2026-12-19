import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Transaction } from '../../../../shared/transactions';
import { MonthSummaryCard } from './MonthSummaryCard';

const MONTH = '2026-03';
vi.mock('../hooks/useCurrentMonth', () => ({ useCurrentMonth: () => MONTH }));

/** A confirmed transaction of the month, of the given kind and amount. */
function tx(kind: 'income' | 'expense', amountCents: number): Transaction {
  return {
    id: `${kind}-${amountCents}`,
    kind,
    amount_cents: amountCents,
    date: '2026-03-10',
    account_id: 'wallet',
    to_account_id: null,
    category_id: null,
    member_id: 'member-a',
    description: null,
    status: 'confirmed',
    created_at: '2026-03-10T10:00:00.000Z',
  };
}

describe('FIN-10: the month summary bar', () => {
  it('is a plain neutral bar, with no green or red part, when nothing moved in the month', () => {
    render(<MonthSummaryCard transactions={[]} timeZone="America/Sao_Paulo" />);

    const bar = screen.getByTestId('income-expense-bar');
    expect(bar.className).toContain('bg-icon-bg');
    expect(bar.firstElementChild).toBeNull();
  });

  it('splits the bar between income and expenses in proportion, and keeps the values written', () => {
    render(
      <MonthSummaryCard
        transactions={[tx('income', 300_000), tx('expense', 100_000)]}
        timeZone="America/Sao_Paulo"
      />,
    );

    const bar = screen.getByTestId('income-expense-bar');
    expect(bar.getAttribute('aria-hidden')).toBe('true');
    expect(bar.firstElementChild?.getAttribute('style')).toContain('width: 75%');
    expect(screen.getByText(/3\.000,00/)).toBeTruthy();
    expect(screen.getByText(/1\.000,00/)).toBeTruthy();
  });
});
