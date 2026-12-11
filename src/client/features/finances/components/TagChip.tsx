import type { Tag } from '../../../../shared/tags';
import { MEMBER_COLOR_CLASSES } from '../../settings/member-color-classes';

/** The small dot that carries the color of a tag. */
export function TagDot({ color }: { color: Tag['color'] }) {
  return (
    <span
      aria-hidden
      className={`size-2 shrink-0 rounded-full ${MEMBER_COLOR_CLASSES[color] ?? ''}`}
    />
  );
}

/** A tag as read-only text, as on a row of the list (FIN-07). The name is plain text, never markup (SEG-03). */
export function TagChip({ tag }: { tag: Pick<Tag, 'name' | 'color'> }) {
  return (
    <span className="bg-icon-bg text-accent flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold">
      <TagDot color={tag.color} />
      <span className="truncate">{tag.name}</span>
    </span>
  );
}
