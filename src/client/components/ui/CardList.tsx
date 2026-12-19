import type { ReactNode } from 'react';

interface CardListProps {
  /** Accessible name of the list. */
  label: string;
  /** The rows: `<li>` elements that draw only their own divider (`border-line border-b last:border-b-0`); the card comes from here. */
  children: ReactNode;
}

/**
 * A list drawn as one card with a divider between rows, as the statement of Finanças, Compras and Afazeres (docs/08).
 * It owns the background, the corners and the clipping, so its rows must be `li` with a divider and nothing else; the
 * keyboard focus of a row is drawn inward, because the rounded corners clip whatever would sit outside.
 */
export function CardList({ label, children }: CardListProps) {
  return (
    <ul
      aria-label={label}
      className="bg-surface shadow-card rounded-card flex flex-col overflow-hidden [&_:focus-visible]:outline-offset-[-2px]"
    >
      {children}
    </ul>
  );
}
