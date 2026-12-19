import { Link } from 'react-router';
import type { IconName } from '../../theme/contract';
import { Icon } from '../../theme/Icon';

interface ShortcutCardProps {
  to: string;
  /** The icon of the screen it leads to; hidden from screen readers, since the text says the same. */
  icon: IconName;
  title: string;
  subtitle: string;
  /** The accessible name, when it should say more than the two lines do; the text itself is used otherwise. */
  label?: string;
}

/** A card on Início that leads to another screen: the icon of that screen, its name and one line saying what is waiting there (docs/08). */
export function ShortcutCard({ to, icon, title, subtitle, label }: ShortcutCardProps) {
  return (
    <Link
      to={to}
      aria-label={label}
      className="bg-surface shadow-card rounded-card flex min-h-16 items-center gap-3 px-4 py-3"
    >
      <span className="bg-icon-bg text-accent flex size-10 shrink-0 items-center justify-center rounded-full">
        <Icon name={icon} className="size-5" />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="font-heading text-lg font-semibold">{title}</span>
        <span className="text-muted text-sm">{subtitle}</span>
      </span>
    </Link>
  );
}
