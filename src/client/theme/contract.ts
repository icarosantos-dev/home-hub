import type { LucideIcon } from 'lucide-react';
import type { CategoryIconName } from '../../shared/categories';

/** Every CSS token a theme must define (TEMA-01). Components only use these, through Tailwind. */
export const REQUIRED_TOKENS = [
  '--theme-bg',
  '--theme-surface',
  '--theme-text',
  '--theme-text-muted',
  '--theme-accent',
  '--theme-on-accent',
  '--theme-link',
  '--theme-tab-indicator',
  '--theme-icon-bg',
  '--theme-attention',
  '--theme-success',
  '--theme-border',
  '--theme-balance',
  '--theme-on-balance',
  '--theme-balance-glow',
  '--theme-fab',
  '--theme-on-fab',
  '--theme-radius-card',
  '--theme-radius-control',
  '--theme-radius-pill',
  '--theme-border-width',
  '--theme-shadow-card',
  '--theme-font-heading',
  '--theme-font-body',
] as const;

/** Semantic icon names; components say what the icon means, the theme decides how it looks. */
export const REQUIRED_ICONS = [
  'home',
  'finances',
  'shopping',
  'chores',
  'settings',
  'add',
  'logout',
  'lock',
  'check',
  'delete',
  'edit',
  'refresh',
  'back',
  'bills',
  'transfer',
  'adjustment',
  'invoice',
] as const;

export type IconName = (typeof REQUIRED_ICONS)[number];

/** Text and background pairs that must reach WCAG AA (4.5:1) in every theme. */
export const TEXT_CONTRAST_PAIRS: readonly (readonly [string, string])[] = [
  ['--theme-text', '--theme-bg'],
  ['--theme-text', '--theme-surface'],
  ['--theme-text-muted', '--theme-bg'],
  ['--theme-text-muted', '--theme-surface'],
  ['--theme-accent', '--theme-surface'],
  ['--theme-accent', '--theme-bg'],
  ['--theme-link', '--theme-surface'],
  ['--theme-link', '--theme-bg'],
  ['--theme-on-accent', '--theme-accent'],
  ['--theme-attention', '--theme-surface'],
  ['--theme-success', '--theme-surface'],
  ['--theme-on-balance', '--theme-balance'],
  ['--theme-on-fab', '--theme-fab'],
];

/** Icon and shape pairs that must reach 3:1 (WCAG non-text contrast). */
export const UI_CONTRAST_PAIRS: readonly (readonly [string, string])[] = [
  ['--theme-accent', '--theme-icon-bg'],
  ['--theme-tab-indicator', '--theme-surface'],
];

export interface ThemeMeta {
  id: string;
  name: string;
  /** Hex color of the browser bar (`theme-color`): the theme background, so no stripe of another theme shows (TEMA-01). */
  barColor: string;
}

export interface ThemeDefinition {
  meta: ThemeMeta;
  icons: Record<IconName, LucideIcon>;
  /** The drawing of each category icon (FIN-06). */
  categoryIcons: Record<CategoryIconName, LucideIcon>;
  /** Stroke weight of this theme's icons. */
  iconStrokeWidth: number;
}
