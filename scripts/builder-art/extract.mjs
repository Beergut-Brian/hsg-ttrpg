// Cut every card face and the class art out of the book PDFs and encode them as WebP with sharp.
// Usage: node scripts/builder-art/extract.mjs --core <full-art-cards.pdf> --hf <hope-and-fear.pdf> --ocr <hope-and-fear.ocr.json> --catalog <art-catalog-core-270.json> --out <art-out> [--only core|hf|class]
// The PDFs are only read. Output: <out>/v1/ (what the site serves), <out>/later/ (domain cards level 2-10), <out>/cards.json (what was cut and read).
import fs from 'node:fs';
import path from 'node:path';
import { openPdf, sharp, norm } from './lib.mjs';

const arg = (k) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : undefined; };
const [corePdf, hfPdf, ocrPath, catalogPath, out] = ['core', 'hf', 'ocr', 'catalog', 'out'].map(arg);
const only = arg('only');
if (!out || !corePdf || !hfPdf || !ocrPath || !catalogPath) { console.error('usage: see header'); process.exit(2); }
const here = path.dirname(new URL(import.meta.url).pathname);
const boxes = JSON.parse(fs.readFileSync(path.join(here, 'class-art-boxes.json'), 'utf8'));
for (const d of ['v1', 'later']) fs.mkdirSync(path.join(out, d), { recursive: true });

const Q = { full: 80, thumb: 78, mini: 75, hero: 80, tile: 78 };
const webp = (img, q) => img.webp({ quality: q, effort: 6 }).toBuffer();
const pad3 = (n) => String(n).padStart(3, '0');
const write = (dir, name, buf) => { fs.writeFileSync(path.join(out, dir, name), buf); return buf.length; };

/** Encode one card face (already cut, native size) as full / thumb (/ mini). */
async function encodeCard(cut, dir, base, withMini) {
  const m = await sharp(cut).metadata();
  const files = {};
  files.full = { file: `${base}.webp`, w: m.width, h: m.height, bytes: write(dir, `${base}.webp`, await webp(sharp(cut), Q.full)) };
  files.thumb = { file: `${base}-t.webp`, w: 360, h: Math.round(360 * m.height / m.width), bytes: write(dir, `${base}-t.webp`, await webp(sharp(cut).resize({ width: 360 }), Q.thumb)) };
  if (withMini) files.mini = { file: `${base}-m.webp`, w: 120, h: Math.round(120 * m.height / m.width), bytes: write(dir, `${base}-m.webp`, await webp(sharp(cut).resize({ width: 120 }), Q.mini)) };
  return files;
}

const prev = fs.existsSync(path.join(out, 'cards.json')) ? JSON.parse(fs.readFileSync(path.join(out, 'cards.json'), 'utf8')) : { cards: [], classes: [] };
let cards = prev.cards, classes = prev.classes;

if (!only || only === 'core') {
  cards = cards.filter((c) => c.book !== 'core');
  const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  const doc = await openPdf(corePdf);
  for (let pg = 368; pg <= 397; pg++) {
    const { png, w, h } = await doc.page(pg, 4);
    if (w !== 2448 || h !== 3168) throw new Error(`core p${pg}: render is ${w}x${h}`);
    // Footer "DH Core NNN/270" gives each cell its card id (read from the text positions).
    const foot = new Map();
    for (const t of await doc.text(pg)) {
      const m = t.s.match(/DH\s*Core\s*(\d{3})\s*\/\s*270/);
      if (!m) continue;
      const col = Math.floor((t.x - 36) / 180), row = Math.floor((t.y - 18) / 252);
      foot.set(`${row},${col}`, Number(m[1]));
    }
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
      const n = foot.get(`${r},${c}`);
      const cat = catalog.find((x) => x.page === pg && x.row === r && x.col === c);
      if (!n || !cat) throw new Error(`core p${pg} r${r}c${c}: footer ${n}, catalog ${cat?.n}`);
      if (cat.n !== n) throw new Error(`core p${pg} r${r}c${c}: footer ${n} but catalog ${cat.n}`);
      const cut = await sharp(png).extract({ left: 4 * (36 + 180 * c), top: 4 * (18 + 252 * r), width: 720, height: 1008 }).png().toBuffer();
      const v1 = !(cat.kind === 'domain' && cat.level > 1);
      const base = `core-${pad3(n)}`;
      const files = await encodeCard(cut, v1 ? 'v1' : 'later', base, v1);
      cards.push({ book: 'core', n, id: `DH Core ${pad3(n)}/270`, pdf: pg, row: r, col: c, kind: cat.kind, name: cat.name, domain: cat.domain, level: cat.level, shipped: v1, dir: v1 ? 'v1' : 'later', files });
    }
    console.log(`core p${pg} done`);
  }
  await doc.close();
}

if (!only || only === 'hf') {
  cards = cards.filter((c) => c.book !== 'hope-and-fear');
  const ocr = JSON.parse(fs.readFileSync(ocrPath, 'utf8'));
  const doc = await openPdf(hfPdf);
  const GENERIC = /^(SPELL|GRIMOIRE|ABILITY|ANCESTRY|COMMUNITY|TRANSFORMATION|DREAD DOMAIN|BLOOD DOMAIN)$/;
  for (let pg = 198; pg <= 204; pg++) {
    const { png, w, h } = await doc.page(pg, 4 / 3);
    if (w !== 2164 || h !== 2800) throw new Error(`hf p${pg}: render is ${w}x${h}`);
    const lines = ocr.items.find((i) => i.p === pg).lines.filter((l) => l.c > 0.6);
    // Cell of an OCR box: page fractions against the 636x892 grid at (129,62).
    const cellOf = (b) => { const cx = (b[0] + b[2]) / 2 * 2164, cy = (b[1] + b[3]) / 2 * 2800; return [Math.floor((cy - 62) / 892), Math.floor((cx - 129) / 636)]; };
    const foot = new Map(), titles = new Map();
    for (const l of lines) {
      const [r, c] = cellOf(l.b);
      if (r < 0 || r > 2 || c < 0 || c > 2) continue;
      const m = l.t.match(/DH\s*HF\s*(\d{3})\s*\/\s*063/);
      if (m) { foot.set(`${r},${c}`, Number(m[1])); continue; }
      const t = l.t.trim();
      if (/^[A-Z][A-Z ]{3,40}$/.test(t) && !GENERIC.test(t) && l.b[1] * 2800 - (62 + 892 * r) < 760) (titles.get(`${r},${c}`) ?? titles.set(`${r},${c}`, []).get(`${r},${c}`)).push(t);
    }
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
      const n = foot.get(`${r},${c}`);
      if (!n) throw new Error(`hf p${pg} r${r}c${c}: no footer id in the OCR`);
      const cut = await sharp(png).extract({ left: 129 + 636 * c, top: 62 + 892 * r, width: 636, height: 892 }).png().toBuffer();
      // Level 1 Dread cards are row 1 of p.198 (043-045); every other Dread card is kept for level-up.
      const dread = n >= 43;
      const v1 = !dread || n <= 45;
      const kind = n <= 24 ? 'subclass' : n <= 30 ? 'ancestry' : n <= 36 ? 'community' : n <= 42 ? 'transformation' : 'domain';
      const base = `hf-${pad3(n)}`;
      const files = await encodeCard(cut, v1 ? 'v1' : 'later', base, v1);
      cards.push({ book: 'hope-and-fear', n, id: `DH HF ${pad3(n)}/063`, pdf: pg, row: r, col: c, kind, ocrTitles: titles.get(`${r},${c}`) ?? [], shipped: v1, dir: v1 ? 'v1' : 'later', files });
    }
    console.log(`hf p${pg} done`);
  }
  await doc.close();
}

if (!only || only === 'class') {
  classes = [];
  const SCALE = { core: 3, 'hope-and-fear': 4 / 3 };
  const docs = { core: await openPdf(corePdf), 'hope-and-fear': await openPdf(hfPdf) };
  for (const [id, b] of Object.entries(boxes)) {
    if (id.startsWith('_')) continue;
    const s = SCALE[b.book];
    // Core pages are rendered without text so the figure is clean of the printed columns.
    const { png } = await docs[b.book].page(b.pdf, s, { noText: b.book === 'core' });
    const [x, y, w, h] = b.box.map((v) => Math.round(v * s));
    const region = await sharp(png).extract({ left: x, top: y, width: w, height: h }).png().toBuffer();
    const heroW = Math.min(480, w);
    const hero = await webp(sharp(region).resize({ width: heroW }), Q.hero);
    const hm = await sharp(hero).metadata();
    // Tile: the largest 4:5 window of the box, centred on the focal point.
    const tw = Math.min(w, Math.floor(h * 4 / 5)), th = Math.round(tw * 5 / 4);
    const left = Math.max(0, Math.min(w - tw, Math.round(b.focal[0] * w - tw / 2))), top = Math.max(0, Math.min(h - th, Math.round(b.focal[1] * h - th / 2)));
    const tile = await webp(sharp(region).extract({ left, top, width: tw, height: th }).resize({ width: Math.min(360, tw), height: Math.round(Math.min(360, tw) * 5 / 4) }), Q.tile);
    const tm = await sharp(tile).metadata();
    classes.push({
      id, book: b.book, pdf: b.pdf, why: b.why, box: b.box,
      hero: { file: `class-${id}.webp`, w: hm.width, h: hm.height, bytes: write('v1', `class-${id}.webp`, hero) },
      tile: { file: `class-${id}-tile.webp`, w: tm.width, h: tm.height, bytes: write('v1', `class-${id}-tile.webp`, tile) },
    });
    console.log(`class ${id} done`);
  }
  for (const d of Object.values(docs)) await d.close();
}

cards.sort((a, b) => a.book.localeCompare(b.book) || a.n - b.n);
fs.writeFileSync(path.join(out, 'cards.json'), JSON.stringify({ made: new Date().toISOString().slice(0, 10), cards, classes }, null, 1));
console.log(`cards ${cards.length} (v1 ${cards.filter((c) => c.shipped).length}), class art ${classes.length}`);
