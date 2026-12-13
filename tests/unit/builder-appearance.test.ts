import { describe, expect, it } from "vitest";
import { APPEARANCE, CLASSES, DATA_VERSION, SUGGESTED_TRAITS, getLookWords } from "../../app/lib/builder/data";
import { LOOK_KEYS } from "../../app/lib/builder/types";

describe("appearance.json (class guide Look words)", () => {
  it("has the nine core classes, each cited to its guide page", () => {
    expect(APPEARANCE.classes.map((a) => a.classId).sort()).toEqual(CLASSES.filter((c) => c.book === "core").map((c) => c.id).sort());
    // the same guide pages that carry each class's suggested traits and gear
    for (const a of APPEARANCE.classes) expect(a.src.pdf, a.classId).toBe(SUGGESTED_TRAITS.find((s) => s.classId === a.classId)!.src.pdf);
  });
  it("prints 7 Clothes (Sorcerer 6), 9 Eyes, 11 Body, 8 Skin and 5 Attitude words per class, no blanks or repeats", () => {
    for (const a of APPEARANCE.classes) {
      expect(LOOK_KEYS.map((k) => a.lists[k].length), a.classId).toEqual([a.classId === "sorcerer" ? 6 : 7, 9, 11, 8, 5]);
      for (const k of LOOK_KEYS) { expect(new Set(a.lists[k]).size).toBe(a.lists[k].length); expect(a.lists[k].every((w) => w.trim() === w && w.length > 0 && w.length <= 30)).toBe(true); }
    }
  });
  it("Eyes, Body and Skin are the same list on every page, and equal the shared lists", () => {
    for (const k of ["eyes", "body", "skin"] as const) for (const a of APPEARANCE.classes) expect(a.lists[k]).toEqual(APPEARANCE.shared[k]);
  });
  it("spot values read off the page images (pass B) and the text layer (pass A)", () => {
    const sorc = getLookWords("sorcerer").lists; // Core p.23 example sheet = guide p.17
    expect(sorc.clothes).toEqual(["always moving", "flamboyant", "inconspicuous", "layered", "ornate", "tight"]);
    expect(sorc.attitude).toContain("a wolf in sheep’s clothing");
    expect(getLookWords("seraph").lists.clothes).toEqual(["glowing", "rippling", "ornate", "tight", "modest", "strange", "natural"]);
    expect(APPEARANCE.shared.skin).toContain("falling snow");
  });
  it("Hope & Fear classes get free Clothes and Attitude plus the shared words", () => {
    for (const id of ["assassin", "brawler", "warlock", "witch"]) {
      const w = getLookWords(id); expect(w.shared, id).toBe(true);
      expect(w.lists.clothes).toEqual([]); expect(w.lists.attitude).toEqual([]); expect(w.lists.eyes).toEqual(APPEARANCE.shared.eyes);
    }
    expect(getLookWords(null).shared).toBe(true);
  });
  it("dataVersion moved with the data change", () => { expect(DATA_VERSION).toBe("1.4.0"); });
});
