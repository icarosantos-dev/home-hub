const FORMULA_STARTS = ['=', '+', '-', '@', '\t', '\r'];
const NEEDS_QUOTES = /[",\r\n]/;
const LINE_END = '\r\n';

/** Makes one cell: null is empty, text a spreadsheet could run as a formula gets an apostrophe (SEG-03), CSV quoting applies. */
function toCell(value: string | number | null): string {
  if (value === null) return '';
  if (typeof value === 'number') return String(value);
  const safe = FORMULA_STARTS.some((start) => value.startsWith(start)) ? `'${value}` : value;
  return NEEDS_QUOTES.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** Writes rows as CSV (RFC 4180, CRLF line ends) with the given columns in the given order (GER-05). */
export function toCsv(
  columns: readonly string[],
  rows: readonly Record<string, string | number | null>[],
): string {
  const lines = [columns.join(',')];
  for (const row of rows)
    lines.push(columns.map((column) => toCell(row[column] ?? null)).join(','));
  return lines.join(LINE_END) + LINE_END;
}
