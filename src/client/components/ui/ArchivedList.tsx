import type { ReactNode } from 'react';

interface ArchivedListProps<Item> {
  /** Anything else one item offers besides coming back. */
  extra?: (item: Item) => ReactNode;
  heading: string;
  items: Item[];
  buttonText: string;
  /** Accessible name of the button of one item. */
  buttonLabel: (name: string) => string;
  onRestore: (item: Item) => void;
}

/** What was put away, with the way back; hidden when there is nothing (FIN-01, FIN-06). */
export function ArchivedList<Item extends { id: string; name: string }>({
  heading,
  items,
  buttonText,
  buttonLabel,
  onRestore,
  extra,
}: ArchivedListProps<Item>) {
  if (items.length === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <h3 className="font-heading text-lg font-semibold">{heading}</h3>
      <ul aria-label={heading} className="flex flex-col gap-2">
        {items.map((item) => (
          <li key={item.id} className="text-muted flex items-center justify-between gap-3">
            <span className="min-w-0 flex-1 break-words">{item.name}</span>
            {extra?.(item)}
            <button
              type="button"
              aria-label={buttonLabel(item.name)}
              className="text-accent min-h-11 shrink-0 px-3 font-bold"
              onClick={() => onRestore(item)}
            >
              {buttonText}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
