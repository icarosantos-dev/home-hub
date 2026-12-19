import { Icon } from '../../theme/Icon';

interface SectionHeaderProps {
  title: string;
  /** What the action on the right does, as written on the button (it also names the button for screen readers). */
  actionLabel: string;
  onAction: () => void;
}

/** The title of a section with its way to create something on the right: "Contas" and "+ Nova conta" (docs/08). */
export function SectionHeader({ title, actionLabel, onAction }: SectionHeaderProps) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h3 className="font-heading text-xl font-semibold">{title}</h3>
      <button
        type="button"
        className="text-link flex min-h-11 items-center gap-1 font-bold"
        onClick={onAction}
      >
        <Icon name="add" className="size-4" />
        {actionLabel}
      </button>
    </div>
  );
}
