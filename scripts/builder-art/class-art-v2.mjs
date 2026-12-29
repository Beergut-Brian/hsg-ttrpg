// F3: class art (tile and hero) from the full painting on a subclass Foundation card. See class-art-v2.json and the README.
// Usage: node scripts/builder-art/class-art-v2.mjs --core <full-art-cards.pdf> --hf <hope-and-fear.pdf> --out <art-out> [--only id,id]
// Writes <out>/v1/class-<id>-tile-v2.webp (3:2) and class-<id>-v2.webp (hero), updates <out>/cards.json (classes) and app/data/daggerheart/art.json.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { openPdf, sharp, root } from './lib.mjs';
import { createRequire } from 'node:module';

const arg = (k) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : undefined; };
const [corePdf, hfPdf, out] = ['core', 'hf', 'out'].map(arg);
const only = arg('only')?.split(',');
const cache = arg('cache'); // dir of candidates already read (core-NNN-i.png); new ones are written there. pdf.js sometimes never answers for a card: such a card is retried on a fresh page
if (!corePdf || !hfPdf || !out) { console.error('usage: see header'); process.exit(2); }
const here = path.dirname(new URL(import.meta.url).pathname);
const cfg = JSON.parse(fs.readFileSync(path.join(here, 'class-art-v2.json'), 'utf8'));
const cj = JSON.parse(fs.readFileSync(path.join(out, 'cards.json'), 'utf8'));
const TILE_MAX = 760, HERO_MAX = 840;
const webp = (img, q) => img.webp({ quality: q, effort: 6 }).toBuffer();

/** Core: every image painted inside the card's cell that is big enough to be a painting, as PNG. */
async function corePaintings(cards) {
  const require = createRequire(path.join(root, 'package.json'));
  const { chromium } = require('playwright-core');
  const dir = path.join(root, 'node_modules', 'pdfjs-dist', 'build');
  const srv = http.createServer((req, res) => {
    const u = decodeURIComponent(req.url.split('?')[0]);
    if (u === '/') { res.setHeader('content-type', 'text/html'); return res.end('x'); }
    if (u === '/doc.pdf') { // with Range support: pdf.js asks for pieces of the 300 MB file and stalls when it gets the whole file back each time
      const size = fs.statSync(corePdf).size, m = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? '');
      res.setHeader('content-type', 'application/pdf'); res.setHeader('accept-ranges', 'bytes');
      if (!m) { res.setHeader('content-length', size); return fs.createReadStream(corePdf).pipe(res); }
      const a = +m[1], z = Math.min(size - 1, m[2] ? +m[2] : size - 1);
      res.statusCode = 206; res.setHeader('content-range', `bytes ${a}-${z}/${size}`); res.setHeader('content-length', z - a + 1);
      return fs.createReadStream(corePdf, { start: a, end: z }).pipe(res);
    }
    const f = path.join(dir, path.basename(u)); if (fs.existsSync(f)) { res.setHeader('content-type', 'text/javascript'); return fs.createReadStream(f).pipe(res); }
    res.statusCode = 404; res.end();
  }).listen(0, '127.0.0.1');
  await new Promise((r) => srv.once('listening', r));
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/ms-playwright/chromium-1248/chrome-linux64/chrome', args: ['--no-sandbox'] });
  const got = new Map();
  const cachePath = (n, i) => path.join(cache ?? '', `core-${String(n).padStart(3, '0')}-${i}.png`);
  for (const c of cards) {
    if (cache && fs.existsSync(cachePath(c.n, 0))) { const l = []; for (let i = 0; fs.existsSync(cachePath(c.n, i)); i++) l.push(fs.readFileSync(cachePath(c.n, i))); got.set(c.n, l); continue; }
    let r; for (let attempt = 1; !r; attempt++) { try { r = await one(c); } catch (e) { console.log(String(e.message)); if (attempt >= 4) throw e; } }
    got.set(c.n, r.map((x) => Buffer.from(x.b64, 'base64')));
    if (cache) r.forEach((x, i) => fs.writeFileSync(cachePath(c.n, i), Buffer.from(x.b64, 'base64')));
  }
  async function one(c) {
    const p = await b.newPage(); // one page per card: a long session ran the browser out of memory
    await p.goto(`http://127.0.0.1:${srv.address().port}/`);
    console.log('core card', c.n, 'page', c.pdf);
    const r = await Promise.race([new Promise((_, no) => setTimeout(() => no(new Error(`card ${c.n}: no answer in 100 s`)), 100000)), p.evaluate(async ({ pn, row, col }) => {
      const pdfjs = await import('/pdf.min.mjs'); pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
      window.__d ??= await pdfjs.getDocument({ url: '/doc.pdf', disableAutoFetch: true, rangeChunkSize: 1 << 20 }).promise;
      const pg = await window.__d.getPage(pn), ops = await pg.getOperatorList(), O = pdfjs.OPS;
      const mul = (a, m) => [a[0]*m[0]+a[2]*m[1], a[1]*m[0]+a[3]*m[1], a[0]*m[2]+a[2]*m[3], a[1]*m[2]+a[3]*m[3], a[0]*m[4]+a[2]*m[5]+a[4], a[1]*m[4]+a[3]*m[5]+a[5]];
      let ctm = [1, 0, 0, 1, 0, 0]; const st = [], cand = [];
      const x0 = 36 + 180 * col, t0 = 18 + 252 * row;
      for (let i = 0; i < ops.fnArray.length; i++) {
        const f = ops.fnArray[i], a = ops.argsArray[i];
        if (f === O.save) st.push(ctm); else if (f === O.restore) ctm = st.pop() ?? ctm; else if (f === O.transform) ctm = mul(ctm, a);
        else if (f === O.paintImageXObject) {
          const w = Math.hypot(ctm[0], ctm[1]), h = Math.hypot(ctm[2], ctm[3]), cx = ctm[4] + w / 2, cy = 792 - (ctm[5] + h) + h / 2;
          if (cx > x0 && cx < x0 + 180 && cy > t0 && cy < t0 + 252 && w > 150 && h > 100) cand.push(a[0]);
        }
      }
      const res = [];
      for (const name of cand) {
        const im = await new Promise((rs) => pg.objs.get(name, rs));
        const cv = new OffscreenCanvas(im.width, im.height), cx = cv.getContext('2d');
        if (im.bitmap) cx.drawImage(im.bitmap, 0, 0);
        else { const ch = im.data.length / (im.width * im.height), id = cx.createImageData(im.width, im.height); for (let i = 0, j = 0; i < id.data.length; i += 4, j += ch) { id.data[i] = im.data[j]; id.data[i + 1] = im.data[j + (ch > 1 ? 1 : 0)]; id.data[i + 2] = im.data[j + (ch > 1 ? 2 : 0)]; id.data[i + 3] = ch === 4 ? im.data[j + 3] : 255; } cx.putImageData(id, 0, 0); }
        const buf = new Uint8Array(await (await cv.convertToBlob({ type: 'image/png' })).arrayBuffer()); let bin = '';
        for (let i = 0; i < buf.length; i += 32768) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 32768));
        res.push({ name, b64: btoa(bin) });
      }
      return res;
    }, { pn: c.pdf, row: c.row, col: c.col })]);
    await p.close();
    return r;
  }
  await b.close(); srv.close();
  return got;
}
/** The card has a placeholder ("WORK IN PROGRESS", grey) painted under some paintings: take the candidate with the most colour. */
async function pickPainting(bufs) {
  let best = null;
  for (const b of bufs) {
    const { data, info } = await sharp(b).removeAlpha().resize({ width: 64 }).raw().toBuffer({ resolveWithObject: true });
    let s = 0; for (let i = 0; i < data.length; i += 3) s += Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]);
    const chroma = s / (data.length / 3);
    if (!best || chroma > best.chroma) best = { b, chroma };
  }
  return best.b;
}

const ids = Object.keys(cfg.classes).filter((id) => !only || only.includes(id));
const find = (book, n) => { const c = cj.cards.find((x) => x.book === book && x.n === n); if (!c) throw new Error(`card ${book} ${n} not in cards.json`); return c; };
const corePaint = await corePaintings(ids.filter((id) => cfg.classes[id].book === 'core').map((id) => find('core', cfg.classes[id].card)));
const hf = await openPdf(hfPdf);
const hfPages = new Map();
const report = [];
for (const id of ids) {
  const k = cfg.classes[id], card = find(k.book, k.card);
  let src, tileBox;
  if (k.book === 'core') {
    const buf = await pickPainting(corePaint.get(card.n)), m = await sharp(buf).metadata();
    const w = Math.min(m.width, Math.round(m.height * 3 / 2)), h = Math.round(w * 2 / 3);
    tileBox = { left: Math.round((m.width - w) / 2), top: Math.round((m.height - h) / 2), width: w, height: h };
    src = { buf, w: m.width, h: m.height };
  } else {
    if (!hfPages.has(card.pdf)) hfPages.set(card.pdf, (await hf.page(card.pdf, 4 / 3)).png);
    const [bx, by, bw] = k.box, cell = await sharp(hfPages.get(card.pdf)).extract({ left: 129 + 636 * card.col, top: 62 + 892 * card.row, width: 636, height: 892 }).png().toBuffer();
    const h = Math.round(bw * 2 / 3);
    src = { buf: await sharp(cell).extract({ left: bx, top: by, width: bw, height: h }).png().toBuffer(), w: bw, h };
    tileBox = { left: 0, top: 0, width: bw, height: h };
  }
  console.log(id, src.w, src.h, JSON.stringify(tileBox));
  const tileCut = sharp(src.buf).extract(tileBox);
  const tw = Math.min(tileBox.width, TILE_MAX), th = Math.round(tw * 2 / 3);
  const tileBuf = await webp(tileCut.resize({ width: tw, height: th, fit: 'fill' }), 76);
  const hw = Math.min(src.w, HERO_MAX), hh = Math.round(src.h * hw / src.w);
  const heroBuf = await webp(sharp(src.buf).resize({ width: hw, height: hh }), 78);
  const tileFile = `class-${id}-tile-v2.webp`, heroFile = `class-${id}-v2.webp`;
  fs.writeFileSync(path.join(out, 'v1', tileFile), tileBuf); fs.writeFileSync(path.join(out, 'v1', heroFile), heroBuf);
  const rec = cj.classes.find((c) => c.id === id);
  rec.tile = { file: tileFile, w: tw, h: th, bytes: tileBuf.length }; rec.hero = { file: heroFile, w: hw, h: hh, bytes: heroBuf.length };
  rec.source = { book: k.book, card: card.n, name: card.name, native: [src.w, src.h] };
  report.push(`${id}: ${k.book} card ${card.n}, source ${src.w}x${src.h}, tile ${tw}x${th} ${tileBuf.length} B, hero ${hw}x${hh} ${heroBuf.length} B`);
}
await hf.close();
fs.writeFileSync(path.join(out, 'cards.json'), JSON.stringify(cj, null, 1));
const artPath = path.join(root, 'app', 'data', 'daggerheart', 'art.json'), art = JSON.parse(fs.readFileSync(artPath, 'utf8'));
for (const id of ids) { const rec = cj.classes.find((c) => c.id === id); art.items[`class:${id}`].tile = { ...rec.tile }; art.items[`class:${id}`].hero = { ...rec.hero }; }
fs.writeFileSync(artPath, JSON.stringify(art, null, 2) + '\n');
console.log(report.join('\n'));
