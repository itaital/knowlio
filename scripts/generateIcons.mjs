// Generates the PNG icons, favicon and Open Graph image from public/icon.svg.
// Run after changing the logo: npm run assets:icons
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = path.join(root, 'public');
const iconsDir = path.join(publicDir, 'icons');

const BRAND = '#4f46e5';
const BRAND_DARK = '#312e81';
const BACKGROUND = '#f8fafc';

const logoSvg = await fs.readFile(path.join(publicDir, 'icon.svg'), 'utf8');
const logoInner = logoSvg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');

// The logo placed on a full-bleed square. `scale` keeps it inside the maskable safe zone
// (a centred circle with 80% of the icon's width).
function fullBleedSvg(scale) {
  const size = 512 * scale;
  const offset = (512 - size) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="${BRAND}"/>
  <svg x="${offset}" y="${offset}" width="${size}" height="${size}" viewBox="0 0 512 512">${logoInner}</svg>
</svg>`;
}

function renderPng(svg, size) {
  return sharp(Buffer.from(svg), { density: Math.max(72, (72 * size) / 512) * 2 })
    .resize(size, size)
    .png({ compressionLevel: 9 })
    .toBuffer();
}

// ICO files may embed PNG images directly (supported by all current browsers).
function buildIco(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  const entries = [];
  let offset = 6 + 16 * images.length;
  for (const { size, data } of images) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0);
    entry.writeUInt8(size >= 256 ? 0 : size, 1);
    entry.writeUInt8(0, 2);
    entry.writeUInt8(0, 3);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(data.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += data.length;
    entries.push(entry);
  }
  return Buffer.concat([header, ...entries, ...images.map((image) => image.data)]);
}

function ogImageSvg() {
  const font = "'Segoe UI', 'Noto Sans', 'Noto Sans Hebrew', Arial, sans-serif";
  const pill = (x, label, color) => `
    <rect x="${x}" y="430" width="200" height="56" rx="28" fill="${color}" fill-opacity="0.12"/>
    <text x="${x + 100}" y="467" font-family="${font}" font-size="26" font-weight="600" fill="${color}" text-anchor="middle">${label}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="band" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${BRAND}"/>
      <stop offset="1" stop-color="${BRAND_DARK}"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="${BACKGROUND}"/>
  <rect x="0" y="0" width="420" height="630" fill="url(#band)"/>
  <rect x="78" y="183" width="264" height="264" rx="60" fill="#ffffff" fill-opacity="0.18"/>
  <svg x="90" y="195" width="240" height="240" viewBox="0 0 512 512">${logoInner}</svg>
  <text x="500" y="215" font-family="${font}" font-size="104" font-weight="700" fill="#1e293b">Knowlio</text>
  <text x="500" y="290" font-family="${font}" font-size="40" fill="#475569">Daily knowledge in three short cards</text>
  <text x="1100" y="370" font-family="${font}" font-size="40" fill="${BRAND}" text-anchor="start" direction="rtl">ידע יומי בשלושה כרטיסים קצרים</text>
  ${pill(500, 'Quotes', '#4f46e5')}
  ${pill(720, 'Knowledge', '#d97706')}
  ${pill(940, 'People', '#0d9488')}
</svg>`;
}

await fs.mkdir(iconsDir, { recursive: true });

const outputs = [
  ['icons/icon-192.png', await renderPng(logoSvg, 192)],
  ['icons/icon-512.png', await renderPng(logoSvg, 512)],
  ['icons/maskable-512.png', await renderPng(fullBleedSvg(0.8), 512)],
  ['icons/apple-touch-icon.png', await renderPng(fullBleedSvg(0.8), 180)],
  [
    'favicon.ico',
    buildIco(
      await Promise.all([16, 32, 48].map(async (size) => ({ size, data: await renderPng(logoSvg, size) }))),
    ),
  ],
  [
    'og-image.png',
    await sharp(Buffer.from(ogImageSvg()), { density: 144 }).resize(1200, 630).png({ compressionLevel: 9 }).toBuffer(),
  ],
];

for (const [file, data] of outputs) {
  await fs.writeFile(path.join(publicDir, file), data);
  console.log(`wrote public/${file} (${data.length} bytes)`);
}
