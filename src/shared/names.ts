/** A name without the spaces around it or repeated inside it; accents and case stay as typed. */
export function cleanName(name: string): string {
  return name.trim().replaceAll(/\s+/gu, ' ');
}
