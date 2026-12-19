import { existsSync, readFileSync } from 'node:fs';
import sharp from 'sharp';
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

  it('PWA: icons are rendered from the committed logo source (teal background, not the old slate house)', async () => {
    expect(existsSync('assets/app-icon-source.jpeg')).toBe(true);
    for (const path of [
      'public/icons/icon-512.png',
      'public/icons/maskable-512.png',
      'public/apple-touch-icon.png',
    ]) {
      const { width, height } = pngSize(path);
      // Left edge, vertically centered: always background, and clear of the rounded corners.
      const probe = {
        left: Math.round(width * 0.06),
        top: Math.round(height / 2),
        width: 1,
        height: 1,
      };
      const { channels } = await sharp(path).extract(probe).removeAlpha().stats();
      const [red, green, blue] = channels.map((channel) => channel.mean);
      expect(green).toBeGreaterThan(red! + 40);
      expect(blue).toBeGreaterThan(red! + 40);
    }
  });

  it('PWA: favicon embeds the logo instead of drawing the old house', () => {
    expect(readFileSync('public/favicon.svg', 'utf8')).toContain('data:image/png;base64,');
  });
});
