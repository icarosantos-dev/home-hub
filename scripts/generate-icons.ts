import { mkdirSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

/** Neutral slate: the icons are public files, so they carry no brand or personal color (docs/06). */
const BACKGROUND = '#334155';
const GLYPH = '#ffffff';
const SAFE_ZONE_SCALE = 0.62;
const FULL_SCALE = 0.78;

/** A simple house drawn on a 100x100 grid, scaled around the center. */
function houseSvg(size: number, scale: number, rounded: boolean): string {
  const radius = rounded ? size * 0.22 : 0;
  const offset = (size - size * scale) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" rx="${radius}" fill="${BACKGROUND}"/>
  <g transform="translate(${offset} ${offset}) scale(${(size * scale) / 100})" fill="none" stroke="${GLYPH}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round">
    <path d="M12 46 50 14 88 46"/>
    <path d="M22 40V84H78V40"/>
    <path d="M42 84V60H58V84"/>
  </g>
</svg>`;
}

/** Writes one PNG rendered from the house drawing. */
async function writePng(path: string, size: number, scale: number, rounded: boolean) {
  await sharp(Buffer.from(houseSvg(size, scale, rounded)))
    .png()
    .toFile(path);
}

/** CLI entry: `pnpm exec tsx scripts/generate-icons.ts` regenerates every icon in public/. */
async function main(): Promise<void> {
  mkdirSync('public/icons', { recursive: true });
  await writePng('public/icons/icon-192.png', 192, FULL_SCALE, true);
  await writePng('public/icons/icon-512.png', 512, FULL_SCALE, true);
  // Maskable icons are cropped by the system, so the drawing stays inside the central safe zone.
  await writePng('public/icons/maskable-512.png', 512, SAFE_ZONE_SCALE, false);
  await writePng('public/apple-touch-icon.png', 180, FULL_SCALE, false);
  writeFileSync('public/favicon.svg', houseSvg(64, FULL_SCALE, true));
}

await main();
