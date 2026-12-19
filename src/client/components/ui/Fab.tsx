import type { IconName } from '../../theme/contract';
import { Icon } from '../../theme/Icon';

interface FabProps {
  /** What the button does, read by screen readers. */
  label: string;
  onClick: () => void;
  icon?: IconName;
}

/** The round 48 px floating button above the navigation bar; each screen decides what it does (docs/08). */
export function Fab({ label, onClick, icon = 'add' }: FabProps) {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-10 mx-auto flex max-w-md justify-end px-4">
      <button
        type="button"
        aria-label={label}
        onClick={onClick}
        className="bg-fab text-on-fab shadow-card pointer-events-auto flex size-12 items-center justify-center rounded-pill"
      >
        <Icon name={icon} className="size-6" />
      </button>
    </div>
  );
}
