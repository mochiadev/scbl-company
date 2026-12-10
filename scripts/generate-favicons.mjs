/**
 * Generates the site favicon set from the KD monogram in public/brand/.
 *
 * The monogram is already cropped and background-free, so unlike the old
 * wordmark there is no extraction step. We lift it onto an IVORY rounded
 * tile and emit:
 *
 *   public/favicon.ico   16/32/48 PNG-in-ICO (legacy + bookmarks)
 *   public/favicon.svg   64x64 ivory tile + base64 monogram (modern browsers)
 *
 * Run with: pnpm favicons
 */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const logoSrc = join(root, 'public', 'brand', 'kd-monogram.png');
const outSvg = join(root, 'public', 'favicon.svg');
const outIco = join(root, 'public', 'favicon.ico');

/**
 * Ivory, not navy. The monogram's K is navy and its D is copper, so a navy
 * tile swallows half the mark: at 16px the K disappears into the background
 * entirely. Rendering all three sizes on both tiles made this unambiguous —
 * ivory is the only ground where both letters survive the downscale.
 */
const TILE = '#F8F5F0';
// Monogram occupies ~78% of the tile (11% margin on each side).
const CREST_FRACTION = 0.78;
// Rounded-tile corner radius as a fraction of the tile edge.
const RADIUS_FRACTION = 0.2;
// ICO sizes (rows/cols encoded as bytes; PNG payloads are Vista+ safe).
const ICO_SIZES = [16, 32, 48];
const SVG_BOX = 64;
/**
 * Width of the raster embedded in the SVG. The monogram's native 287px
 * baked straight in produced a 147KB favicon — a raster in SVG clothing,
 * and heavier than the thing it replaced. 128px is 2x the 64 viewBox,
 * which is all any display can resolve, and costs roughly a tenth of that.
 */
const SVG_EMBED_WIDTH = 128;

/** The monogram is already a transparent-background PNG; just load it. */
async function crestPng() {
  return sharp(logoSrc).png().toBuffer();
}

/** Ivory rounded-rect tile with the monogram centred, as a PNG buffer. */
async function tilePng(size, crest) {
  const radius = Math.round(size * RADIUS_FRACTION);
  const crestSize = Math.round(size * CREST_FRACTION);

  const backdrop = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">` +
      `<rect width="${size}" height="${size}" rx="${radius}" ry="${radius}" fill="${TILE}"/>` +
      `</svg>`,
  );

  const crestResized = await sharp(crest)
    .resize(crestSize, crestSize, { fit: 'inside', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();

  // The monogram is wider than it is tall, so `fit: inside` returns a
  // non-square buffer. Centre on each axis from its actual dimensions
  // rather than assuming a square inset.
  const { width, height } = await sharp(crestResized).metadata();

  return sharp(backdrop)
    .composite([
      {
        input: crestResized,
        top: Math.round((size - height) / 2),
        left: Math.round((size - width) / 2),
      },
    ])
    .png()
    .toBuffer();
}

/** Assemble PNG payloads into an ICO container (each entry embeds a PNG). */
function buildIco(entries) {
  const count = entries.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(count, 4);

  const dir = Buffer.alloc(16 * count);
  let offset = 6 + 16 * count;
  const payloads = [];

  entries.forEach(({ size, data }, i) => {
    const e = i * 16;
    dir.writeUInt8(size >= 256 ? 0 : size, e + 0); // width (0 => 256)
    dir.writeUInt8(size >= 256 ? 0 : size, e + 1); // height
    dir.writeUInt8(0, e + 2); // palette count
    dir.writeUInt8(0, e + 3); // reserved
    dir.writeUInt16LE(1, e + 4); // color planes
    dir.writeUInt16LE(32, e + 6); // bits per pixel
    dir.writeUInt32LE(data.length, e + 8); // bytes in resource
    dir.writeUInt32LE(offset, e + 12); // image offset
    offset += data.length;
    payloads.push(data);
  });

  return Buffer.concat([header, dir, ...payloads]);
}

/** SVG tile with the crest embedded as a base64 PNG. */
function buildSvg(crestBase64) {
  const radius = (SVG_BOX * RADIUS_FRACTION).toFixed(2);
  const crestSize = (SVG_BOX * CREST_FRACTION).toFixed(2);
  const inset = ((SVG_BOX - SVG_BOX * CREST_FRACTION) / 2).toFixed(2);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SVG_BOX} ${SVG_BOX}" width="${SVG_BOX}" height="${SVG_BOX}">\n` +
    `<rect width="${SVG_BOX}" height="${SVG_BOX}" rx="${radius}" ry="${radius}" fill="${TILE}"/>\n` +
    `<image x="${inset}" y="${inset}" width="${crestSize}" height="${crestSize}" ` +
    `href="data:image/png;base64,${crestBase64}"/>\n` +
    `</svg>\n`
  );
}

async function main() {
  const crest = await crestPng();

  const entries = [];
  for (const size of ICO_SIZES) {
    entries.push({ size, data: await tilePng(size, crest) });
  }
  const ico = buildIco(entries);
  await writeFile(outIco, ico);

  const svgCrest = await sharp(crest)
    .resize(SVG_EMBED_WIDTH, null, { fit: 'inside' })
    .png({ compressionLevel: 9 })
    .toBuffer();
  const svg = buildSvg(svgCrest.toString('base64'));
  await writeFile(outSvg, svg, 'utf8');

  console.log(`Wrote ${outIco} (${ICO_SIZES.join(', ')}px, ${ico.length} bytes)`);
  console.log(`Wrote ${outSvg} (${svg.length} bytes)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
