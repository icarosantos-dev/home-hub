import {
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
} from 'lucide-react';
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
};
