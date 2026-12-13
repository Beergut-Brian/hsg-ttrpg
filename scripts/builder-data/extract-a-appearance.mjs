// Pass A for the Look lines (v1.5, U1): text layer of the class guide PDF only.
// Writes work/a-appearance/appearance.json (same shape as pass B, which reads page images only).
// Usage: node scripts/builder-data/extract-a-appearance.mjs
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, WORK, writeJson } from './lib.mjs';

const { getDocument } = await import(path.join(ROOT, 'node_modules/pdfjs-dist/legacy/build/pdf.mjs'));
const doc = await getDocument({ data: new Uint8Array(fs.readFileSync(path.join(ROOT, '..', 'sources', 'class-guides-aug2026.pdf'))) }).promise;
const LABELS = [['clothes', /Clothes that are:/], ['eyes', /Eyes like:/], ['body', /Body that[’']s:/], ['skin', /Skin the color of:/], ['attitude', /Attitude like:/]];
const rows = [];
for (let n = 1; n <= doc.numPages; n++) {
  const tc = await (await doc.getPage(n)).getTextContent();
  const t = tc.items.map((i) => i.str + (i.hasEOL ? '\n' : ' ')).join('').replace(/\s+/g, ' ');
  if (!/CHARACTER DESCRIPTION/.test(t) || !/Clothes that are:/.test(t)) continue;
  const cls = /\b([A-Z]{4,})\s+CHARACTER GUIDE/.exec(t)?.[1] ?? /\b(BARD|DRUID|GUARDIAN|RANGER|ROGUE|SERAPH|SORCERER|WARRIOR|WIZARD)\b/.exec(t)?.[1];
  const row = { pdf: n, class: cls ? cls[0] + cls.slice(1).toLowerCase() : '?' };
  const at = LABELS.map(([k, re]) => [k, re.exec(t)]);
  at.forEach(([k, m], i) => {
    const from = m.index + m[0].length;
    const next = at[i + 1]?.[1];
    const to = next ? next.index : t.indexOf('TAKE:', from);
    row[k] = t.slice(from, to).trim().replace(/\.$/, '').split(/\s*,\s*/).map((s) => s.trim().replace(/^and\s+/, '')).filter(Boolean);
  });
  rows.push(row);
}
writeJson(path.join(WORK, 'a-appearance', 'appearance.json'), rows);
console.log(rows.map((r) => `${r.pdf} ${r.class}: ${LABELS.map(([k]) => r[k].length).join('/')}`).join('\n'));
