/** A name without the spaces around it or repeated inside it; accents and case stay as typed. */
export function cleanName(name: string): string {
  return name.trim().replaceAll(/\s+/gu, ' ');
}

/** The name as compared: lower case, without accents, spaces trimmed and collapsed (COMP-06, COMP-07, COMP-08, FIN-07). */
export function normalizeName(name: string): string {
  return name
    .normalize('NFD')
    .replaceAll(/\p{M}/gu, '')
    .toLowerCase()
    .trim()
    .split(/\s+/u)
    .join(' ');
}
