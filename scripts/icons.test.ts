import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const PNG_SIGNATURE = '89504e470d0a1a0a';
const WIDTH_OFFSET = 16;
const HEIGHT_OFFSET = 20;

/** Reads width and height from a PNG header. */
function pngSize(path: string): { width: number; height: number } {
  const bytes = readFileSync(path);
  expect(bytes.subarray(0, 8).toString('hex')).toBe(PNG_SIGNATURE);
  return { width: bytes.readUInt32BE(WIDTH_OFFSET), height: bytes.readUInt32BE(HEIGHT_OFFSET) };
}

describe('PWA icons', () => {
  it('PWA: 192, 512 and maskable 512 icons exist as square PNGs of the right size', () => {
    expect(pngSize('public/icons/icon-192.png')).toEqual({ width: 192, height: 192 });
    expect(pngSize('public/icons/icon-512.png')).toEqual({ width: 512, height: 512 });
    expect(pngSize('public/icons/maskable-512.png')).toEqual({ width: 512, height: 512 });
  });

  it('PWA: has an apple-touch-icon of 180 px and a favicon', () => {
    expect(pngSize('public/apple-touch-icon.png')).toEqual({ width: 180, height: 180 });
    expect(existsSync('public/favicon.svg')).toBe(true);
  });
});
