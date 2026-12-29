/* eslint-disable @typescript-eslint/no-explicit-any -- the data files are untyped JSON, walked generically */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { ART, ART_BASE, artUrl, cardArt, cardSheetCite, classArt, subclassCardArt } from "../../app/lib/builder/art";
import type { ArtFile, CardArt, ClassArt } from "../../app/lib/builder/art";

// Official card art and class art (run A1). The images live on Cloudflare R2, not in the repo; art.json is the manifest.
const root = path.resolve(__dirname, "../..");
const dir = path.join(root, "app/data/daggerheart");
const read = (f: string): any[] => JSON.parse(fs.readFileSync(path.join(dir, f + ".json"), "utf8"));
const domainCards = read("domain-cards"), ancestries = read("ancestries"), communities = read("communities"), transformations = read("transformations"), subclasses = read("subclasses"), classes = read("classes");
const TIERS = ["foundation", "specialization", "mastery"] as const;
const entries = Object.entries(ART);
const cardEntries = entries.filter(([, a]) => a.kind === "card") as [string, CardArt][];
const classEntries = entries.filter(([, a]) => a.kind === "class-art") as [string, ClassArt][];
const files = (a: CardArt | ClassArt): ArtFile[] => (a.kind === "card" ? [a, a.thumb, a.mini] : [a.hero, a.tile]);

// Caps from ART-PLAN §2 (no file over 120 KB) and the first-view budgets of §6 (step 2 under 600 KB, step 9 under 250 KB).
const FILE_CAP = 120 * 1024, TOTAL_CAP = 16 * 1000 * 1000;

describe("art manifest covers every id the v1.5 screens show", () => {
  it("has a card for each domain card, ancestry, community and transformation", () => {
    for (const r of domainCards) expect(cardArt("domain-card", r.id), `domain-card ${r.id}`).toBeDefined();
    for (const r of ancestries) expect(cardArt("ancestry", r.id), `ancestry ${r.id}`).toBeDefined();
    for (const r of communities) expect(cardArt("community", r.id), `community ${r.id}`).toBeDefined();
    for (const r of transformations) expect(cardArt("transformation", r.id), `transformation ${r.id}`).toBeDefined();
  });
  it("has Foundation, Specialization and Mastery cards for every subclass", () => {
    for (const r of subclasses) for (const t of TIERS) expect(subclassCardArt(r.id, t), `${r.id} ${t}`).toBeDefined();
  });
  it("has hero and tile art for every class", () => {
    for (const r of classes) expect(classArt(r.id), `class ${r.id}`).toBeDefined();
  });
  it("has nothing else: every manifest key points to a data id", () => {
    const ids: Record<string, Set<string>> = { "domain-card": new Set(domainCards.map((r) => r.id)), ancestry: new Set(ancestries.map((r) => r.id)), community: new Set(communities.map((r) => r.id)), transformation: new Set(transformations.map((r) => r.id)), subclass: new Set(subclasses.map((r) => r.id)), class: new Set(classes.map((r) => r.id)) };
    for (const [key] of entries) {
      const [kind, id, tier] = key.split(":");
      expect(ids[kind], key).toBeDefined();
      expect(ids[kind].has(id), key).toBe(true);
      expect(kind === "subclass" ? TIERS.includes(tier as any) : tier === undefined, key).toBe(true);
    }
    expect(cardEntries.length).toBe(domainCards.length + ancestries.length + communities.length + transformations.length + subclasses.length * 3);
    expect(classEntries.length).toBe(classes.length);
    expect(cardEntries.length).toBe(153);
    expect(classEntries.length).toBe(13);
  });
});

describe("manifest card ids equal the data's card refs", () => {
  it("domain cards, ancestries, communities, transformations", () => {
    const rows: [string, any[], string][] = [["domain-card", domainCards, "src"], ["ancestry", ancestries, "alsoSrc"], ["community", communities, "alsoSrc"], ["transformation", transformations, "alsoSrc"]];
    for (const [kind, list, field] of rows) for (const r of list) {
      const a = cardArt(kind as any, r.id)!;
      const label: string = (r.alsoSrc && kind === "domain-card" && r.book === "hope-and-fear" ? r.alsoSrc : r[field])?.card;
      expect(label, `${kind} ${r.id} has a card ref`).toBeTruthy();
      expect(label.endsWith(`(${a.card})`), `${kind} ${r.id}: ${label} vs ${a.card}`).toBe(true);
    }
  });
  it("subclasses: the three card ids of the data's ref are the manifest's Foundation, Specialization, Mastery cards", () => {
    for (const r of subclasses) {
      const ids = TIERS.map((t) => subclassCardArt(r.id, t)!.card);
      const m = (r.alsoSrc?.card as string | undefined)?.match(/^(.*) \((DH (?:Core|HF) .*)\)$/);
      expect(m, `${r.id} has a card ref`).toBeTruthy();
      expect(m![1]).toBe(r.name);
      expect(m![2]).toBe([ids[0], ...ids.slice(1).map((c) => c.replace(/^DH (Core|HF) /, ""))].join(", "));
      expect(new Set(ids).size).toBe(3);
    }
  });
  it("no two manifest entries share a card id or a file name", () => {
    expect(new Set(cardEntries.map(([, a]) => a.card)).size).toBe(cardEntries.length);
    const names = entries.flatMap(([, a]) => files(a).map((f) => f.file));
    expect(new Set(names).size).toBe(names.length);
  });
  it("cites point at the card sheet pages of the right book", () => {
    for (const [key, a] of entries) {
      const { book, pdf } = a.cite;
      if (a.kind === "card") expect(book === "core" ? pdf >= 389 && pdf <= 397 || pdf >= 368 && pdf <= 370 : pdf >= 198 && pdf <= 204, `${key} ${book} ${pdf}`).toBe(true);
      if (a.kind === "card") expect(a.card.startsWith(book === "core" ? "DH Core " : "DH HF "), key).toBe(true);
    }
    const c = cardSheetCite(cardArt("domain-card", "rune-ward")!);
    expect(c.label).toBe("Card: Core p.367");
    expect(c.href).toBe("/resources/core-rulebook?p=368");
  });
});

describe("art.ts", () => {
  it("builds URLs from one base constant (default: R2 next to the PDFs)", () => {
    expect(ART_BASE).toBe(process.env.NEXT_PUBLIC_ART_BASE?.replace(/\/+$/, "") || "https://pdfs.highsodiumgaming.com/art/v1");
    const a = cardArt("domain-card", "rune-ward")!;
    expect(artUrl(a)).toBe(`${ART_BASE}/core-082.webp`);
    expect(artUrl(a.thumb)).toBe(`${ART_BASE}/core-082-t.webp`);
  });
  it("gives informative alt text to cards and none to class art", () => {
    expect(cardArt("domain-card", "rune-ward")!.alt).toBe("Rune Ward, spell card, Arcana level 1");
    expect(subclassCardArt("troubadour", "foundation")!.alt).toBe("Troubadour subclass, Foundation card");
    for (const [key, a] of cardEntries) expect(a.alt.length, key).toBeGreaterThan(8);
    for (const [key, a] of classEntries) expect(a.alt, key).toBe("");
  });
});

describe("size caps", () => {
  it("no file is over 120 KB, and sizes are what each use needs", () => {
    for (const [key, a] of entries) for (const f of files(a)) { expect(f.bytes, `${key} ${f.file}`).toBeLessThanOrEqual(FILE_CAP); expect(f.bytes).toBeGreaterThan(500); }
    for (const [key, a] of cardEntries) {
      expect([720, 636], key).toContain(a.w);
      expect([1008, 892], key).toContain(a.h);
      expect(a.thumb.w).toBe(360);
      expect(a.mini.w).toBe(120);
      expect(Math.abs(a.thumb.h / a.thumb.w - a.h / a.w), key).toBeLessThan(0.01);
      expect(a.mini.bytes, key).toBeLessThan(12 * 1024);
    }
    for (const [key, a] of classEntries) { expect(a.hero.w, key).toBeLessThanOrEqual(840); expect(a.tile.w / a.tile.h, key).toBeCloseTo(1.5, 1); expect(a.tile.w, key).toBeLessThanOrEqual(760); expect(a.tile.file, key).toBe(`class-${key.replace('class:', '')}-tile-v2.webp`); }
  });
  it("all files together stay under the total cap", () => {
    const total = entries.reduce((s, [, a]) => s + files(a).reduce((t, f) => t + f.bytes, 0), 0);
    expect(total).toBeLessThanOrEqual(TOTAL_CAP);
  });
  it("first views fit their budgets: step 2 under 600 KB, step 9 under 250 KB", () => {
    const tiles = classEntries.reduce((s, [, a]) => s + a.tile.bytes, 0);
    const biggest = (kind: string, n: number) => cardEntries.filter(([k]) => k.startsWith(kind)).map(([, a]) => a.thumb.bytes).sort((a, b) => b - a).slice(0, n).reduce((s, b) => s + b, 0);
    expect(tiles + biggest("subclass", 6)).toBeLessThan(600 * 1024);
    expect(biggest("domain-card", 6)).toBeLessThan(250 * 1024);
  });
});

// Reads the real files only where the art run left them (../art-out/v1 beside the site); CI has no such folder.
const artDir = path.resolve(root, "../art-out/v1");
describe.skipIf(!fs.existsSync(artDir))("files in ../art-out/v1 match the manifest", () => {
  it("every manifest file exists with its bytes and dimensions, and nothing else is there", async () => {
    const sharp = (await import("sharp")).default;
    const want = new Map<string, ArtFile>();
    for (const [, a] of entries) for (const f of files(a)) want.set(f.file, f);
    // the first class art (class-<id>.webp, class-<id>-tile.webp) stays beside the v2 files until the site that uses v2 is live
    expect(fs.readdirSync(artDir).filter((n) => !/^class-[a-z]+(-tile)?\.webp$/.test(n)).sort()).toEqual([...want.keys()].sort());
    for (const [name, f] of want) {
      expect(fs.statSync(path.join(artDir, name)).size, name).toBe(f.bytes);
      const m = await sharp(path.join(artDir, name)).metadata();
      expect([m.format, m.width, m.height], name).toEqual(["webp", f.w, f.h]);
    }
  });
});
