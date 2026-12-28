import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import subclasses from "../../app/data/daggerheart/subclasses.json";
import { routeArt } from "./art-route";

/** v1.5 U2: art screens (class tiles and panel, subclass cards, choices, heritage and card grids, viewer, thumbs). Runs at 390 and 1440. */
const SHOTS = process.env.BUILDER_SHOTS;
const phone = () => test.info().project.name === "phone-390";
const shot = async (page: Page, name: string, full = false) => {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(SHOTS, `${name}-${phone() ? "390" : "1440"}.png`), fullPage: full });
};
const sub = (classId: string) => (subclasses as { id: string; classId: string }[]).find((s) => s.classId === classId)!.id;
const mk = (id: string, over: Record<string, unknown> = {}) => ({
  schema: 2, id, created: "2026-12-16T00:00:00.000Z", updated: "2026-12-16T00:00:00.000Z", name: id, pronouns: "", description: "", level: 1, portrait: null,
  look: { clothes: "", eyes: "", body: "", skin: "", attitude: "" }, classId: null, subclassId: null, featureChoices: {},
  ancestry: null, communityId: null, adjectives: [], traits: { agility: null, strength: null, finesse: null, instinct: null, presence: null, knowledge: null },
  primaryId: null, secondaryId: null, armorId: null, potion: "health", classItem: 0, spellFocus: "", gold: "", experiences: [{ name: "Busker" }, { name: "Cook" }], domainCardIds: [],
  background: [], connections: [], customEntries: [], dataVersion: "1.4.0", ...over,
});
async function seed(page: Page, ...cs: ReturnType<typeof mk>[]) {
  await page.goto("/builder");
  await page.evaluate((list) => localStorage.setItem("dhb:characters:v1", JSON.stringify(Object.fromEntries(list.map((c) => [c.id, c])))), cs);
}
const open = async (page: Page, id: string, step: string) => { await page.goto(`/builder/edit?c=${id}&step=${step}`); await page.locator("#step-h").waitFor(); };
const loaded = (page: Page, sel: string) => page.locator(sel).evaluateAll((els) => els.every((e) => (e as HTMLImageElement).complete && (e as HTMLImageElement).naturalWidth > 0));
const noHScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

test.describe("U2 art screens", () => {
  test.beforeEach(async ({ page }) => { await routeArt(page); });

  test("class tiles: art, name plate, radio semantics; the panel opens right under the chosen tile's row", async ({ page }) => {
    await seed(page, mk("u2a")); await open(page, "u2a", "class");
    const tiles = page.locator("li.v-tile");
    await expect(tiles).toHaveCount(13);
    await expect(page.locator("li.v-tile img.v-tile__img").first()).toBeVisible();
    await expect.poll(() => loaded(page, "li.v-tile:nth-child(-n+4) img.v-tile__img")).toBe(true);
    await expect(page.locator('li[data-opt="bard"] .v-tile__doms')).toContainText(/Grace/);
    await expect(page.locator('li[data-opt="bard"] .v-tile__facts')).toContainText(/Evasion \d+/);
    await shot(page, "02a-class-before");
    await page.getByRole("radio", { name: /^Sorcerer/ }).click();
    const panel = page.getByTestId("class-panel");
    await expect(panel).toBeVisible();
    // the panel sits inside the same grid, straight after the row holding the chosen tile
    const rows = await page.evaluate(() => {
      const ul = document.querySelector("ul.v-tiles")!, p = ul.querySelector(".v-panel")!, chosen = ul.querySelector("li.v-tile.hsg-is-chosen")!;
      const before = p.previousElementSibling as HTMLElement;
      return { sameGrid: p.parentElement === ul, chosenTop: chosen.getBoundingClientRect().top, panelTop: p.getBoundingClientRect().top, prevBottom: before.getBoundingClientRect().bottom, panelFull: p.getBoundingClientRect().width / ul.getBoundingClientRect().width };
    });
    expect(rows.sameGrid).toBe(true);
    expect(rows.panelTop).toBeGreaterThanOrEqual(rows.prevBottom - 1);
    expect(rows.panelFull).toBeGreaterThan(0.99);
    await expect(panel.getByText("Hope feature")).toBeVisible();
    await expect(page.locator("ul.v-subcards li.v-subcard")).toHaveCount(2);
    expect(await noHScroll(page)).toBe(true);
    await panel.scrollIntoViewIfNeeded();
    await shot(page, "02b-class-after");
  });

  test("subclass cards: two columns on every width, Foundation card, zoom to the viewer, three-card row", async ({ page }) => {
    await seed(page, mk("u2b", { classId: "sorcerer" })); await open(page, "u2b", "class");
    const cards = page.locator("ul.v-subcards li.v-subcard");
    await expect(cards).toHaveCount(2);
    const [a, b] = await cards.evaluateAll((els) => els.map((e) => e.getBoundingClientRect()));
    expect(Math.abs(a.top - b.top)).toBeLessThan(2); // side by side
    expect(a.width).toBeGreaterThan(150);
    await expect(cards.first().locator("img.v-cardimg")).toHaveAttribute("alt", /subclass, Foundation card/);
    await cards.first().getByRole("button", { name: /full size/ }).click();
    const dlg = page.getByRole("dialog");
    await expect(dlg).toBeVisible();
    await expect(dlg.locator("img.v-cardimg")).toHaveAttribute("alt", /Foundation/);
    await expect.poll(() => loaded(page, "[role=dialog] img.v-cardimg")).toBe(true);
    await shot(page, "09b-viewer-subclass");
    await page.keyboard.press("Escape");
    await expect(dlg).toHaveCount(0);
    await expect(cards.first().getByRole("button", { name: /full size/ })).toBeFocused();
    await page.getByRole("radio", { name: new RegExp("^" + (await cards.first().locator(".v-name").innerText()).trim().split("\n")[0]) }).click();
    await expect(page.getByTestId("subclass-trio").locator("figure")).toHaveCount(3);
    await expect(page.getByTestId("subclass-trio").locator("figure.v-later")).toHaveCount(2);
    await expect(page.getByTestId("subclass-trio")).toContainText("later levels");
    await expect(page.locator("li.v-subcard.hsg-is-chosen .hsg-flag")).toBeVisible();
    await shot(page, "02c-subclass-chosen");
  });

  test("Martial Artist: choices block with a counter, four stance cards, the Favored trait", async ({ page }) => {
    await seed(page, mk("u2c", { classId: "brawler", subclassId: sub("brawler") })); await open(page, "u2c", "class");
    await page.locator('li[data-sub="martial-artist"]').click();
    const block = page.getByTestId("subclass-choices");
    await expect(block).toBeVisible();
    await expect(page.getByTestId("stance-counter")).toHaveText(/Picked 0 of 2/);
    await expect(block.locator("li.v-stance")).toHaveCount(4);
    await block.locator("li.v-stance label", { hasText: "Favored" }).click();
    await block.locator("li.v-stance label", { hasText: "Reliable" }).click();
    await expect(page.getByTestId("stance-counter")).toHaveText(/Picked 2 of 2/);
    await expect(block.locator("li.v-stance input:disabled")).toHaveCount(2);
    await page.locator("#stance-favored-trait").selectOption("strength");
    await block.scrollIntoViewIfNeeded();
    await shot(page, "02d-stances");
  });

  test("Elemental Origin: element chips in the choices block", async ({ page }) => {
    await seed(page, mk("u2d", { classId: "sorcerer", subclassId: "elemental-origin" })); await open(page, "u2d", "class");
    const chips = page.getByRole("radiogroup", { name: "Element" }).getByRole("radio");
    await expect(chips).toHaveCount(5);
    await chips.nth(1).click();
    await expect(chips.nth(1)).toHaveAttribute("aria-checked", "true");
    await expect(chips.nth(0)).toHaveAttribute("aria-checked", "false");
  });

  test("heritage: ancestry, community and transformation card grids; details drop in under the row; mixed thumbs", async ({ page }) => {
    await seed(page, mk("u2e", { classId: "sorcerer", subclassId: sub("sorcerer") })); await open(page, "u2e", "heritage");
    await expect(page.locator('ul[aria-label="Core Rulebook ancestries"] li.v-card')).toHaveCount(18);
    await expect(page.locator('ul[aria-label="Hope & Fear ancestries"] li.v-card')).toHaveCount(6);
    await page.getByRole("radio", { name: /^Elf/ }).click();
    const grid = page.locator('ul[aria-label="Core Rulebook ancestries"]');
    await expect(grid.getByTestId("card-detail")).toBeVisible();
    await page.getByRole("radio", { name: /^Loreborne/ }).click();
    await expect(page.locator('ul[aria-label="Community"] li.v-card')).toHaveCount(15);
    await expect(page.getByRole("radio", { name: /^No transformation/ })).toHaveAttribute("aria-checked", "true");
    await expect(page.locator('ul[aria-label="Transformation"] li.v-card')).toHaveCount(7);
    expect(await noHScroll(page)).toBe(true);
    await shot(page, "03a-heritage", true);
    await page.getByRole("radio", { name: /^Mixed ancestry/ }).click();
    const thumbs = page.getByTestId("mixed-thumbs");
    await expect(thumbs.locator("figure.v-half")).toHaveCount(2);
    await page.locator("#mix-first").selectOption({ index: 1 });
    await expect(thumbs.locator("figure.v-half")).toHaveCount(1);
    await page.locator("#mix-second").selectOption({ index: 2 });
    await expect(thumbs.locator("figure.v-half")).toHaveCount(0);
    await shot(page, "03b-heritage-mixed");
  });

  test("domain cards: grid with counter, blocked cards say why, viewer chooses and removes", async ({ page }) => {
    await seed(page, mk("u2f", { classId: "sorcerer", subclassId: sub("sorcerer") })); await open(page, "u2f", "cards");
    await expect(page.getByTestId("card-counter")).toHaveText(/Picked 0 of 2/);
    const cards = page.locator("li.v-card");
    await expect(cards).toHaveCount(6);
    await expect(cards.first().locator("img.v-cardimg")).toHaveAttribute("alt", /card/);
    await shot(page, "09a-domain-empty");
    await cards.nth(0).getByRole("button", { name: /full size/ }).click();
    await page.getByRole("dialog").getByRole("button", { name: /^Choose/ }).click();
    await expect(page.getByTestId("card-counter")).toHaveText(/Picked 1 of 2/);
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("dialog").locator("h2")).not.toHaveText("");
    await page.getByRole("dialog").getByRole("button", { name: /^Choose/ }).click();
    await expect(page.getByTestId("card-counter")).toHaveText(/Picked 2 of 2/);
    await page.keyboard.press("Escape");
    await expect(page.locator("li.v-card--blocked").first()).toContainText("Remove one first");
    await expect(page.locator("li.v-card.hsg-is-chosen")).toHaveCount(2);
    await cards.nth(0).getByRole("button", { name: "Details" }).click();
    await shot(page, "09a-domain-full");
    // a blocked card cannot be picked
    const blocked = page.locator("li.v-card--blocked").first();
    await blocked.locator(".v-pickrow__pick").click({ force: true });
    await expect(page.getByTestId("card-counter")).toHaveText(/Picked 2 of 2/);
    expect(await noHScroll(page)).toBe(true);
  });

  test("missing images: a visible fallback with the name, nothing broken, and the step still works", async ({ page }) => {
    await page.unroute("**/art/v1/**");
    await routeArt(page, { missing: () => true });
    await seed(page, mk("u2g", { classId: "sorcerer", subclassId: sub("sorcerer") })); await open(page, "u2g", "class");
    await expect(page.locator("li.v-tile .v-missing").first()).toBeVisible();
    for (const t of await page.locator("li.v-tile").all()) await t.scrollIntoViewIfNeeded(); // images load lazily
    await expect.poll(() => page.locator("li.v-tile .v-missing").count()).toBe(13);
    await expect(page.locator("li.v-subcard .v-missing")).toHaveCount(2);
    await expect(page.locator("li.v-subcard .v-missing").first()).toHaveAttribute("role", "img");
    await expect(page.locator("li.v-subcard .v-missing").first()).toHaveAttribute("aria-label", /subclass, Foundation card/);
    expect(await page.locator("img").evaluateAll((els) => els.filter((e) => (e as HTMLImageElement).complete && (e as HTMLImageElement).naturalWidth === 0).length)).toBe(0);
    await shot(page, "x-missing-class");
    await open(page, "u2g", "cards");
    await expect(page.locator("li.v-card .v-missing")).toHaveCount(6);
    await page.locator("li.v-card").first().click();
    await expect(page.getByTestId("card-counter")).toHaveText(/Picked 1 of 2/);
  });
});
