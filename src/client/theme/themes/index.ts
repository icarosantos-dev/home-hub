import type { ThemeDefinition } from '../contract';
import {
  ICON_STROKE_WIDTH as strokeA,
  categoryIcons as categoryIconsA,
  icons as iconsA,
} from './tema-a/icons';
import {
  ICON_STROKE_WIDTH as strokeB,
  categoryIcons as categoryIconsB,
  icons as iconsB,
} from './tema-b/icons';
import './tema-a/tokens.css';
import './tema-b/tokens.css';

/** Both themes ship together in the app (they are small); each user picks one (TEMA-01). */
export const THEMES: readonly ThemeDefinition[] = [
  {
    meta: { id: 'tema-a', name: 'Rosa', barColor: '#ffeff7' },
    icons: iconsA,
    categoryIcons: categoryIconsA,
    iconStrokeWidth: strokeA,
  },
  {
    meta: { id: 'tema-b', name: 'Grafite', barColor: '#0a0b0c' },
    icons: iconsB,
    categoryIcons: categoryIconsB,
    iconStrokeWidth: strokeB,
  },
];
