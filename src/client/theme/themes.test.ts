import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CATEGORY_ICONS } from '../../shared/categories';
import { contrastRatio, parseColor } from '../../shared/contrast';
import { THEME_IDS } from '../../shared/theme-ids';
import {
  REQUIRED_ICONS,
  REQUIRED_TOKENS,
  TEXT_CONTRAST_PAIRS,
  UI_CONTRAST_PAIRS,
} from './contract';
import { THEMES } from './themes';

const AA_TEXT = 4.5;
const AA_UI = 3;
/** One 8-bit step is 1/255; the hex is a rounding of the oklch background. */
const CHANNEL_TOLERANCE = 2 / 255;

/** Reads `--name: value;` declarations out of a theme stylesheet. */
function readTokens(css: string): Record<string, string> {
  const tokens: Record<string, string> = {};
  for (const declaration of css.split(';')) {
    const nameStart = declaration.lastIndexOf('--');
    const colon = declaration.indexOf(':', nameStart);
    if (nameStart === -1 || colon === -1) continue;
    tokens[declaration.slice(nameStart, colon).trim()] = declaration.slice(colon + 1).trim();
  }
  return tokens;
}

/** Takes the first color of a value, so a gradient is judged by its stops one at a time. */
function colorStops(value: string): string[] {
  return value.match(/oklch\([^)]*\)|#[0-9a-fA-F]{3,6}\b/g) ?? [];
}

describe.each(THEMES)('theme $meta.id', (theme) => {
  const css = readFileSync(`src/client/theme/themes/${theme.meta.id}/tokens.css`, 'utf8');
  const tokens = readTokens(css);

  it('TEMA-01: provides every token of the contract', () => {
    const missing = REQUIRED_TOKENS.filter((name) => tokens[name] === undefined);

    expect(missing).toEqual([]);
  });

  it('TEMA-01: provides every semantic icon of the contract', () => {
    const missing = REQUIRED_ICONS.filter((name) => theme.icons[name] === undefined);

    expect(missing).toEqual([]);
  });

  it('TEMA-01: provides a drawing for every category icon', () => {
    const missing = CATEGORY_ICONS.filter((name) => theme.categoryIcons[name] === undefined);

    expect(missing).toEqual([]);
  });

  it('TEMA-01: the browser bar color (theme-color) is the theme background, so no stripe of another theme shows', () => {
    const bar = parseColor(theme.meta.barColor);
    const background = parseColor(tokens['--theme-bg'] ?? '');

    for (const channel of ['r', 'g', 'b'] as const) {
      expect(Math.abs(bar[channel] - background[channel])).toBeLessThan(CHANNEL_TOLERANCE);
    }
  });

  it('TEMA-01: scopes its tokens to its own data-theme attribute', () => {
    expect(css).toContain(`[data-theme='${theme.meta.id}']`);
  });

  it('TEMA-01: text colors pass WCAG AA (4.5:1) on the surfaces they are used on', () => {
    for (const [foreground, background] of TEXT_CONTRAST_PAIRS) {
      for (const fg of colorStops(tokens[foreground] ?? '')) {
        for (const bg of colorStops(tokens[background] ?? '')) {
          expect(contrastRatio(fg, bg), `${foreground} on ${background}`).toBeGreaterThanOrEqual(
            AA_TEXT,
          );
        }
      }
    }
  });

  it('TEMA-01: icons and borders pass the 3:1 minimum for interface parts', () => {
    for (const [foreground, background] of UI_CONTRAST_PAIRS) {
      for (const fg of colorStops(tokens[foreground] ?? '')) {
        for (const bg of colorStops(tokens[background] ?? '')) {
          expect(contrastRatio(fg, bg), `${foreground} on ${background}`).toBeGreaterThanOrEqual(
            AA_UI,
          );
        }
      }
    }
  });
});

describe('theme registry', () => {
  it('TEMA-01: ships exactly tema-a and tema-b, with generic ids', () => {
    expect(THEMES.map((theme) => theme.meta.id)).toEqual(['tema-a', 'tema-b']);
  });
});

describe('theme ids shared with the server', () => {
  it('TEMA-01: the themes the app ships are exactly the ids the API accepts', () => {
    expect(THEMES.map((theme) => theme.meta.id)).toEqual([...THEME_IDS]);
  });
});
