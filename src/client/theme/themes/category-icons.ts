import {
  Banknote,
  Bus,
  Clapperboard,
  Gift,
  GraduationCap,
  HeartPulse,
  House,
  PawPrint,
  Receipt,
  Repeat,
  ShoppingBag,
  ShoppingCart,
  Tag,
  TrendingUp,
  UtensilsCrossed,
  type LucideIcon,
} from 'lucide-react';
import type { CategoryIconName } from '../../../shared/categories';

/** One drawing per meaning, the same in every theme; only the stroke follows the theme. */
export const CATEGORY_DRAWINGS: Record<CategoryIconName, LucideIcon> = {
  market: ShoppingCart,
  home: House,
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
