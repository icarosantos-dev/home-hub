import { formatAmount, sumQuantity, type DuplicateMatch } from '../../../../shared/shopping';
import { ptBR } from '../../../i18n/pt-BR';

interface DuplicateNoticeProps {
  match: DuplicateMatch;
  /** The quantity being added, to offer the sum. */
  addedQuantity: number | null;
  onSum: () => void;
  onAddAnyway: () => void;
  onCancel: () => void;
}

/** Tells that the item is already pending: offers to sum when the units allow, to add anyway, or to cancel (COMP-08). */
export function DuplicateNotice({
  match,
  addedQuantity,
  onSum,
  onAddAnyway,
  onCancel,
}: DuplicateNoticeProps) {
  const copy = ptBR.shopping;
  const { item } = match;
  const message = copy.duplicateHere(item.name, formatAmount(item.quantity, item.unit));
  const total =
    match.kind === 'sum' && item.quantity !== null && addedQuantity !== null
      ? formatAmount(sumQuantity(item.quantity, addedQuantity), item.unit)
      : null;
  const buttonClass = 'min-h-12 rounded-control px-5 font-bold';
  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/40">
      <div
        role="alertdialog"
        aria-label={message}
        className="bg-surface rounded-card flex w-full max-w-md flex-col gap-3 p-5"
      >
        <p className="font-semibold">{message}</p>
        <div className="flex flex-wrap gap-3">
          {total !== null && (
            <button
              type="button"
              className={`${buttonClass} bg-accent text-on-accent`}
              onClick={onSum}
            >
              {copy.sumTo(total)}
            </button>
          )}
          <button
            type="button"
            className={`${buttonClass} bg-icon-bg text-accent`}
            onClick={onAddAnyway}
          >
            {copy.addAnyway}
          </button>
          <button type="button" className={`${buttonClass} text-accent`} onClick={onCancel}>
            {copy.cancel}
          </button>
        </div>
      </div>
    </div>
  );
}
