import { choreStatus, type Chore, type ChoreStatus } from '../../../../shared/chores';
import { formatCalendarDate } from '../../../../shared/date';
import { ptBR } from '../../../i18n/pt-BR';
import { Icon } from '../../../theme/Icon';

const HIGHLIGHTS: Record<ChoreStatus, string> = {
  overdue: 'text-attention font-semibold',
  today: 'text-accent font-semibold',
  future: 'text-muted',
  undated: 'text-muted',
};

/** When the chore is due, in words: overdue and today are named, a future one shows its date (AF-03). */
function dueLabel(chore: Chore, status: ChoreStatus): string | null {
  const copy = ptBR.chores;
  if (chore.due_date === null) return null;
  if (status === 'today') return copy.today;
  const date = formatCalendarDate(chore.due_date);
  return status === 'overdue' ? copy.overdue(date) : date;
}

interface ChoreRowProps {
  chore: Chore;
  today: string;
  onDone: () => void;
  onEdit: () => void;
}

/** One chore of the list: a large check to mark it as done and, on the rest of the row, the way to edit it. */
export function ChoreRow({ chore, today, onDone, onEdit }: ChoreRowProps) {
  const copy = ptBR.chores;
  const status = choreStatus(chore, today);
  const details = [
    dueLabel(chore, status),
    chore.recurrence === null ? null : copy.recurrences[chore.recurrence],
  ].filter((part) => part !== null);
  return (
    <li className="border-line flex items-center border-b last:border-b-0">
      <button
        type="button"
        aria-label={copy.markDone(chore.title)}
        className="text-accent flex size-16 shrink-0 items-center justify-center"
        onClick={onDone}
      >
        <span className="border-accent flex size-9 items-center justify-center rounded-full border-2">
          <Icon name="check" className="size-5 opacity-30" />
        </span>
      </button>
      <button
        type="button"
        aria-label={copy.edit(chore.title)}
        className="flex min-h-16 min-w-0 flex-1 flex-col justify-center py-2 pr-4 text-left"
        onClick={onEdit}
      >
        <span className="font-semibold break-words">{chore.title}</span>
        {details.length > 0 && (
          <span className={`text-sm ${HIGHLIGHTS[status]}`}>{details.join(' · ')}</span>
        )}
      </button>
    </li>
  );
}
