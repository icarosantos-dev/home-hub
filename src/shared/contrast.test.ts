import { describe, expect, it } from 'vitest';
import { contrastRatio, parseColor, relativeLuminance } from './contrast';

describe('parseColor', () => {
  it('TEMA-01: reads 3 and 6 digit hex colors', () => {
    expect(parseColor('#fff')).toEqual({ r: 1, g: 1, b: 1 });
    expect(parseColor('#000000')).toEqual({ r: 0, g: 0, b: 0 });
    expect(parseColor('#ff0000')).toEqual({ r: 1, g: 0, b: 0 });
  });

  it('TEMA-01: reads oklch colors, including white and black', () => {
    const white = parseColor('oklch(1 0 0)');
    const black = parseColor('oklch(0 0 0)');

    expect(white.r).toBeCloseTo(1, 2);
    expect(white.g).toBeCloseTo(1, 2);
    expect(white.b).toBeCloseTo(1, 2);
    expect(black).toEqual({ r: 0, g: 0, b: 0 });
  });

  it('TEMA-01: an oklch red lands near sRGB red', () => {
    const red = parseColor('oklch(0.628 0.2577 29.23)');

    expect(red.r).toBeCloseTo(1, 1);
    expect(red.g).toBeLessThan(0.05);
    expect(red.b).toBeLessThan(0.05);
  });

  it('TEMA-01: rejects formats it does not understand instead of guessing', () => {
    expect(() => parseColor('rebeccapurple')).toThrow();
    expect(() => parseColor('#12')).toThrow();
  });
});

describe('contrast', () => {
  it('TEMA-01: black on white is 21:1 and a color on itself is 1:1', () => {
    expect(contrastRatio('#000', '#fff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#777', '#777')).toBeCloseTo(1, 5);
  });

  it('TEMA-01: the ratio does not depend on the order of the colors', () => {
    expect(contrastRatio('#123456', '#fedcba')).toBeCloseTo(
      contrastRatio('#fedcba', '#123456'),
      10,
    );
  });

  it('TEMA-01: relative luminance follows WCAG for mid grey', () => {
    expect(relativeLuminance({ r: 0.5, g: 0.5, b: 0.5 })).toBeCloseTo(0.214, 3);
  });
});
