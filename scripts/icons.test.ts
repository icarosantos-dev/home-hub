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

/** Average red, green and blue of a region (cropped first: sharp's stats() ignores extract). */
async function meanColor(
  path: string,
  region: { left: number; top: number; width: number; height: number },
): Promise<[number, number, number]> {
  const cropped = await sharp(path).extract(region).removeAlpha().png().toBuffer();
  const { channels } = await sharp(cropped).stats();
  return [channels[0]!.mean, channels[1]!.mean, channels[2]!.mean];
}

const ICON_PATHS = [
  'public/icons/icon-512.png',
  'public/icons/maskable-512.png',
  'public/apple-touch-icon.png',
];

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
    for (const path of ICON_PATHS) {
      const { width, height } = pngSize(path);
      // Left edge, vertically centered: always background, and clear of the rounded corners.
      const [red, green, blue] = await meanColor(path, {
        left: Math.round(width * 0.04),
        top: Math.round(height * 0.4),
        width: Math.round(width * 0.1),
        height: Math.round(height * 0.2),
      });
      expect(green).toBeGreaterThan(red + 40);
      expect(blue).toBeGreaterThan(red + 40);
    }
  });

  it('PWA: favicon embeds a decodable PNG of the logo instead of drawing the old house', async () => {
    const svg = readFileSync('public/favicon.svg', 'utf8');
    const payload = /data:image\/png;base64,([A-Za-z0-9+/=]+)/.exec(svg)?.[1];
    expect(payload).toBeDefined();
    const { format, width } = await sharp(Buffer.from(payload!, 'base64')).metadata();
    expect(format).toBe('png');
    expect(width).toBeGreaterThanOrEqual(64);
  });

  it('PWA: the face sits at the center of every icon (brighter and redder there than on the teal edge)', async () => {
    for (const path of ICON_PATHS) {
      const { width, height } = pngSize(path);
      const box = (left: number) => ({
        left: Math.round(width * left),
        top: Math.round(height * 0.55),
        width: Math.round(width * 0.1),
        height: Math.round(height * 0.2),
      });
      // Cheek and nose area at the center (white fur and pink) versus plain background.
      const [centerRed] = await meanColor(path, box(0.45));
      const [edgeRed] = await meanColor(path, box(0.04));
      expect(centerRed).toBeGreaterThan(edgeRed + 80);
    }
  });
});
