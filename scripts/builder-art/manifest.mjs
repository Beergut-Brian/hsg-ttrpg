// Build app/data/daggerheart/art.json from <out>/cards.json (what extract.mjs cut and read) and match every card to its data id.
// The match is made twice and compared (the two-pass rule for data edits):
//   pass A reads the printed name from the card (text layer for core, OCR for H&F) and matches it to the data name;
//   pass B uses the book's own order: core ids from the data's existing card refs and the 3-per-subclass numbering, H&F ids from the printed id ranges and grid position.
// Usage: node scripts/builder-art/manifest.mjs <art-out> [--apply-refs]   (--apply-refs also writes the missing alsoSrc.card refs and dataVersion 1.3.0)
import fs from 'node:fs';
import path from 'node:path';
import { norm, root } from './lib.mjs';

const out = process.argv[2];
const apply = process.argv.includes('--apply-refs');
const here = path.dirname(new URL(import.meta.url).pathname);
const dataDir = path.join(root, 'app/data/daggerheart');
const readData = (f) => JSON.parse(fs.readFileSync(path.join(dataDir, `${f}.json`), 'utf8'));
const { cards, classes } = JSON.parse(fs.readFileSync(path.join(out, 'cards.json'), 'utf8'));
const pad3 = (n) => String(n).padStart(3, '0');
const TIERS = ['foundation', 'specialization', 'mastery'];

const data = { 'domain-card': readData('domain-cards'), ancestry: readData('ancestries'), community: readData('communities'), transformation: readData('transformations'), subclass: readData('subclasses') };
const cardId = (c) => `DH ${c.book === 'core' ? 'Core' : 'HF'} ${pad3(c.n)}/${c.book === 'core' ? '270' : '063'}`;

// ---- pass B tables (the books' own order) ----
const CORE_SUBCLASS_ORDER = ['troubadour', 'wordsmith', 'warden-of-the-elements', 'warden-of-renewal', 'stalwart', 'vengeance', 'beastbound', 'wayfinder', 'nightwalker', 'syndicate', 'divine-wielder', 'winged-sentinel', 'elemental-origin', 'primal-origin', 'call-of-the-brave', 'call-of-the-slayer', 'school-of-knowledge', 'school-of-war'];
const HF_SUBCLASS_ORDER = ['executioners-guild', 'poisoners-guild', 'juggernaut', 'martial-artist', 'pact-of-the-endless', 'pact-of-the-wrathful', 'hedge', 'moon'];
const HF_FLAT = { // n -> [kind, id]; positions on p.203-204 and p.198 row 1
  25: ['ancestry', 'aetheris'], 26: ['ancestry', 'earthkin'], 27: ['ancestry', 'emberkin'], 28: ['ancestry', 'gnome'], 29: ['ancestry', 'skykin'], 30: ['ancestry', 'tidekin'],
  31: ['community', 'duneborne'], 32: ['community', 'freeborne'], 33: ['community', 'frostborne'], 34: ['community', 'hearthborne'], 35: ['community', 'reborne'], 36: ['community', 'warborne'],
  37: ['transformation', 'demigod'], 38: ['transformation', 'ghost'], 39: ['transformation', 'reanimated'], 40: ['transformation', 'shapeshifter'], 41: ['transformation', 'vampire'], 42: ['transformation', 'werewolf'],
  43: ['domain-card', 'blighting-strike'], 44: ['domain-card', 'umbral-veil'], 45: ['domain-card', 'voice-of-dread'],
};
const dataKind = (c) => (c.kind === 'domain' ? 'domain-card' : c.kind);

/** A and B for one shipped card: { kind, id, tier } or null. */
function passA(c) {
  const kind = dataKind(c);
  const names = c.book === 'core' ? [c.name] : c.ocrTitles;
  const rows = data[kind].filter((r) => (r.book ?? r.src.book) === c.book);
  const hit = rows.filter((r) => names.some((nm) => norm(nm).includes(norm(r.name)) || norm(r.name).includes(norm(nm)) && norm(nm).length > 4));
  const exact = hit.filter((r) => names.some((nm) => norm(nm) === norm(r.name)));
  const pick = exact.length === 1 ? exact : hit;
  if (pick.length !== 1) return { miss: names.length ? `ambiguous ${pick.map((r) => r.id)}` : 'no printed name read' };
  let tier = null;
  if (kind === 'subclass') tier = c.book === 'core' ? TIERS[Math.floor((c.pdf - 389) / 2)] : TIERS[c.col];
  return { kind, id: pick[0].id, tier };
}
function passB(c) {
  const kind = dataKind(c);
  if (c.book === 'core') {
    if (kind === 'subclass') { const k = Math.floor((c.n - 1) / 3); return { kind, id: CORE_SUBCLASS_ORDER[k], tier: TIERS[(c.n - 1) % 3] }; }
    const row = data[kind].find((r) => (r.book ?? r.src.book) === 'core' && (r.src?.card?.includes(`DH Core ${pad3(c.n)}/270`) || r.alsoSrc?.card?.includes(`DH Core ${pad3(c.n)}/270`)));
    return row ? { kind, id: row.id, tier: null } : { miss: 'no data row carries this card id' };
  }
  if (c.n <= 24) return { kind: 'subclass', id: HF_SUBCLASS_ORDER[Math.floor((c.n - 1) / 3)], tier: TIERS[(c.n - 1) % 3] };
  const f = HF_FLAT[c.n];
  return f ? { kind: f[0], id: f[1], tier: null } : { miss: 'no entry (not a level 1 card)' };
}

const lines = [], rows = [], problems = [];
let agree = 0, bOnly = 0;
for (const c of cards.filter((x) => x.shipped)) {
  const a = passA(c), b = passB(c);
  const same = a.id && b.id && a.id === b.id && a.kind === b.kind && a.tier === b.tier;
  if (same) agree++;
  else if (!a.id && b.id) bOnly++;
  else problems.push(`${cardId(c)} (p.${c.pdf} r${c.row}c${c.col}): A ${JSON.stringify(a)} vs B ${JSON.stringify(b)}`);
  const final = b.id ? b : a;
  rows.push({ c, a, b, final, same });
  lines.push(`| ${cardId(c)} | ${c.pdf} r${c.row + 1}c${c.col + 1} | ${c.book === 'core' ? c.name : c.ocrTitles.join(' / ') || '(none read)'} | ${a.id ? `${a.id}${a.tier ? ':' + a.tier : ''}` : `-- (${a.miss})`} | ${b.id ? `${b.id}${b.tier ? ':' + b.tier : ''}` : `-- (${b.miss})`} | ${same ? 'agree' : a.id ? 'DIFF' : 'B only'} |`);
}
if (problems.length) { console.error(`pass A and B disagree on ${problems.length} cards:\n${problems.join('\n')}`); process.exit(1); }

// every data row that the v1.5 screens show must be covered
const want = [];
for (const r of data['domain-card']) want.push(['domain-card', r.id, null]);
for (const k of ['ancestry', 'community', 'transformation']) for (const r of data[k]) want.push([k, r.id, null]);
for (const r of data.subclass) for (const t of TIERS) want.push(['subclass', r.id, t]);
const have = new Set(rows.map((x) => `${x.final.kind}:${x.final.id}:${x.final.tier ?? ''}`));
const missing = want.filter(([k, id, t]) => !have.has(`${k}:${id}:${t ?? ''}`));
if (missing.length) { console.error('data rows without a card:', missing); process.exit(1); }
if (have.size !== rows.length) { console.error(`two cards map to one id (${rows.length} cards, ${have.size} ids)`); process.exit(1); }

fs.writeFileSync(path.join(out, 'refs-compare.md'), `| card | where | name read | pass A (name) | pass B (book order) | result |\n|---|---|---|---|---|---|\n${lines.join('\n')}\n`);
console.log(`refs: ${agree} agree, ${bOnly} pass-B only (no printed name read), 0 differ`);

// ---- reviewed subclass table ----
const subMap = {};
for (const x of rows.filter((y) => y.final.kind === 'subclass')) (subMap[x.final.id] ??= { book: x.c.book })[x.final.tier] = x.c.n;
fs.writeFileSync(path.join(here, 'subclass-map.json'), JSON.stringify({ _note: 'Card number of each subclass Foundation / Specialization / Mastery card (DH Core n/270, DH HF n/063). Checked by both passes in manifest.mjs and by eye on the contact sheets.', ...subMap }, null, 1) + '\n');

// ---- art.json ----
const titleCase = (s) => s.replace(/\b\w/g, (m) => m.toUpperCase());
const items = {};
const fileRec = (f) => ({ file: f.file, w: f.w, h: f.h, bytes: f.bytes });
for (const x of rows) {
  const { c, final } = x, rec = data[final.kind].find((r) => r.id === final.id);
  const key = `${final.kind}:${final.id}${final.tier ? ':' + final.tier : ''}`;
  const alt = final.kind === 'domain-card' ? `${rec.name}, ${rec.type} card, ${titleCase(rec.domain)} level ${rec.level}`
    : final.kind === 'subclass' ? `${rec.name} subclass, ${titleCase(final.tier)} card`
    : `${rec.name} ${final.kind} card`;
  items[key] = { kind: 'card', card: cardId(c), ...fileRec(c.files.full), thumb: fileRec(c.files.thumb), mini: fileRec(c.files.mini), alt, cite: { book: c.book, pdf: c.pdf } };
}
for (const k of classes) {
  items[`class:${k.id}`] = { kind: 'class-art', hero: fileRec(k.hero), tile: fileRec(k.tile), alt: '', cite: { book: k.book, pdf: k.pdf } };
}
const sorted = Object.fromEntries(Object.entries(items).sort(([a], [b]) => a.localeCompare(b)));
const totalBytes = Object.values(sorted).reduce((s, i) => s + (i.kind === 'card' ? i.bytes + i.thumb.bytes + i.mini.bytes : i.hero.bytes + i.tile.bytes), 0);
fs.writeFileSync(path.join(dataDir, 'art.json'), JSON.stringify({ version: 'v1', made: '2026-12-06', counts: { cards: rows.length, classArt: classes.length, files: Object.keys(sorted).length ? rows.length * 3 + classes.length * 2 : 0, totalBytes }, items: sorted }, null, 2) + '\n');
console.log(`art.json: ${rows.length} cards + ${classes.length} class art, ${(totalBytes / 1e6).toFixed(1)} MB`);

// ---- the missing alsoSrc.card refs ----
if (apply) {
  const byKey = new Map(rows.map((x) => [`${x.final.kind}:${x.final.id}:${x.final.tier ?? ''}`, x.c]));
  const files = { 'domain-card': 'domain-cards', ancestry: 'ancestries', community: 'communities', transformation: 'transformations', subclass: 'subclasses' };
  const changed = {};
  for (const [kind, file] of Object.entries(files)) {
    const list = data[kind];
    const next = list.map((r) => {
      let ref;
      if (kind === 'subclass') {
        const cs = TIERS.map((t) => byKey.get(`subclass:${r.id}:${t}`));
        const label = cs[0].book === 'core' ? `DH Core ${cs.map((c) => `${pad3(c.n)}/270`).join(', ')}` : `DH HF ${cs.map((c) => `${pad3(c.n)}/063`).join(', ')}`;
        ref = { book: cs[0].book, pdf: r.alsoSrc?.pdf ?? cs[0].pdf, card: `${r.name} (${label})` };
      } else if (r.book === 'hope-and-fear') {
        const c = byKey.get(`${kind}:${r.id}:`);
        ref = { book: c.book, pdf: r.alsoSrc?.pdf ?? c.pdf, card: `${r.name} (${cardId(c)})` };
      } else return r; // core rows already carry their card id
      if (r.alsoSrc && JSON.stringify(r.alsoSrc) === JSON.stringify(ref)) return r;
      const o = {}; for (const [k, v] of Object.entries(r)) { if (k === 'alsoSrc') continue; o[k] = v; if (k === 'src') o.alsoSrc = ref; }
      (changed[kind] ??= []).push(r.id);
      return o;
    });
    fs.writeFileSync(path.join(dataDir, `${file}.json`), JSON.stringify(next, null, 2) + '\n');
  }
  const v = readData('version'); v.dataVersion = '1.3.0'; v.date = '2026-12-06';
  fs.writeFileSync(path.join(dataDir, 'version.json'), JSON.stringify(v, null, 2) + '\n');
  console.log('refs written:', Object.fromEntries(Object.entries(changed).map(([k, l]) => [k, l.length])));
}
