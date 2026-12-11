/**
 * Erzeugt alle PWA-Icons aus public/icon.svg (idempotent, einchecken).
 * Aufruf: node scripts/generate-icons.mjs
 */
import { Resvg } from '@resvg/resvg-js';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const svg = readFileSync(join(root, 'public/icon.svg'), 'utf-8');
const outDir = join(root, 'public/icons');
mkdirSync(outDir, { recursive: true });

function render(svgSource, size) {
  return new Resvg(svgSource, { fitTo: { mode: 'width', value: size } }).render().asPng();
}

// Maskable-Variante: Randlos (rx=0) + Glyph auf ~62 % skaliert (Safe Zone).
const maskableSvg = svg
  .replace('rx="112"', 'rx="0"')
  .replace('<g fill="#ffffff">', '<g fill="#ffffff" transform="translate(97.3 97.3) scale(0.62)">');

const targets = [
  ['icon-192.png', render(svg, 192)],
  ['icon-512.png', render(svg, 512)],
  ['maskable-512.png', render(maskableSvg, 512)],
  ['apple-touch-icon.png', render(svg, 180)],
];

for (const [name, png] of targets) {
  writeFileSync(join(outDir, name), png);
  console.log(`✓ public/icons/${name} (${png.length} Bytes)`);
}