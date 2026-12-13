// Compare pass A (work/a-appearance, text layer) with pass B (work/b-appearance, page images) and build
// app/data/daggerheart/appearance.json. A difference not listed in resolutions-appearance.json stops the build.
// Usage: node scripts/builder-data/build-appearance.mjs
import path from 'node:path';
import fs from 'node:fs';
import { ROOT, WORK, readJson, slug, writeJson } from './lib.mjs';

const A = readJson(path.join(WORK, 'a-appearance', 'appearance.json'));
const B = readJson(path.join(WORK, 'b-appearance', 'appearance.json'));
const resFile = path.join(ROOT, 'scripts/builder-data/resolutions-appearance.json');
const res = fs.existsSync(resFile) ? readJson(resFile) : {};
const KEYS = ['clothes', 'eyes', 'body', 'skin', 'attitude'];
const diffs = [], unresolved = [];
const classes = B.map((b) => {
  const a = A.find((x) => x.pdf === b.pdf);
  const lists = {};
  for (const k of KEYS) {
    const key = `appearance.${slug(b.class)}.${k}`;
    if (JSON.stringify(a?.[k]) === JSON.stringify(b[k])) { lists[k] = b[k]; continue; }
    const r = res[key];
    diffs.push(`| ${key} | ${JSON.stringify(a?.[k])} | ${JSON.stringify(b[k])} | ${r ? JSON.stringify(r.value) + ' (' + r.why + ')' : '**UNRESOLVED**'} |`);
    if (!r) { unresolved.push(key); lists[k] = b[k]; } else lists[k] = r.value;
  }
  if (slug(a?.class ?? '') !== slug(b.class)) unresolved.push(`appearance.pdf${b.pdf}.class: ${a?.class} vs ${b.class}`);
  return { classId: slug(b.class), lists, src: { guide: 'Class guide', pdf: b.pdf } };
});
const same = (k) => classes.every((c) => JSON.stringify(c.lists[k]) === JSON.stringify(classes[0].lists[k]));
for (const k of ['eyes', 'body', 'skin']) if (!same(k)) unresolved.push(`appearance.shared.${k}: lists differ between classes`);
const out = {
  // Eyes, Body and Skin are printed identically on every guide page; the four Hope & Fear classes (no guide) offer these.
  shared: { eyes: classes[0].lists.eyes, body: classes[0].lists.body, skin: classes[0].lists.skin, src: { guide: 'Class guide', pdf: classes[0].src.pdf } },
  classes,
};
fs.writeFileSync(path.join(WORK, 'diff-appearance.md'), ['| key | pass A | pass B | resolved |', '|---|---|---|---|', ...diffs, ''].join('\n'));
console.log(`${classes.length} classes, ${diffs.length} differences`);
if (unresolved.length) { console.error('UNRESOLVED:\n' + unresolved.join('\n')); process.exit(1); }
writeJson(path.join(ROOT, 'app/data/daggerheart/appearance.json'), out);
