/** The largest number the badge spells out; above it the four tabs would not fit a narrow phone. */
const LARGEST_SHOWN = 9;

/** What a tab has waiting: how many things, and the sentence that says it to a screen reader. */
export interface TabAttention {
  /** Names the badge in test ids and in the id of its description, so two tabs never share one. */
  name: string;
  count: number;
  description: string;
}

/** The id of the sentence that describes the badge of a tab; the tab points to it. */
export function badgeDescriptionId(attention: TabAttention): string {
  return `${attention.name}-badge-description`;
}

/**
 * The number over the icon of a tab (AF-06, FIN-21). Hidden from the accessible name, so the tab keeps its name; a
 * screen reader gets the sentence as the tab's description instead.
 */
export function TabBadge({ attention }: { attention: TabAttention }) {
  const { count } = attention;
  return (
    <span aria-hidden="true">
      <span
        data-testid={`${attention.name}-badge`}
        className="bg-attention text-surface absolute top-1 left-1/2 ml-1 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] leading-none tabular-nums"
      >
        {count > LARGEST_SHOWN ? `${LARGEST_SHOWN}+` : count}
      </span>
      <span id={badgeDescriptionId(attention)} hidden>
        {attention.description}
      </span>
    </span>
  );
}
