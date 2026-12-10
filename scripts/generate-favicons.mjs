/**
 * Generates the site favicon set from the business crest in public/logo.png.
 *
 * The crest (crown + shield + "SC" monogram + skyline) occupies a clean
 * 221x221 square at (59,5) of the 1064x234 wordmark. We lift it onto a navy
 * rounded tile and emit:
 *
 *   public/favicon.ico   16/32/48 PNG-in-ICO (legacy + bookmarks)
 *   public/favicon.svg   64x64 navy tile + base64 crest (modern browsers)
 *
 * Run with: pnpm favicons
 */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const logoSrc = join(root, 'public', 'logo.png');
const outSvg = join(root, 'public', 'favicon.svg');
const outIco = join(root, 'public', 'favicon.ico');

// Crest bounding box inside logo.png (see module doc).
const CREST = { left: 59, top: 5, width: 221, height: 221 };

const NAVY = '#050C16';
// Crest occupies ~78% of the tile (11% margin on each side).
const CREST_FRACTION = 0.78;
// Rounded-tile corner radius as a fraction of the tile edge.
const RADIUS_FRACTION = 0.2;
// ICO sizes (rows/cols encoded as bytes; PNG payloads are Vista+ safe).
const ICO_SIZES = [16, 32, 48];
// Embedded raster inside the SVG — 221px source drawn into a 64 viewBox,
// downscaled at display time, so it stays crisp in the tab strip.
const SVG_BOX = 64;

/** Extract the crest as a transparent-background PNG buffer. */
async function crestPng() {
  return sharp(logoSrc)
    .extract(CREST)
    .png()
    .toBuffer();
}

/** Navy rounded-rect tile with the crest centered, as a PNG buffer. */
async function tilePng(size, crest) {
  const radius = Math.round(size * RADIUS_FRACTION);
  const crestSize = Math.round(size * CREST_FRACTION);
  const crestInset = Math.round((size - crestSize) / 2);

  const backdrop = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">` +
      `<rect width="${size}" height="${size}" rx="${radius}" ry="${radius}" fill="${NAVY}"/>` +
      `</svg>`,
  );

  const crestResized = await sharp(crest)
    .resize(crestSize, crestSize, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();

  return sharp(backdrop)
    .composite([{ input: crestResized, top: crestInset, left: crestInset }])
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
    `<rect width="${SVG_BOX}" height="${SVG_BOX}" rx="${radius}" ry="${radius}" fill="${NAVY}"/>\n` +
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

  const svg = buildSvg(crest.toString('base64'));
  await writeFile(outSvg, svg, 'utf8');

  console.log(`Wrote ${outIco} (${ICO_SIZES.join(', ')}px, ${ico.length} bytes)`);
  console.log(`Wrote ${outSvg} (${svg.length} bytes)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
