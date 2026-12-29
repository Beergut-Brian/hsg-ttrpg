import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { desktopOnly } from "./desktop-only";
import { routeArt } from "./art-route";

desktopOnly(); // layout is checked at the four widths by resizing the one desktop browser

/** v1.5 F3 (Kaden's notes on the live v1.5): no camera button, whole gold frame on the chosen class tile, class grid of 3, cite chips that stay in their card. */
const WIDTHS = [390, 768, 1080, 1440];
const mk = (id: string, over: Record<string, unknown> = {}) => ({
  schema: 2, id, created: "2026-12-16T00:00:00.000Z", updated: "2026-12-16T00:00:00.000Z", name: id, pronouns: "", description: "", level: 1, portrait: null,
  look: { clothes: "", eyes: "", body: "", skin: "", attitude: "" }, classId: null, subclassId: null, featureChoices: {},
  ancestry: null, communityId: null, adjectives: [], traits: { agility: null, strength: null, finesse: null, instinct: null, presence: null, knowledge: null },
  primaryId: null, secondaryId: null, armorId: null, potion: "health", classItem: 0, spellFocus: "", gold: "", experiences: [{ name: "Busker" }, { name: "Cook" }], domainCardIds: [],
  background: [], connections: [], customEntries: [], dataVersion: "1.4.0", ...over,
});
async function seed(page: Page, c: ReturnType<typeof mk>) {
  await page.goto("/builder");
  await page.evaluate((x) => localStorage.setItem("dhb:characters:v1", JSON.stringify({ [x.id]: x })), c);
}
const open = async (page: Page, id: string, step: string) => { await page.goto(`/builder/edit?c=${id}&step=${step}`); await page.locator("#step-h").waitFor(); };
const SHOTS = process.env.BUILDER_SHOTS;

test.describe("You step", () => {
  test("Upload only: no Take photo button, no camera input, help text speaks of uploading", async ({ page }) => {
    await seed(page, mk("f3a")); await open(page, "f3a", "you");
    await expect(page.getByRole("button", { name: "Upload" })).toBeVisible();
    await expect(page.getByRole("button", { name: /take photo/i })).toHaveCount(0);
    await expect(page.getByTestId("portrait-camera")).toHaveCount(0);
    await expect(page.locator("input[capture]")).toHaveCount(0);
    await expect(page.locator("input[type=file]")).toHaveCount(1);
    const help = await page.locator(".sh-note", { hasText: "Portrait:" }).innerText();
    expect(help).toMatch(/upload/i);
    expect(help).not.toMatch(/take|camera|phone photo/i);
  });
});

test.describe("Choose a class", () => {
  test.use({ deviceScaleFactor: 2 });
  test("3 columns at 768, 1080 and 1440, 2 at 390; the panel opens under the chosen tile's row; arrow keys follow", async ({ page }) => {
    await routeArt(page);
    await seed(page, mk("f3b")); await open(page, "f3b", "class");
    const want: Record<number, number> = { 390: 2, 768: 3, 1080: 3, 1440: 3 };
    for (const w of WIDTHS) {
      await page.setViewportSize({ width: w, height: 900 });
      const cols = await page.evaluate(() => { const lis = [...document.querySelectorAll("ul.v-tiles")[0].querySelectorAll("li.v-tile")]; const top = lis[0].getBoundingClientRect().top; return lis.filter((l) => Math.abs(l.getBoundingClientRect().top - top) < 2).length; });
      expect(cols, `columns at ${w}`).toBe(want[w]);
      expect(await page.evaluate(() => getComputedStyle(document.querySelector("ul.v-tiles")!).gridTemplateColumns.split(" ").length), `css columns at ${w}`).toBe(want[w]);
    }
    for (const w of WIDTHS) {
      await page.setViewportSize({ width: w, height: 900 });
      const order = await page.evaluate(() => [...document.querySelectorAll("ul.v-tiles")[0].querySelectorAll("li.v-tile")].map((l) => l.getAttribute("data-opt")!));
      for (const idx of [0, 2, 3]) {
        await page.locator(`li[data-opt="${order[idx]}"] .v-tile__pick`).click();
        const per = want[w], rowEnd = Math.min(order.length, (Math.floor(idx / per) + 1) * per);
        const prev = await page.evaluate(() => { const p = document.querySelector("ul.v-tiles .v-panel"); return { opt: p?.previousElementSibling?.getAttribute("data-opt") ?? null, same: p?.parentElement === document.querySelector("ul.v-tiles") }; });
        expect(prev, `panel after ${order[idx]} at ${w}`).toEqual({ opt: order[rowEnd - 1], same: true });
      }
      // arrow keys: the next radio in reading order, across the row end, panel or not
      const per = want[w];
      await page.locator(`li[data-opt="${order[per - 1]}"] .v-tile__pick`).focus();
      await page.keyboard.press("ArrowRight");
      await expect(page.locator(`li[data-opt="${order[per]}"] .v-tile__pick`), `ArrowRight from the end of row 1 at ${w}`).toBeFocused();
      await page.keyboard.press("ArrowLeft");
      await expect(page.locator(`li[data-opt="${order[per - 1]}"] .v-tile__pick`)).toBeFocused();
    }
  });

  test("a chosen tile's gold frame is whole at all four cut corners, at every width", async ({ page }) => {
    await routeArt(page);
    await seed(page, mk("f3c")); await open(page, "f3c", "class");
    for (const w of WIDTHS) {
      await page.setViewportSize({ width: w, height: 1800 });
      await page.locator('li[data-opt="bard"] .v-tile__pick').click();
      const tile = page.locator('li[data-opt="bard"]');
      await expect.poll(() => tile.locator("img.v-tile__img").evaluate((e) => (e as HTMLImageElement).complete && (e as HTMLImageElement).naturalWidth > 0)).toBe(true);
      await page.mouse.move(0, 0);
      await tile.scrollIntoViewIfNeeded();
      await page.waitForTimeout(800);
      if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `f3-vp-${w}.png`) }); }
      const shot = await tile.screenshot({ animations: "disabled" });
      if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `f3-tile-${w}.png`), shot); }
      const { data, info } = await sharp(shot).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      const box = (await tile.boundingBox())!, c = 14, s = info.width / box.width, band = c / 2 + 1;
      const at = (x: number, y: number) => { const i = (Math.round(y * s) * info.width + Math.round(x * s)) * 3; return [data[i], data[i + 1], data[i + 2]]; };
      // a point on the gold band of each diagonal, a little inside the outer cut line
      const pts = { "top left": [band, band], "top right": [box.width - band, band], "bottom right": [box.width - band, box.height - band], "bottom left": [band, box.height - band] };
      for (const [name, [x, y]] of Object.entries(pts)) {
        const [r, g, b] = at(x, y);
        expect(r > 150 && r > b + 40 && g > 100, `${name} corner at ${w}: rgb(${r},${g},${b}) should be gold`).toBe(true);
      }
    }
  });

  test("the chosen panel's hero is cut at its own top corners only; the lower corners are whole", async ({ page }) => {
    await routeArt(page);
    await page.setViewportSize({ width: 1440, height: 1800 });
    await seed(page, mk("f3d", { classId: "sorcerer" })); await open(page, "f3d", "class");
    for (const w of WIDTHS) {
      await page.setViewportSize({ width: w, height: 1800 });
      await expect(page.getByTestId("class-panel")).toBeVisible();
      await page.waitForTimeout(500);
      const img = page.locator(".v-panel__hero img").first();
      await img.waitFor();
      const hits = await img.evaluate((el) => {
        const r = el.getBoundingClientRect(), cp = getComputedStyle(el).clipPath;
        const verts = (/polygon\((.*)\)/.exec(cp)?.[1] ?? "").split(/,(?![^(]*\))/).map((v) => v.trim());
        return { topLeftCut: document.elementFromPoint(r.left + 1, r.top + 1) !== el, verts };
      });
      // the picture's polygon keeps both lower corners square (…, 100% 100%, 0 100%, …) and cuts the top left; the top right only below 1080
      expect(hits.verts, `lower corners whole at ${w}`).toEqual(expect.arrayContaining([expect.stringMatching(/^100% 100%$/), expect.stringMatching(/^0(%|px) 100%$/)]));
      expect(hits.verts.length, `vertices at ${w}`).toBe(w < 1080 ? 6 : 5);
      expect(hits.topLeftCut, `top left cut at ${w}`).toBe(true);
    }
  });
});

