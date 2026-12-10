/** Cents in one real. */
const CENTS_PER_UNIT = 100;

/** Largest amount accepted, either sign: R$ 1 billion, far above a home and still an exact integer (SEG-02). */
export const MAX_AMOUNT_CENTS = 100_000_000_000;

/** Digits, either plain or in groups of three split by dots, then at most two decimals after a comma. */
const AMOUNT = /^(-?)(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/;

const currencyFormat = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const decimalFormat = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Reads an amount typed in pt-BR ("1.234,56") as whole cents, or null when it is not one (FIN-01). */
export function parseCents(text: string): number | null {
  const match = AMOUNT.exec(text.trim());
  if (match === null) return null;
  const [, sign, units = '', decimals = ''] = match;
  const cents =
    Number(units.replaceAll('.', '')) * CENTS_PER_UNIT + Number(decimals.padEnd(2, '0'));
  if (cents > MAX_AMOUNT_CENTS) return null;
  return sign === '-' && cents > 0 ? -cents : cents;
}

/** Cents as Brazilian reais, e.g. "R$ 1.234,56" (GER-01). */
export function formatCents(cents: number): string {
  return currencyFormat.format(cents / CENTS_PER_UNIT);
}

/** The size of an amount the way it is typed, without sign or currency, to fill an input. */
export function formatCentsForInput(cents: number): string {
  return decimalFormat.format(Math.abs(cents) / CENTS_PER_UNIT);
}
