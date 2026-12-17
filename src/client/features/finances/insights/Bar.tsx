/** How wide, in percent of the track, the smallest amount above zero is drawn, so it does not look like nothing. */
const SMALLEST_VISIBLE_PERCENT = 1.5;
const FULL_PERCENT = 100;

interface BarProps {
  cents: number;
  /** What a full track stands for: the largest amount among the bars being compared. */
  maxCents: number;
  /** The Tailwind fill of the bar. */
  fillClass: string;
}

/**
 * A horizontal bar for an amount that is also printed next to it, so it is hidden from screen readers. Drawn in SVG
 * because the length is then an attribute: the CSP allows no inline styles.
 */
export function Bar({ cents, maxCents, fillClass }: BarProps) {
  const share = maxCents > 0 ? (cents / maxCents) * FULL_PERCENT : 0;
  const width = cents > 0 ? Math.max(share, SMALLEST_VISIBLE_PERCENT) : 0;
  return (
    <svg aria-hidden="true" className="block h-2 w-full">
      <rect width="100%" height="100%" rx="4" className="fill-icon-bg" />
      {width > 0 && (
        <rect data-testid="bar" width={`${width}%`} height="100%" rx="4" className={fillClass} />
      )}
    </svg>
  );
}
