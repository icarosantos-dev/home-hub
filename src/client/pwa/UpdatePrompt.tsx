import { ptBR } from '../i18n/pt-BR';

interface UpdatePromptProps {
  updateAvailable: boolean;
  onUpdate: () => void;
}

/** Banner for a new app version: the update only happens when the person taps, never under their hands (docs/06). */
export function UpdatePrompt({ updateAvailable, onUpdate }: UpdatePromptProps) {
  if (!updateAvailable) return null;
  return (
    <div
      role="status"
      className="bg-surface shadow-card rounded-card fixed inset-x-3 top-3 z-10 mx-auto flex max-w-md items-center justify-between gap-3 p-3"
    >
      <span className="text-sm font-semibold">{ptBR.pwa.updateAvailable}</span>
      <button
        type="button"
        onClick={onUpdate}
        className="bg-accent text-on-accent min-h-11 rounded-control px-5 text-sm font-bold"
      >
        {ptBR.pwa.update}
      </button>
    </div>
  );
}
