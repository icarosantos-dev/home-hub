import { ptBR } from '../../../i18n/pt-BR';
import type { UndoOffer } from '../hooks/useUndo';

interface UndoToastProps {
  offer: UndoOffer | null;
  onUndo: () => void;
}

/** The message with "Desfazer" shown for 5 seconds after clearing or deleting (COMP-05, COMP-11). */
export function UndoToast({ offer, onUndo }: UndoToastProps) {
  if (offer === null) return null;
  return (
    <div
      role="status"
      className="bg-ink text-bg shadow-card rounded-card fixed inset-x-3 bottom-44 z-10 mx-auto flex max-w-sm items-center justify-between gap-3 px-5 py-3"
    >
      <span>{offer.message}</span>
      {offer.undo !== undefined && (
        <button type="button" className="min-h-11 px-3 font-bold underline" onClick={onUndo}>
          {ptBR.shopping.undo}
        </button>
      )}
    </div>
  );
}
