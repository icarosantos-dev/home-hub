import type { CategoryIconName } from '../../shared/categories';
import { CATEGORY_DRAWINGS } from './themes/category-icons';
import { useTheme } from './ThemeProvider';

/** The icon of a category, hidden from screen readers; an icon this app version does not know shows as "other". */
export function CategoryIcon({ name, className }: { name: CategoryIconName; className?: string }) {
  const { iconStrokeWidth } = useTheme();
  const Drawing = CATEGORY_DRAWINGS[name] ?? CATEGORY_DRAWINGS.other;
  return <Drawing aria-hidden="true" className={className} strokeWidth={iconStrokeWidth} />;
}
