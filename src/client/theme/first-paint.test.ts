import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { THEME_STORAGE_KEY } from './storage';
import { THEMES } from './themes';

const html = readFileSync('index.html', 'utf8');

describe('index.html first paint', () => {
  it('TEMA-02: the page covers the whole screen, so the safe-area insets of the bars and sheets have a value', () => {
    expect(html).toContain('viewport-fit=cover');
  });

  it('TEMA-02: starts with the configured default theme, so there is no unthemed flash', () => {
    expect(html).toContain('data-theme="%APP_DEFAULT_THEME%"');
  });

  it('TEMA-02: a tiny inline script applies the remembered theme before React renders', () => {
    const script = html.slice(html.indexOf('<script>'), html.indexOf('</script>'));

    expect(script).toContain(THEME_STORAGE_KEY);
    for (const theme of THEMES) expect(script).toContain(theme.meta.id);
    expect(script).toContain('dataset.theme');
  });

  it('TEMA-02: the same script colors the browser bar with the remembered theme, so a stripe of the other theme never shows', () => {
    const script = html.slice(html.indexOf('<script>'), html.indexOf('</script>'));

    expect(script).toContain('theme-color');
    for (const theme of THEMES) expect(script).toContain(theme.meta.barColor);
  });

  it('SEG-03: the inline script is a single static block (its hash goes into the CSP)', () => {
    expect(html.match(/<script>/g)).toHaveLength(1);
  });
});
