import type { CategoryIconName } from '../../shared/categories';
import { useTheme } from './ThemeProvider';

/**
 * Draws a category icon with the active theme's drawing and stroke, hidden from screen readers; an icon this app
 * version does not know shows as "other".
 */
export function CategoryIcon({ name, className }: { name: CategoryIconName; className?: string }) {
  const theme = useTheme();
  const Drawing = theme.categoryIcons[name] ?? theme.categoryIcons.other;
  return <Drawing aria-hidden="true" className={className} strokeWidth={theme.iconStrokeWidth} />;
}
