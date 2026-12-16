import { ptBR } from '../../../i18n/pt-BR';

/** The largest number the badge spells out; above it the four tabs would not fit a narrow phone. */
const LARGEST_SHOWN = 9;

/** Id of the sentence that describes the badge to a screen reader; the tab points to it. */
export const CHORES_BADGE_DESCRIPTION_ID = 'chores-badge-description';

/**
 * The number over the Afazeres icon (AF-06). Hidden from the accessible name, so the tab is still called "Afazeres";
 * a screen reader gets the sentence as the tab's description instead.
 */
export function ChoresTabBadge({ count }: { count: number }) {
  return (
    <span aria-hidden="true">
      <span
        data-testid="chores-badge"
        className="bg-attention text-surface absolute top-1 left-1/2 ml-1 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] leading-none tabular-nums"
      >
        {count > LARGEST_SHOWN ? `${LARGEST_SHOWN}+` : count}
      </span>
      <span id={CHORES_BADGE_DESCRIPTION_ID} hidden>
        {ptBR.chores.attention(count)}
      </span>
    </span>
  );
}
