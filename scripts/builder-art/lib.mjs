// Shared helpers for the art scripts: open a PDF once in headless Chromium with pdf.js, render pages, read text positions.
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

export const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');
const require = createRequire(path.join(root, 'package.json'));
export const sharp = require('sharp');
const { chromium } = require('playwright-core');

/** Open a PDF. Returns { page(n, scale, { noText }) -> { png: Buffer, w, h }, text(n) -> [{ s, x, y }] (pt, y from the top), close() }. */
export async function openPdf(pdf) {
  const pdfjsDir = path.join(root, 'node_modules', 'pdfjs-dist', 'build');
  const srv = http.createServer((req, res) => {
    const u = decodeURIComponent(req.url.split('?')[0]);
    if (u === '/') { res.setHeader('content-type', 'text/html'); return res.end('<canvas id=c></canvas>'); }
    if (u === '/doc.pdf') { res.setHeader('content-type', 'application/pdf'); return fs.createReadStream(pdf).pipe(res); }
    const f = path.join(pdfjsDir, path.basename(u));
    if (fs.existsSync(f)) { res.setHeader('content-type', 'text/javascript'); return fs.createReadStream(f).pipe(res); }
    res.statusCode = 404; res.end();
  }).listen(0, '127.0.0.1');
  await new Promise((r) => srv.once('listening', r));
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || '/ms-playwright/chromium-1248/chrome-linux64/chrome',
    args: ['--use-gl=swiftshader', '--no-sandbox'],
  });
  const p = await browser.newPage();
  await p.goto(`http://127.0.0.1:${srv.address().port}/`);
  await p.evaluate(async () => {
    const pdfjs = await import('/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
    window.__doc = await pdfjs.getDocument({ url: '/doc.pdf', disableAutoFetch: true, rangeChunkSize: 1 << 20 }).promise;
  });
  return {
    async page(n, scale, { noText = false } = {}) {
      const r = await p.evaluate(async ({ n, scale, noText }) => {
        if (noText) { window.__ft ??= [CanvasRenderingContext2D.prototype.fillText, CanvasRenderingContext2D.prototype.strokeText]; CanvasRenderingContext2D.prototype.fillText = CanvasRenderingContext2D.prototype.strokeText = () => {}; }
        else if (window.__ft) [CanvasRenderingContext2D.prototype.fillText, CanvasRenderingContext2D.prototype.strokeText] = window.__ft;
        const pg = await window.__doc.getPage(n);
        const vp = pg.getViewport({ scale });
        const c = document.getElementById('c'); c.width = vp.width; c.height = vp.height;
        await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
        return { url: c.toDataURL('image/png'), w: c.width, h: c.height };
      }, { n, scale, noText });
      return { png: Buffer.from(r.url.split(',')[1], 'base64'), w: r.w, h: r.h };
    },
    async text(n) {
      return p.evaluate(async (n) => {
        const pg = await window.__doc.getPage(n);
        const H = pg.getViewport({ scale: 1 }).height;
        const t = await pg.getTextContent();
        return t.items.filter((i) => i.str.trim()).map((i) => ({ s: i.str, x: i.transform[4], y: H - i.transform[5] }));
      }, n);
    },
    async close() { await browser.close(); srv.close(); },
  };
}

export const norm = (s) => s.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '');
