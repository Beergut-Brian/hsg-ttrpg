// Render class-opener pages with a 50-point grid, to set the boxes in class-art-boxes.json by eye.
// Usage: node scripts/builder-art/pages.mjs --core <core.pdf> --hf <hf.pdf> --out <dir> [ids...]
import fs from 'node:fs';
import path from 'node:path';
import { openPdf, sharp } from './lib.mjs';

const arg = (k) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : undefined; };
const [corePdf, hfPdf, out] = ['core', 'hf', 'out'].map(arg);
const boxes = JSON.parse(fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), 'class-art-boxes.json'), 'utf8'));
const want = process.argv.slice(2).filter((a) => boxes[a]);
fs.mkdirSync(out, { recursive: true });
const docs = { core: await openPdf(corePdf), 'hope-and-fear': await openPdf(hfPdf) };
const pts = { core: [612, 792], 'hope-and-fear': [1623, 2100] };
for (const [id, b] of Object.entries(boxes)) {
  if (id.startsWith('_') || (want.length && !want.includes(id))) continue;
  const [pw, ph] = pts[b.book];
  const s = 900 / ph; // 900 px tall preview
  const { png, w, h } = await docs[b.book].page(b.pdf, s, { noText: b.book === 'core' });
  const step = b.book === 'core' ? 50 : 100;
  let lines = '';
  for (let x = 0; x <= pw; x += step) lines += `<line x1="${x * s}" y1="0" x2="${x * s}" y2="${h}" stroke="#f0f" stroke-opacity=".5"/><text x="${x * s + 2}" y="12" font-size="11" fill="#f0f">${x}</text>`;
  for (let y = 0; y <= ph; y += step) lines += `<line x1="0" y1="${y * s}" x2="${w}" y2="${y * s}" stroke="#f0f" stroke-opacity=".5"/><text x="2" y="${y * s - 2}" font-size="11" fill="#f0f">${y}</text>`;
  const [x, y, bw, bh] = b.box;
  lines += `<rect x="${x * s}" y="${y * s}" width="${bw * s}" height="${bh * s}" fill="none" stroke="#0f0" stroke-width="3"/>`;
  await sharp(png).composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${lines}</svg>`) }]).png().toFile(path.join(out, `${id}-p${b.pdf}.png`));
  console.log(id);
}
for (const d of Object.values(docs)) await d.close();
