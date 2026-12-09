/** An sRGB color with each channel between 0 and 1 (gamma-encoded, as in CSS). */
export interface Rgb {
  r: number;
  g: number;
  b: number;
}

const HEX_SHORT_LENGTH = 3;
const HEX_LONG_LENGTH = 6;
const HEX_RADIX = 16;
const OKLCH_PARTS = 3;
const GAMMA_THRESHOLD = 0.0031308;
const DEGREES_TO_RADIANS = Math.PI / 180;

/** Keeps a channel inside the sRGB gamut. */
function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/** Applies the sRGB transfer curve to a linear channel. */
function encodeChannel(linear: number): number {
  // Stryker disable next-line EqualityOperator: the two parts of the curve meet at the threshold, so `<` and `<=` give the same value.
  return linear <= GAMMA_THRESHOLD ? 12.92 * linear : 1.055 * linear ** (1 / 2.4) - 0.055;
}

/** Removes the sRGB transfer curve from an encoded channel. */
function decodeChannel(encoded: number): number {
  // Stryker disable next-line EqualityOperator: the two parts of the curve meet at the threshold, so `<` and `<=` give the same value.
  return encoded <= 0.04045 ? encoded / 12.92 : ((encoded + 0.055) / 1.055) ** 2.4;
}

/** Reads two hex digits of a 6-digit color as a channel between 0 and 1. */
function hexChannel(sixDigits: string, start: number): number {
  return Number.parseInt(sixDigits.slice(start, start + 2), HEX_RADIX) / 255;
}

/** Reads `#rgb` or `#rrggbb`. */
function parseHex(text: string): Rgb {
  const digits = text.slice(1);
  const isHex = [...digits].every((char) => Number.isInteger(Number.parseInt(char, HEX_RADIX)));
  if (!isHex || (digits.length !== HEX_SHORT_LENGTH && digits.length !== HEX_LONG_LENGTH)) {
    throw new Error(`Unsupported color: ${text}`);
  }
  const full =
    digits.length === HEX_SHORT_LENGTH ? [...digits].map((char) => char + char).join('') : digits;
  return { r: hexChannel(full, 0), g: hexChannel(full, 2), b: hexChannel(full, 4) };
}

/** Reads `oklch(L C H)` and converts it to sRGB, clipping colors outside the gamut. */
function parseOklch(text: string): Rgb {
  const parts = text.slice('oklch('.length, -1).trim().split(/\s+/).map(Number);
  if (parts.length !== OKLCH_PARTS || parts.some(Number.isNaN)) {
    throw new Error(`Unsupported color: ${text}`);
  }
  const [lightness, chroma, hue] = parts as [number, number, number];
  const a = chroma * Math.cos(hue * DEGREES_TO_RADIANS);
  const b = chroma * Math.sin(hue * DEGREES_TO_RADIANS);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return {
    r: encodeChannel(clamp01(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s)),
    g: encodeChannel(clamp01(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s)),
    b: encodeChannel(clamp01(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)),
  };
}

/** Reads a hex or oklch color; anything else is refused instead of guessed (TEMA-01). */
export function parseColor(text: string): Rgb {
  const value = text.trim().toLowerCase();
  if (value.startsWith('#')) return parseHex(value);
  if (value.startsWith('oklch(') && value.endsWith(')')) return parseOklch(value);
  throw new Error(`Unsupported color: ${text}`);
}

/** WCAG relative luminance of an sRGB color. */
export function relativeLuminance({ r, g, b }: Rgb): number {
  return 0.2126 * decodeChannel(r) + 0.7152 * decodeChannel(g) + 0.0722 * decodeChannel(b);
}

/** WCAG contrast ratio between two colors, from 1 (equal) to 21 (black on white). */
export function contrastRatio(first: string, second: string): number {
  const one = relativeLuminance(parseColor(first));
  const two = relativeLuminance(parseColor(second));
  return (Math.max(one, two) + 0.05) / (Math.min(one, two) + 0.05);
}
