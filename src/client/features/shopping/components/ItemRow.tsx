import { formatAmount, type ShoppingItem } from '../../../../shared/shopping';
import { ptBR } from '../../../i18n/pt-BR';
import { Icon } from '../../../theme/Icon';
import { useSwipeToDelete } from '../hooks/useSwipeToDelete';

interface ItemRowProps {
  item: ShoppingItem;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

/** One item: a big check, the name (tap to edit), quantity and note; dragging it to the side deletes it (COMP-04, COMP-11). */
export function ItemRow({ item, onToggle, onEdit, onDelete }: ItemRowProps) {
  const copy = ptBR.shopping;
  const swipe = useSwipeToDelete(onDelete);
  const bought = item.checked_at !== null;
  const amount = formatAmount(item.quantity, item.unit);
  return (
    <li
      {...swipe}
      className="border-line relative flex touch-pan-y items-center gap-3 border-b p-2 pr-4 last:border-b-0"
    >
      <button
        type="button"
        aria-label={bought ? copy.unmark(item.name) : copy.markBought(item.name)}
        aria-pressed={bought}
        onClick={onToggle}
        className={`relative z-10 flex size-12 shrink-0 items-center justify-center rounded-pill border-2 ${
          bought ? 'bg-accent text-on-accent border-accent' : 'border-line text-transparent'
        }`}
      >
        <Icon name="check" className="size-6" />
      </button>
      <div className="flex min-w-0 flex-1 flex-col">
        <button
          type="button"
          aria-label={copy.editItem(item.name)}
          onClick={onEdit}
          className={`min-h-11 text-left font-semibold after:absolute after:inset-0 after:content-[''] ${
            bought ? 'text-muted line-through' : ''
          }`}
        >
          {item.name}
        </button>
        {amount !== '' && <span className="text-muted text-sm">{amount}</span>}
        {item.note !== null && <span className="text-muted text-sm">{item.note}</span>}
      </div>
    </li>
  );
}
