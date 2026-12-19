import { mkdirSync, writeFileSync } from 'node:fs';
import sharp, { type Sharp } from 'sharp';

const SOURCE = 'assets/app-icon-source.jpeg';
/** The cat's face sits at the center of the 1600 px source; crops are centered on it. */
const FACE_CENTER = { x: 800, y: 770 };
const SOURCE_SIZE = 1600;
/** Crop sides in source pixels: whiskers included for app icons, the face only for the tiny favicon. */
const ICON_CROP = 1300;
const FAVICON_CROP = 1000;
const CORNER_RADIUS_RATIO = 0.22;
const FAVICON_SIZE = 64;

/** Cuts a square around the cat's face, or takes the whole picture when `side` is the full source. */
function cropSquare(side: number, size: number): Sharp {
  const left = side === SOURCE_SIZE ? 0 : FACE_CENTER.x - side / 2;
  const top = side === SOURCE_SIZE ? 0 : FACE_CENTER.y - side / 2;
  return sharp(SOURCE).extract({ left, top, width: side, height: side }).resize(size, size);
}

/** Rounds the corners of a square PNG, for icons that are shown as-is. */
async function roundCorners(image: Buffer, size: number): Promise<Buffer> {
  const radius = size * CORNER_RADIUS_RATIO;
  const mask = Buffer.from(
    `<svg width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${radius}"/></svg>`,
  );
  return sharp(image)
    .composite([{ input: mask, blend: 'dest-in' }])
    .png()
    .toBuffer();
}

/** Writes a PNG icon cropped around the face; `rounded` adds the corner radius. */
async function writeIcon(
  path: string,
  size: number,
  side: number,
  rounded: boolean,
): Promise<void> {
  const png = await cropSquare(side, size).png().toBuffer();
  writeFileSync(path, rounded ? await roundCorners(png, size) : png);
}

/** Builds an SVG favicon that embeds a small PNG of the face (the SVG format cannot draw the photo itself). */
async function writeFavicon(path: string): Promise<void> {
  const png = await roundCorners(
    await cropSquare(FAVICON_CROP, FAVICON_SIZE * 2)
      .png()
      .toBuffer(),
    FAVICON_SIZE * 2,
  );
  const href = `data:image/png;base64,${png.toString('base64')}`;
  writeFileSync(
    path,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${FAVICON_SIZE}" height="${FAVICON_SIZE}" viewBox="0 0 ${FAVICON_SIZE} ${FAVICON_SIZE}"><image width="${FAVICON_SIZE}" height="${FAVICON_SIZE}" href="${href}"/></svg>\n`,
  );
}

/** CLI entry: `pnpm icons` regenerates every icon in public/ from the logo source. */
async function main(): Promise<void> {
  const { width, height } = await sharp(SOURCE).metadata();
  if (width !== SOURCE_SIZE || height !== SOURCE_SIZE) {
    throw new Error(`${SOURCE} must be ${SOURCE_SIZE}x${SOURCE_SIZE} px, found ${width}x${height}`);
  }
  mkdirSync('public/icons', { recursive: true });
  await writeIcon('public/icons/icon-192.png', 192, ICON_CROP, true);
  await writeIcon('public/icons/icon-512.png', 512, ICON_CROP, true);
  // Maskable icons are cropped by the system, so the whole picture is used: the face stays inside the central safe zone.
  await writeIcon('public/icons/maskable-512.png', 512, SOURCE_SIZE, false);
  await writeIcon('public/apple-touch-icon.png', 180, ICON_CROP, false);
  await writeFavicon('public/favicon.svg');
}

await main();
