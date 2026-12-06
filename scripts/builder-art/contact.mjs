// Contact sheets: every shipped card next to its data name, data id, card id and source page, for checking the matches by eye.
// Usage: node scripts/builder-art/contact.mjs <art-out> <evidence-dir>   (reads app/data/daggerheart/art.json and the data files)
import fs from 'node:fs';
import path from 'node:path';
import { root, sharp } from './lib.mjs';

const [out, evDir] = process.argv.slice(2);
fs.mkdirSync(evDir, { recursive: true });
const dataDir = path.join(root, 'app/data/daggerheart');
const rd = (f) => JSON.parse(fs.readFileSync(path.join(dataDir, `${f}.json`), 'utf8'));
const art = rd('art');
const names = { 'domain-card': rd('domain-cards'), ancestry: rd('ancestries'), community: rd('communities'), transformation: rd('transformations'), subclass: rd('subclasses'), class: rd('classes') };
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const CW = 200, TW = 180, TH = 252, LH = 58, COLS = 9;
const book = (k, id) => { const r = names[k].find((x) => x.id === id); return r.book ?? r.src.book; };

async function sheet(file, title, entries, cols = COLS, cellW = CW) {
  const rows = Math.ceil(entries.length / cols), top = 34, cellH = TH + LH + 10;
  const comps = [{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${cols * cellW}" height="${top}"><text x="10" y="23" font-family="sans-serif" font-size="18" font-weight="bold" fill="#fff">${esc(title)} (${entries.length})</text></svg>`), left: 0, top: 0 }];
  for (const [i, e] of entries.entries()) {
    const x = (i % cols) * cellW, y = top + Math.floor(i / cols) * cellH;
    const img = await sharp(path.join(out, 'v1', e.file)).resize({ width: TW, height: TH, fit: 'contain', background: '#222' }).png().toBuffer();
    comps.push({ input: img, left: x + (cellW - TW) / 2, top: y + 4 });
    comps.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${cellW}" height="${LH}"><g font-family="sans-serif" fill="#fff"><text x="${cellW / 2}" y="14" font-size="12" font-weight="bold" text-anchor="middle">${esc(e.name)}</text><text x="${cellW / 2}" y="29" font-size="10.5" text-anchor="middle" fill="#9fd">${esc(e.id)}</text><text x="${cellW / 2}" y="43" font-size="10.5" text-anchor="middle" fill="#fc8">${esc(e.card)}</text><text x="${cellW / 2}" y="56" font-size="10" text-anchor="middle" fill="#aaa">${esc(e.where)}</text></g></svg>`), left: x, top: y + 4 + TH });
  }
  await sharp({ create: { width: cols * cellW, height: top + rows * cellH, channels: 3, background: '#1b1b1f' } }).composite(comps).png({ compressionLevel: 9, palette: false }).toFile(path.join(evDir, file));
}

const entry = (k, key, it, label) => { const [kind, id, tier] = key.split(':'); const r = names[kind].find((x) => x.id === id); return { file: it.thumb.file, name: r.name, id: tier ? `${id}:${tier}` : key, card: it.card, where: `pdf ${it.cite.pdf} (${it.cite.book === 'core' ? 'core' : 'H&F'})` }; };
const kinds = { 'domain-L1': ['domain-card'], subclass: ['subclass'], ancestry: ['ancestry'], community: ['community'], transformation: ['transformation'] };
const index = [];
for (const [name, ks] of Object.entries(kinds)) {
  const T = ['foundation', 'specialization', 'mastery'];
  const list = Object.entries(art.items).filter(([k]) => ks.includes(k.split(':')[0])).sort(([a], [b]) => a.split(':').slice(0, 2).join().localeCompare(b.split(':').slice(0, 2).join()) || T.indexOf(a.split(':')[2]) - T.indexOf(b.split(':')[2]));
  for (const bk of ['core', 'hope-and-fear']) {
    const es = list.filter(([, it]) => it.cite.book === bk).map(([k, it]) => entry(k, k, it));
    if (!es.length) continue;
    const file = `${name}-${bk === 'core' ? 'core' : 'hf'}.png`;
    await sheet(file, `${name} cards, ${bk === 'core' ? 'Core book' : 'Hope and Fear'}`, es, name === 'subclass' ? 9 : Math.min(COLS, 9));
    index.push([file, `${name}, ${bk}`, es.length]);
  }
}
// class art: hero and tile for each class, with the source page
{
  const cls = Object.entries(art.items).filter(([k]) => k.startsWith('class:'));
  const cw = 560, ch = 330, top = 34, cols = 3, rows = Math.ceil(cls.length / cols);
  const comps = [{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${cols * cw}" height="${top}"><text x="10" y="23" font-family="sans-serif" font-size="18" font-weight="bold" fill="#fff">class art, hero (left) and tile (right) (${cls.length})</text></svg>`), left: 0, top: 0 }];
  for (const [i, [k, it]] of cls.entries()) {
    const id = k.split(':')[1], x = (i % cols) * cw, y = top + Math.floor(i / cols) * ch;
    const hero = await sharp(path.join(out, 'v1', it.hero.file)).resize({ width: 300, height: 260, fit: 'contain', background: '#222' }).png().toBuffer();
    const tile = await sharp(path.join(out, 'v1', it.tile.file)).resize({ width: 208, height: 260, fit: 'contain', background: '#222' }).png().toBuffer();
    comps.push({ input: hero, left: x + 6, top: y + 4 }, { input: tile, left: x + 314, top: y + 4 });
    const r = names.class.find((c) => c.id === id);
    comps.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${cw}" height="52"><g font-family="sans-serif" fill="#fff"><text x="8" y="16" font-size="13" font-weight="bold">${esc(r.name)}  <tspan fill="#9fd" font-size="11">${esc(k)}</tspan></text><text x="8" y="32" font-size="11" fill="#fc8">${it.cite.book === 'core' ? 'Core' : 'H&amp;F'} pdf ${it.cite.pdf} · hero ${it.hero.w}x${it.hero.h} · tile ${it.tile.w}x${it.tile.h}</text></g></svg>`), left: x, top: y + 266 });
  }
  await sharp({ create: { width: cols * cw, height: top + rows * ch, channels: 3, background: '#1b1b1f' } }).composite(comps).png({ compressionLevel: 9 }).toFile(path.join(evDir, 'class-art.png'));
  index.push(['class-art.png', 'class art', cls.length]);
}
fs.writeFileSync(path.join(evDir, 'index.html'), `<!doctype html><meta charset=utf-8><title>Art contact sheets</title><body style="background:#1b1b1f;color:#eee;font-family:sans-serif"><h1>Art contact sheets (run A1)</h1><p>Each cell: data name, data key, card id printed on the card, source PDF page. Compare the face with the name.</p>${index.map(([f, t, n]) => `<h2>${esc(t)} (${n})</h2><img src="${f}" style="max-width:100%">`).join('')}`);
console.log(index.map((x) => x.join(' ')).join('\n'));
