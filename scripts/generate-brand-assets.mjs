/**
 * Generates the derived brand assets from the KHASEMEL vectors in public/brand/.
 *
 * The mark is a single-colour vector (every shape inherits `currentColor`),
 * which changes what this script can do compared with the two-tone raster
 * monogram it replaced:
 *
 *   - the colour is ours to choose at build time, not baked into the source;
 *   - favicon.svg can be real vector instead of a base64 PNG in SVG clothing.
 *
 * Emits:
 *   public/favicon.ico        16/32/48 PNG-in-ICO (legacy + bookmarks)
 *   public/favicon.svg        64x64 navy tile + inlined mark geometry
 *   public/brand/khasemel-logo.png
 *                             1200px horizontal lockup for schema.org and
 *                             anything that scrapes a raster logo
 *
 * The lockups and the mark in public/brand/*.svg are the designer's masters
 * and are edited by hand; everything this script writes is derived from them.
 *
 * Run with: pnpm brand
 */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const markSrc = join(root, 'public', 'brand', 'khasemel-mark.svg');
const lockupSrc = join(root, 'public', 'brand', 'khasemel-lockup-horizontal.svg');
const outSvg = join(root, 'public', 'favicon.svg');
const outIco = join(root, 'public', 'favicon.ico');
const outLogo = join(root, 'public', 'brand', 'khasemel-logo.png');

/**
 * Navy tile, copper mark. The previous ivory tile existed to solve a problem
 * that no longer exists: the old monogram was navy-K + copper-D, so a navy
 * ground swallowed half the mark. The new mark is one colour, so the pairing
 * is a free choice — and copper on navy (6.1:1, comfortably legible at 16px)
 * is the site's own chrome rather than a white sticker that belongs to no
 * brand. Copper is the ownable half of the palette; navy is the ground
 * every page already sits on.
 */
const TILE = '#050C16'; // --color-sc-navy
const MARK = '#BD835D'; // --color-sc-copper
/** Mark occupies ~78% of the tile on its longer axis (11% margin each side). */
const MARK_FRACTION = 0.78;
/** Rounded-tile corner radius as a fraction of the tile edge. */
const RADIUS_FRACTION = 0.2;
/** ICO sizes (PNG payloads, Vista+ safe). */
const ICO_SIZES = [16, 32, 48];
const SVG_BOX = 64;

/**
 * The schema.org logo goes to surfaces we do not control — Google's knowledge
 * panel, link unfurlers, directory listings — most of which composite onto
 * white. Copper on navy is right for our own chrome but turns into a dark
 * smudge there, so this one asset inverts: navy artwork on the ivory ground,
 * which is also how the logo prints on paper.
 */
const LOGO_WIDTH = 1200;
const LOGO_INK = '#050C16'; // --color-sc-navy
const LOGO_GROUND = '#F8F5F0'; // --color-sc-ivory
/** Lockup occupies 84% of the canvas width; the rest is clear space. */
const LOGO_FRACTION = 0.84;

/** The mark's own geometry and viewBox, with currentColor resolved to copper. */
async function loadMark() {
  const src = await readFile(markSrc, 'utf8');
  const vb = src.match(/viewBox="([^"]+)"/);
  if (!vb) throw new Error('mark SVG has no viewBox');
  const [x, y, w, h] = vb[1].trim().split(/\s+/).map(Number);
  const shapes = src.match(/<(?:path|rect|polygon)\b[^>]*\/>/g);
  if (!shapes?.length) throw new Error('mark SVG has no drawable shapes');
  return { box: { x, y, w, h }, shapes };
}

/**
 * Transform placing the mark centred inside a `size` tile at MARK_FRACTION.
 * Fits on the longer axis so the shorter one keeps its extra margin, which
 * is what reads as optically centred on a near-square mark.
 */
function placement(box, size) {
  const scale = (size * MARK_FRACTION) / Math.max(box.w, box.h);
  const dx = (size - box.w * scale) / 2;
  const dy = (size - box.h * scale) / 2;
  const r = (n) => Number(n.toFixed(4));
  return `translate(${r(dx)} ${r(dy)}) scale(${r(scale)}) translate(${-box.x} ${-box.y})`;
}

/** Vector tile: rounded navy rect with the mark geometry inlined. */
function buildSvg({ box, shapes }) {
  const radius = (SVG_BOX * RADIUS_FRACTION).toFixed(2);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SVG_BOX} ${SVG_BOX}" width="${SVG_BOX}" height="${SVG_BOX}">\n` +
    `<rect width="${SVG_BOX}" height="${SVG_BOX}" rx="${radius}" ry="${radius}" fill="${TILE}"/>\n` +
    `<g transform="${placement(box, SVG_BOX)}" fill="${MARK}">\n` +
    shapes.map((s) => '  ' + s).join('\n') +
    `\n</g>\n</svg>\n`
  );
}

/** One ICO entry, rasterised from the same vector so every size stays crisp. */
async function tilePng(mark, size) {
  const svg = buildSvg(mark).replace(
    `viewBox="0 0 ${SVG_BOX} ${SVG_BOX}" width="${SVG_BOX}" height="${SVG_BOX}"`,
    `viewBox="0 0 ${SVG_BOX} ${SVG_BOX}" width="${size}" height="${size}"`,
  );
  // Render at 4x and downsample: librsvg's own hinting at 16px loses the
  // window panes entirely, where a supersampled downscale keeps them as tone.
  return sharp(Buffer.from(svg), { density: 72 * 4 })
    .resize(size, size, { fit: 'fill' })
    .png()
    .toBuffer();
}

/** Horizontal lockup, navy on ivory, for third-party raster consumers. */
async function logoPng() {
  const src = await readFile(lockupSrc, 'utf8');
  const vb = src.match(/viewBox="([^"]+)"/);
  if (!vb) throw new Error('lockup SVG has no viewBox');
  const [, , w, h] = vb[1].trim().split(/\s+/).map(Number);

  const artWidth = Math.round(LOGO_WIDTH * LOGO_FRACTION);
  const art = await sharp(Buffer.from(src.replaceAll('currentColor', LOGO_INK)), { density: 72 * 4 })
    .resize({ width: artWidth })
    .png()
    .toBuffer();

  // Clear space is proportional to the lockup, not a fixed pixel margin, so
  // the asset keeps its breathing room if the master's aspect ever changes.
  const artHeight = Math.round((artWidth * h) / w);
  const canvasHeight = Math.round(artHeight / LOGO_FRACTION);
  return sharp({
    create: {
      width: LOGO_WIDTH,
      height: canvasHeight,
      channels: 3,
      background: LOGO_GROUND,
    },
  })
    .composite([
      {
        input: art,
        left: Math.round((LOGO_WIDTH - artWidth) / 2),
        top: Math.round((canvasHeight - artHeight) / 2),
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

async function main() {
  const mark = await loadMark();

  const entries = [];
  for (const size of ICO_SIZES) {
    entries.push({ size, data: await tilePng(mark, size) });
  }
  const ico = buildIco(entries);
  await writeFile(outIco, ico);

  const svg = buildSvg(mark);
  await writeFile(outSvg, svg, 'utf8');

  const logo = await logoPng();
  await writeFile(outLogo, logo);

  console.log(`Wrote ${outIco} (${ICO_SIZES.join(', ')}px, ${ico.length} bytes)`);
  console.log(`Wrote ${outSvg} (${svg.length} bytes)`);
  console.log(`Wrote ${outLogo} (${LOGO_WIDTH}px wide, ${logo.length} bytes)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
