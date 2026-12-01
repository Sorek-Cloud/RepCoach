// Renders public/icon.svg into the PNG icons iOS and the web manifest need.
import { Resvg } from '@resvg/resvg-js';
import { readFileSync, writeFileSync } from 'node:fs';

const svg = readFileSync('public/icon.svg', 'utf8');
const square = svg.replace('rx="112"', 'rx="0"'); // iOS rounds corners itself
for (const [name, size, src] of [
  ['icon-192.png', 192, svg],
  ['icon-512.png', 512, svg],
  ['apple-touch-icon.png', 180, square]
]) {
  const png = new Resvg(src, { fitTo: { mode: 'width', value: size }, background: '#0f1115' }).render().asPng();
  writeFileSync(`public/${name}`, png);
}
console.log('icons generated');
