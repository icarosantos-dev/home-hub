import {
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
} from 'lucide-react';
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
};
