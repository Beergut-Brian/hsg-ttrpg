import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ART_BASE, artSrcSet, artUrl, cardArt, classArt, rowEnd, subclassCardArt, tileCols } from "../../app/lib/builder/art";
import { ANCESTRIES, CARDS, CLASSES, COMMUNITIES, SUBCLASSES, TRANSFORMATIONS } from "../../app/lib/builder/data";
import { ArtImage, ArtMissing } from "../../app/components/builder/art";

describe("art helpers", () => {
  it("builds urls from the one base constant", () => {
    expect(artUrl("x.webp")).toBe(`${ART_BASE}/x.webp`);
    const a = cardArt("domain-card", "rune-ward")!;
    expect(artSrcSet([a.thumb, a])).toBe(`${ART_BASE}/${a.thumb.file} ${a.thumb.w}w, ${ART_BASE}/${a.file} ${a.w}w`);
  });
  it("the class panel opens after the last tile of the chosen tile's row", () => {
    expect(rowEnd(0, 2, 13)).toBe(2);
    expect(rowEnd(5, 2, 13)).toBe(6);
    expect(rowEnd(12, 4, 13)).toBe(13);
    expect(rowEnd(3, 4, 13)).toBe(4);
    expect(rowEnd(4, 3, 4)).toBe(4);
  });
  it("tile columns follow the breakpoints", () => {
    expect([tileCols(390), tileCols(719), tileCols(720), tileCols(1079), tileCols(1080)]).toEqual([2, 2, 3, 3, 4]);
  });
  it("every option the art screens show has its picture", () => {
    for (const k of CLASSES) expect(classArt(k.id), k.id).toBeTruthy();
    for (const s of SUBCLASSES) for (const t of ["foundation", "specialization", "mastery"] as const) expect(subclassCardArt(s.id, t), `${s.id} ${t}`).toBeTruthy();
    for (const a of ANCESTRIES) expect(cardArt("ancestry", a.id), a.id).toBeTruthy();
    for (const k of COMMUNITIES) expect(cardArt("community", k.id), k.id).toBeTruthy();
    for (const t of TRANSFORMATIONS) expect(cardArt("transformation", t.id), t.id).toBeTruthy();
    for (const k of CARDS.filter((c) => c.level === 1)) expect(cardArt("domain-card", k.id), k.id).toBeTruthy();
  });
});

describe("ArtImage", () => {
  const f = { file: "core-082-t.webp", w: 360, h: 505, bytes: 1 };
  it("renders a plain img with size, alt, lazy loading and async decoding", () => {
    const html = renderToStaticMarkup(createElement(ArtImage, { file: f, alt: "Rune Ward card" }));
    expect(html).toContain(`src="${ART_BASE}/core-082-t.webp"`);
    expect(html).toMatch(/width="360"/); expect(html).toMatch(/height="505"/);
    expect(html).toContain('alt="Rune Ward card"'); expect(html).toContain('loading="lazy"'); expect(html).toContain('decoding="async"');
  });
  it("the first row loads eagerly", () => {
    expect(renderToStaticMarkup(createElement(ArtImage, { file: f, alt: "x", eager: true }))).toContain('loading="eager"');
  });
  it("the missing-image fallback keeps the box, names the item and is announced as an image", () => {
    const html = renderToStaticMarkup(createElement(ArtMissing, { w: 360, h: 505, alt: "Rune Ward card", label: "Rune Ward", sigil: "star" }));
    expect(html).toContain("v-missing"); expect(html).toContain('role="img"'); expect(html).toContain('aria-label="Rune Ward card"'); expect(html).toContain("aspect-ratio:360 / 505"); expect(html).toContain("Rune Ward");
  });
  it("decorative art (class tiles) is hidden from screen readers when it falls back", () => {
    const html = renderToStaticMarkup(createElement(ArtMissing, { w: 360, h: 450, alt: "", label: "Bard" }));
    expect(html).toContain('aria-hidden="true"'); expect(html).not.toContain('role="img"');
  });
});

import { importText } from "../../app/lib/builder/storage";
describe("import refusal text", () => {
  it("names schema 2, not schema 1", () => {
    const r = importText("{}");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("(schema 2)");
  });
});
