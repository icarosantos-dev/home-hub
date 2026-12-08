import type { MEMBER_COLORS } from '../../../shared/member-colors';

/**
 * Background class of each identification color. Written out in full so Tailwind sees every class, and
 * because the strict CSP forbids the `style` attribute (SEG-03).
 */
export const MEMBER_COLOR_CLASSES: Record<(typeof MEMBER_COLORS)[number], string> = {
  '#c2185b': 'bg-[#c2185b]',
  '#00796b': 'bg-[#00796b]',
  '#1565c0': 'bg-[#1565c0]',
  '#ef6c00': 'bg-[#ef6c00]',
  '#6a1b9a': 'bg-[#6a1b9a]',
  '#558b2f': 'bg-[#558b2f]',
  '#c62828': 'bg-[#c62828]',
  '#455a64': 'bg-[#455a64]',
};
