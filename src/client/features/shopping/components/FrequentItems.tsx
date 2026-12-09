import type { ItemTemplate } from '../../../../shared/shopping';
import { ptBR } from '../../../i18n/pt-BR';

interface FrequentItemsProps {
  items: readonly ItemTemplate[];
  onAdd: (template: ItemTemplate) => void;
}

/** The items most bought here that are not pending: one tap adds one (COMP-07). Hidden when there are none. */
export function FrequentItems({ items, onAdd }: FrequentItemsProps) {
  if (items.length === 0) return null;
  const copy = ptBR.shopping;
  return (
    <section aria-label={copy.frequentHeading} className="flex flex-col gap-2">
      <h3 className="text-muted text-sm font-bold">{copy.frequentHeading}</h3>
      <ul className="flex flex-wrap gap-2">
        {items.map((template) => (
          <li key={template.name_key}>
            <button
              type="button"
              aria-label={copy.frequentAdd(template.name)}
              onClick={() => onAdd(template)}
              className="bg-icon-bg text-accent min-h-11 rounded-full px-4 font-bold"
            >
              {template.name}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
