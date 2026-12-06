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

/**
 * Replace the page paper around a cut-out figure with a painted ground, so the class art is artwork only.
 * Paper = pixels close to the paper colour that connect to the box edge (flood fill). In that region and a
 * band around it, colour-to-alpha against the paper and composite onto the ground: out = c + (1 - a)(bg - paper).
 * opts: { bg: '#rrggbb' | [x, y] (page points inside the box to sample), tol, band (page points), holes (enclosed paper too), seam (x, page points) }.
 */
async function unpaper(png, opts, s, box) {
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H } = info;
  const px = (i) => [data[i * 3], data[i * 3 + 1], data[i * 3 + 2]];
  // paper colour: the brightest common colour on the border
  const border = [];
  for (let x = 0; x < W; x += 2) border.push(x, (H - 1) * W + x);
  for (let y = 0; y < H; y += 2) border.push(y * W, y * W + W - 1);
  const bright = border.map(px).filter((c) => Math.min(...c) > 200);
  const paper = bright.length ? [0, 1, 2].map((k) => bright.map((c) => c[k]).sort((a, b) => a - b)[bright.length >> 1]) : [247, 244, 238];
  const bg = typeof opts.bg === 'string'
    ? [1, 3, 5].map((k) => parseInt(opts.bg.slice(k, k + 2), 16))
    : px(Math.round((opts.bg[1] - box[1]) * s) * W + Math.round((opts.bg[0] - box[0]) * s));
  const tol = opts.tol ?? 34;
  const near = (i) => { const c = px(i); return Math.max(Math.abs(c[0] - paper[0]), Math.abs(c[1] - paper[1]), Math.abs(c[2] - paper[2])) <= tol; };
  const mask = new Uint8Array(W * H);
  const stack = border.filter(near);
  for (const i of stack) mask[i] = 1;
  while (stack.length) {
    const i = stack.pop(), x = i % W;
    for (const j of [i - W, i + W, x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1]) if (j >= 0 && j < W * H && !mask[j] && near(j)) { mask[j] = 1; stack.push(j); }
  }
  // connected components of the pixels where test(i) holds; calls each(list) per component
  const comps = (test, each) => {
    const seen = new Uint8Array(W * H);
    for (let i0 = 0; i0 < W * H; i0++) {
      if (seen[i0] || !test(i0)) continue;
      const list = [i0]; seen[i0] = 1;
      for (let k = 0; k < list.length; k++) {
        const i = list[k], x = i % W;
        for (const j of [i - W, i + W, x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1]) if (j >= 0 && j < W * H && !seen[j] && test(j)) { seen[j] = 1; list.push(j); }
      }
      each(list);
    }
  };
  // holes: paper enclosed by the figure (e.g. between an arm and the body), when larger than 20 points square
  if (opts.holes) comps((i) => !mask[i] && near(i), (l) => { if (l.length > (20 * s) ** 2) for (const i of l) mask[i] = 1; });
  // specks: small islands left in the paper (the page's bullet squares, dust) are painted over too
  comps((i) => !mask[i], (l) => { if (l.length < (12 * s) ** 2) for (const i of l) mask[i] = 2; });
  // band: grow the mask (box-shaped, two passes) so the soft edge of the figure blends too
  const r = Math.max(1, Math.round((opts.band ?? 3) * s));
  const grow = new Uint8Array(mask);
  const run = (get, set, n, len) => { for (let a = 0; a < n; a++) { let last = -1e9; for (let b = 0; b < len; b++) { if (get(a, b)) last = b; if (b - last <= r) set(a, b); } last = 1e9; for (let b = len - 1; b >= 0; b--) { if (get(a, b)) last = b; if (last - b <= r) set(a, b); } } };
  const tmp = new Uint8Array(W * H);
  run((y, x) => mask[y * W + x], (y, x) => { tmp[y * W + x] = 1; }, H, W);
  run((x, y) => tmp[y * W + x], (x, y) => { grow[y * W + x] = 1; }, W, H);
  const out = Buffer.from(data);
  for (let i = 0; i < W * H; i++) {
    if (!grow[i]) continue;
    if (mask[i] === 2) { for (let k = 0; k < 3; k++) out[i * 3 + k] = bg[k]; continue; }
    const c = px(i);
    const a = Math.min(1, Math.max(0, ...[0, 1, 2].map((k) => (paper[k] - c[k]) / Math.max(1, paper[k]))));
    for (let k = 0; k < 3; k++) out[i * 3 + k] = Math.max(0, Math.min(255, Math.round(c[k] + (1 - a) * (bg[k] - paper[k]))));
  }
  // seam: the hairline where the page's dark sidebar meets the paper (x in page points) takes the ground beside it
  if (opts.seam != null) {
    const sx = Math.round((opts.seam - box[0]) * s), d = Math.max(3, Math.round(3 * s));
    for (let y = 0; y < H; y++) {
      const l = (y * W + sx - d) * 3, rr = (y * W + sx + d) * 3;
      if (Math.max(...[0, 1, 2].map((k) => Math.abs(out[l + k] - out[rr + k]))) > 24) continue; // the figure crosses here
      for (let x = sx - d + 1; x < sx + d; x++) for (let k = 0; k < 3; k++) out[(y * W + x) * 3 + k] = Math.round(out[l + k] + (out[rr + k] - out[l + k]) * (x - sx + d) / (2 * d));
    }
  }
  return sharp(out, { raw: { width: W, height: H, channels: 3 } }).png().toBuffer();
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
    let region = await sharp(png).extract({ left: x, top: y, width: w, height: h }).png().toBuffer();
    if (b.paper) region = await unpaper(region, b.paper, s, b.box);
    const heroW = Math.min(480, w);
    const hero = await webp(sharp(region).resize({ width: heroW }), Q.hero);
    const hm = await sharp(hero).metadata();
    // Tile: the largest 4:5 window of the box, centred on the focal point.
    const tw = Math.min(w, Math.floor(h * 4 / 5)), th = Math.round(tw * 5 / 4);
    const left = Math.max(0, Math.min(w - tw, Math.round(b.focal[0] * w - tw / 2))), top = Math.max(0, Math.min(h - th, Math.round(b.focal[1] * h - th / 2)));
    const tile = await webp(sharp(region).extract({ left, top, width: tw, height: th }).resize({ width: Math.min(360, tw), height: Math.round(Math.min(360, tw) * 5 / 4) }), Q.tile);
    const tm = await sharp(tile).metadata();
    classes.push({
      id, book: b.book, pdf: b.pdf, why: b.why, box: b.box, paper: b.paper,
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
