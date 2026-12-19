import {
  CreditCard,
  ArrowRightLeft,
  SlidersVertical,
  Check,
  ArrowLeft,
  PencilLine,
  RotateCw,
  Trash,
  House,
  LogOut,
  LockKeyhole,
  Plus,
  SlidersHorizontal,
  ShoppingBasket,
  ListChecks,
  Landmark,
  FileText,
  Car,
  Stethoscope,
  Ticket,
  Coffee,
  Store,
  BookOpen,
  Dog,
  CalendarSync,
  Briefcase,
  Sparkles,
  ChartLine,
  Shapes,
} from 'lucide-react';
import type { CategoryIconName } from '../../../../shared/categories';
import type { IconName } from '../../contract';
import type { LucideIcon } from 'lucide-react';

/** Thin stroke of the "Grafite" theme. */
export const ICON_STROKE_WIDTH = 1.8;

/** Semantic icon names mapped to this theme's drawings. */
export const icons: Record<IconName, LucideIcon> = {
  home: House,
  finances: Landmark,
  shopping: ShoppingBasket,
  chores: ListChecks,
  settings: SlidersHorizontal,
  add: Plus,
  logout: LogOut,
  lock: LockKeyhole,
  check: Check,
  delete: Trash,
  edit: PencilLine,
  refresh: RotateCw,
  back: ArrowLeft,
  transfer: ArrowRightLeft,
  adjustment: SlidersVertical,
  invoice: CreditCard,
  bills: FileText,
};

/** This theme's drawing of each category icon. */
export const categoryIcons: Record<CategoryIconName, LucideIcon> = {
  market: ShoppingBasket,
  home: House,
  bills: FileText,
  transport: Car,
  health: Stethoscope,
  leisure: Ticket,
  restaurant: Coffee,
  shopping: Store,
  education: BookOpen,
  pets: Dog,
  subscriptions: CalendarSync,
  salary: Briefcase,
  extra: Sparkles,
  yield: ChartLine,
  other: Shapes,
};
