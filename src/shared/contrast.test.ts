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

/** Reference sRGB values for oklch colors, computed outside this code with the published OKLab matrices. */
const OKLCH_REFERENCES: [string, [number, number, number]][] = [
  ['oklch(0.7 0.15 150)', [0.2984, 0.7207, 0.4167]],
  ['oklch(0.5 0.2 30)', [0.731, 0.0523, 0.0028]],
  ['oklch(0.3 0.05 260)', [0.1204, 0.18, 0.2778]],
  ['oklch(0.9 0.02 90)', [0.8902, 0.8695, 0.8135]],
  ['oklch(0.8 0.1 330)', [0.8892, 0.6526, 0.8648]],
  ['oklch(0.15 0.003 260)', [0.0407, 0.0438, 0.0487]],
  ['oklch(0.1 0.01 250)', [0.0078, 0.0137, 0.022]],
  ['oklch(0.452 0.313 264.05)', [0, 0.0019, 0.9995]],
  ['oklch(0.866 0.294 142.5)', [0.0166, 0.999, 0.0151]],
];
const CHANNEL_PRECISION = 3;

describe('parseColor in detail', () => {
  it.each(OKLCH_REFERENCES)(
    'TEMA-01: %s converts to the reference sRGB values',
    (text, [r, g, b]) => {
      const color = parseColor(text);

      expect(color.r).toBeCloseTo(r, CHANNEL_PRECISION);
      expect(color.g).toBeCloseTo(g, CHANNEL_PRECISION);
      expect(color.b).toBeCloseTo(b, CHANNEL_PRECISION);
    },
  );

  it('TEMA-01: ignores spaces around the color, extra spaces inside it and letter case', () => {
    expect(parseColor('  #FFF  ')).toEqual({ r: 1, g: 1, b: 1 });
    expect(parseColor('  OKLCH(  0.5   0.2   30  )  ')).toEqual(parseColor('oklch(0.5 0.2 30)'));
  });

  it('TEMA-01: a 3 digit hex repeats each digit and a 6 digit hex reads the pairs', () => {
    expect(parseColor('#1a2')).toEqual(parseColor('#11aa22'));
    expect(parseColor('#336699')).toEqual({ r: 0.2, g: 0.4, b: 0.6 });
  });

  it.each(['#12', '#1234', '#12345', '#1234567', '#', '#ggg', '#12g456', '#1g3'])(
    'TEMA-01: refuses the hex color %s and names it in the error',
    (text) => {
      expect(() => parseColor(text)).toThrow(`Unsupported color: ${text}`);
    },
  );

  it.each([
    'oklch(0.5 0.2)',
    'oklch(0.5 0.2 30 1)',
    'oklch(abc 0.2 30)',
    'oklch(0.5 abc 30)',
    'oklch(0.5 0.2 abc)',
    'oklch()',
    'oklch(0.5 0.2 30',
    'lab(0.5 0.2 30)',
    'RGB(0, 0, 0)',
    'rebeccapurple',
    '',
  ])('TEMA-01: refuses %j and names it, as written, in the error', (text) => {
    expect(() => parseColor(text)).toThrow(`Unsupported color: ${text}`);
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
    expect(relativeLuminance({ r: 0.5, g: 0.5, b: 0.5 })).toBeCloseTo(0.21404114, 6);
  });

  it('TEMA-01: very dark channels use the linear part of the sRGB curve', () => {
    const nearBlack = relativeLuminance(parseColor('#0a0a0a'));

    expect(nearBlack).toBeCloseTo(0.00303527, 7);
  });

  it('TEMA-01: weights the channels as WCAG does (green most, blue least)', () => {
    expect(relativeLuminance({ r: 1, g: 0, b: 0 })).toBeCloseTo(0.2126, 6);
    expect(relativeLuminance({ r: 0, g: 1, b: 0 })).toBeCloseTo(0.7152, 6);
    expect(relativeLuminance({ r: 0, g: 0, b: 1 })).toBeCloseTo(0.0722, 6);
  });

  it('TEMA-01: contrast of known pairs matches the published values', () => {
    expect(contrastRatio('#777777', '#ffffff')).toBeCloseTo(4.48, 2);
    expect(contrastRatio('#767676', '#ffffff')).toBeCloseTo(4.54, 2);
    expect(contrastRatio('#ffffff', '#767676')).toBeCloseTo(4.54, 2);
  });
});
