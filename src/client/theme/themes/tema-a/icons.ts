import {
  ArrowLeftRight,
  Scale,
  CreditCard,
  Check,
  ChevronLeft,
  Pencil,
  RefreshCw,
  Trash2,
  Home,
  LogOut,
  Lock,
  Plus,
  Settings,
  ShoppingCart,
  SquareCheck,
  Wallet,
  Receipt,
  Bus,
  HeartPulse,
  Clapperboard,
  UtensilsCrossed,
  ShoppingBag,
  GraduationCap,
  PawPrint,
  Repeat,
  Banknote,
  Gift,
  TrendingUp,
  Tag,
} from 'lucide-react';
import type { CategoryIconName } from '../../../../shared/categories';
import type { IconName } from '../../contract';
import type { LucideIcon } from 'lucide-react';

/** Rounded, heavier stroke of the "Rosa" theme. */
export const ICON_STROKE_WIDTH = 2.4;

/** Semantic icon names mapped to this theme's drawings. */
export const icons: Record<IconName, LucideIcon> = {
  home: Home,
  finances: Wallet,
  shopping: ShoppingCart,
  chores: SquareCheck,
  settings: Settings,
  add: Plus,
  logout: LogOut,
  lock: Lock,
  check: Check,
  delete: Trash2,
  edit: Pencil,
  refresh: RefreshCw,
  back: ChevronLeft,
  transfer: ArrowLeftRight,
  adjustment: Scale,
  invoice: CreditCard,
  bills: Receipt,
};

/** This theme's drawing of each category icon. */
export const categoryIcons: Record<CategoryIconName, LucideIcon> = {
  market: ShoppingCart,
  home: Home,
  bills: Receipt,
  transport: Bus,
  health: HeartPulse,
  leisure: Clapperboard,
  restaurant: UtensilsCrossed,
  shopping: ShoppingBag,
  education: GraduationCap,
  pets: PawPrint,
  subscriptions: Repeat,
  salary: Banknote,
  extra: Gift,
  yield: TrendingUp,
  other: Tag,
};
