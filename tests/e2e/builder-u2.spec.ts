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
/** Puts a portrait for the character into the browser's IndexedDB, as the You step does. */
async function putPortrait(page: Page, id: string) {
  await page.evaluate(async (cid) => {
    const cv = document.createElement("canvas"); cv.width = 256; cv.height = 256; const g = cv.getContext("2d")!;
    g.fillStyle = "#6d54d8"; g.fillRect(0, 0, 256, 256); g.fillStyle = "#f2c66d"; g.beginPath(); g.arc(128, 128, 70, 0, 7); g.fill();
    const blob: Blob = await new Promise((r) => cv.toBlob((b) => r(b!), "image/webp", 0.8));
    const db = await new Promise<IDBDatabase>((res, rej) => { const q = indexedDB.open("dhb-portraits", 1); q.onupgradeneeded = () => q.result.createObjectStore("portraits"); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
    await new Promise<void>((res, rej) => { const t = db.transaction("portraits", "readwrite"); t.objectStore("portraits").put(blob, cid); t.oncomplete = () => res(); t.onerror = () => rej(t.error); });
    db.close();
  }, id);
}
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
    await page.waitForTimeout(700); await shot(page, "09b-viewer-subclass");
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

  test("Sheet so far: name and portrait on top, the picked card thumbnails from step 9", async ({ page }) => {
    await seed(page, mk("u2h", { name: "Wren Ashgrove", classId: "sorcerer", subclassId: sub("sorcerer"), portrait: "u2h", domainCardIds: ["rune-ward", "unleash-chaos"] }));
    await putPortrait(page, "u2h");
    await open(page, "u2h", "numbers");
    const bar = page.getByLabel("Sheet so far");
    if (phone()) await bar.getByRole("button", { name: /Show the sheet so far/ }).click();
    await expect(bar.getByTestId("sum-name")).toHaveText("Wren Ashgrove");
    await expect(bar.getByTestId("sum-portrait")).toBeVisible();
    await expect(bar.getByTestId("sum-cards")).toHaveCount(0); // not before step 9
    await open(page, "u2h", "cards");
    if (phone()) await bar.getByRole("button", { name: /Show the sheet so far/ }).click();
    await expect(bar.getByTestId("sum-cards").locator("img")).toHaveCount(2);
    await expect.poll(() => loaded(page, "[data-testid=sum-cards] img")).toBe(true);
    await shot(page, "09a-sheet-so-far");
    // the phone mini-bar stays numbers only
    if (phone()) { await bar.getByRole("button", { name: /Hide the sheet so far/ }).click(); await expect(bar.getByTestId("sum-who")).toBeHidden(); }
  });

  test("Sheet: portrait in the medal (class art when there is none), card images open the viewer; print hides both", async ({ page }) => {
    await seed(page, mk("u2i", { name: "Wren Ashgrove", classId: "sorcerer", subclassId: sub("sorcerer"), portrait: "u2i", domainCardIds: ["rune-ward", "unleash-chaos"], ancestry: { kind: "single", id: "human" }, communityId: "highborne" }));
    await putPortrait(page, "u2i");
    await page.goto("/builder/sheet?c=u2i"); await page.getByTestId("sheet").waitFor();
    await expect(page.getByTestId("sheet-portrait").locator("img")).toHaveAttribute("alt", /Portrait of Wren/);
    await expect.poll(() => loaded(page, "[data-testid=sheet-portrait] img")).toBe(true);
    const strip = page.getByTestId("sheet-cards");
    await expect(strip.locator("img")).toHaveCount(2);
    await strip.scrollIntoViewIfNeeded(); // lazy
    await expect.poll(() => loaded(page, "[data-testid=sheet-cards] img")).toBe(true);
    await shot(page, "12-sheet-title");
    await strip.getByRole("button", { name: /full size/ }).first().click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.getByRole("dialog").getByRole("button", { name: /Choose|Remove/ })).toHaveCount(0); // the sheet's viewer has nothing to choose
    await page.keyboard.press("Escape");
    await page.emulateMedia({ media: "print" });
    await expect(page.getByTestId("sheet-portrait")).toBeHidden();
    await expect(strip).toBeHidden();
    await page.emulateMedia({ media: "screen" });
    // no portrait: the class art crop takes its place
    await seed(page, mk("u2j", { classId: "sorcerer", subclassId: sub("sorcerer"), name: "Nobody" }));
    await page.goto("/builder/sheet?c=u2j"); await page.getByTestId("sheet").waitFor();
    await expect(page.getByTestId("sheet-portrait").locator("img")).toHaveAttribute("src", /class-sorcerer-tile/);
  });

  test("keyboard only: tiles, subclass cards, the viewer (trap, Esc, focus back) and domain cards", async ({ page }) => {
    test.skip(phone(), "keyboard run at desktop width");
    await seed(page, mk("u2k", { classId: null })); await open(page, "u2k", "class");
    const tab = async (n = 1) => { for (let i = 0; i < n; i++) await page.keyboard.press("Tab"); };
    // the first tile is the one tab stop of the class group; arrows move, Space chooses
    await page.getByRole("radio", { name: /^Bard/ }).focus();
    await page.keyboard.press("ArrowRight"); await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("radio", { name: /^Guardian/ })).toBeFocused();
    await page.keyboard.press("Space");
    await expect(page.getByRole("radio", { name: /^Guardian/ })).toHaveAttribute("aria-checked", "true");
    await expect(page.getByTestId("class-panel")).toBeVisible();
    // the corner zoom button is the one control that opens a card full size: Shift+Tab from the card's radio reaches it
    const full = page.locator("ul.v-subcards li.v-subcard").first().getByRole("button", { name: /full size/ });
    await page.locator("ul.v-subcards li.v-subcard [role=radio]").first().focus();
    await page.keyboard.press("Space");
    await page.keyboard.press("Shift+Tab");
    await expect(full).toBeFocused();
    await expect(full).toHaveClass(/v-zoom/);
    const box = await full.boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(44); expect(box!.height).toBeGreaterThanOrEqual(44);
    await page.keyboard.press("Enter");
    const dlg = page.getByRole("dialog");
    await expect(dlg).toBeVisible();
    await expect(dlg.getByRole("button", { name: "Close" })).toBeFocused();
    // the dialog traps Tab
    for (let i = 0; i < 12; i++) { await tab(); expect(await page.evaluate(() => !!document.activeElement?.closest("[role=dialog]"))).toBe(true); }
    await page.keyboard.press("Escape");
    await expect(dlg).toHaveCount(0);
    await expect(full).toBeFocused();
    // domain cards by keyboard
    await open(page, "u2k", "cards");
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole("checkbox").first().focus();
    await page.keyboard.press("Space");
    await expect(page.getByTestId("card-counter")).toHaveText(/Picked 1 of 2/);
    await page.keyboard.press("Shift+Tab");
    const zoom = page.locator("li.v-card[data-opt] .v-zoom").first();
    await expect(zoom).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(zoom).toBeFocused(); // focus comes back to the corner button
  });

  test("one control per card opens it full size: the labelled corner icon, no text button, 44 px", async ({ page }) => {
    await seed(page, mk("u2z", { classId: "sorcerer" })); await open(page, "u2z", "class");
    const one = async (list: ReturnType<Page["locator"]>) => {
      const n = await list.count();
      expect(n).toBeGreaterThan(1);
      for (let i = 0; i < n; i++) {
        const card = list.nth(i);
        await expect(card.getByRole("button", { name: /full size/ })).toHaveCount(1);
        await expect(card.getByText("Full size", { exact: true })).toHaveCount(0);
        await expect(card.locator(".v-zoom")).toHaveAttribute("aria-label", /^See .+ full size$/);
        await expect(card.locator(".v-zoom")).not.toHaveAttribute("tabindex", "-1");
        const b = await card.locator(".v-zoom").boundingBox();
        expect(b!.width).toBeGreaterThanOrEqual(44); expect(b!.height).toBeGreaterThanOrEqual(44);
      }
    };
    await one(page.locator("ul.v-subcards li.v-subcard"));
    await open(page, "u2z", "cards");
    await one(page.locator("li.v-card[data-opt]"));
  });

  test("before a class is chosen Evasion and HP show a dash, not 0; the real numbers show after", async ({ page }) => {
    await seed(page, mk("u2n", { classId: null })); await open(page, "u2n", "you");
    const bar = page.getByLabel("Sheet so far");
    const mini = bar.locator(".hsg-sum__mini li");
    for (const [i, name] of [[0, "Evasion"], [1, "HP"]] as const) {
      await expect(mini.nth(i)).toContainText(name);
      await expect(mini.nth(i)).toContainText("–");
      await expect(mini.nth(i)).toContainText("not set yet");
      await expect(mini.nth(i).locator("b")).not.toHaveText(/(^|\D)0(\D|$)/);
    }
    await expect(mini.nth(2)).toContainText("6"); // Stress does not depend on the class
    if (phone()) await bar.getByRole("button", { name: /Show the sheet so far/ }).click();
    const tiles = bar.locator(".hsg-tile");
    for (const label of ["Evasion", "Hit Points"]) {
      const t = tiles.filter({ hasText: label });
      await expect(t).toContainText("–"); await expect(t).toContainText("not set yet");
      await expect(t.getByRole("button")).toHaveCount(0); // nothing to explain yet
      await expect(t).not.toHaveText(/(^|\D)0(\D|$)/);
    }
    // the sheet and Review show the same dash
    await page.goto("/builder/sheet?c=u2n"); await page.getByTestId("sheet").waitFor();
    await expect(page.locator("[data-sheet=evasion]")).toContainText("–");
    await expect(page.locator("[data-sheet=evasion] .v-printonly")).toBeHidden(); // the 0 is for print only
    expect(await page.locator("[data-sheet=evasion]").innerText()).not.toMatch(/0/);
    await open(page, "u2n", "review");
    await expect(page.getByText("Evasion and HP not set yet")).toBeVisible();
    // choose a class: the real numbers
    await seed(page, mk("u2n2", { classId: "sorcerer" })); await open(page, "u2n2", "you");
    await expect(mini.nth(0).locator("b")).toHaveText(/^\d+/);
    await expect(mini.nth(0)).not.toContainText("–");
    await expect(mini.nth(1)).not.toContainText("not set yet");
  });

  test("image budget: files and bytes the builder loads per screen at this width", async ({ page }) => {
    test.skip(!process.env.BUDGET_OUT && !phone(), "measured at 390 for the handoff; BUDGET_OUT writes the table");
    const { bytes } = await routeArt(page);
    const rows: { screen: string; files: number; bytes: number; after: string; names: string[] }[] = [];
    const mark = (screen: string, after: string) => { let n = 0; for (const v of bytes.values()) n += v; rows.push({ screen, files: bytes.size, bytes: n, after, names: [...bytes.keys()].sort() }); bytes.clear(); };
    const scrollAll = async () => { await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 500) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); } window.scrollTo(0, 0); }); await page.waitForLoadState("networkidle"); };
    await seed(page, mk("b1", { classId: null }), mk("b2", { classId: "sorcerer", subclassId: sub("sorcerer") }), mk("b3", { classId: "sorcerer", subclassId: sub("sorcerer"), domainCardIds: ["rune-ward", "unleash-chaos"], ancestry: { kind: "single", id: "human" }, communityId: "highborne", name: "Bud" }));
    for (const [id, step, label] of [["b1", "class", "Class (nothing chosen)"], ["b2", "class", "Class (Sorcerer chosen)"], ["b2", "heritage", "Heritage"], ["b3", "cards", "Domain cards (2 picked)"]] as const) {
      await page.goto("about:blank"); await page.waitForTimeout(400); bytes.clear(); await open(page, id, step); await page.waitForLoadState("networkidle"); await page.waitForTimeout(300);
      mark(label, "first load"); await scrollAll(); mark(label, "after scrolling to the end");
    }
    await page.goto("about:blank"); await page.waitForTimeout(400); bytes.clear(); await page.goto("/builder/sheet?c=b3"); await page.getByTestId("sheet").waitFor(); await page.waitForLoadState("networkidle"); mark("Sheet", "first load"); await scrollAll(); mark("Sheet", "after scrolling to the end");
    if (process.env.BUDGET_OUT) { fs.mkdirSync(process.env.BUDGET_OUT, { recursive: true }); fs.writeFileSync(path.join(process.env.BUDGET_OUT, `budget-${phone() ? "390" : "1440"}.json`), JSON.stringify(rows, null, 2)); }
    const first = (n: string) => rows.find((r) => r.screen.startsWith(n) && r.after === "first load")!;
    const total = (n: string) => rows.filter((r) => r.screen.startsWith(n)).reduce((a, r) => a + r.bytes, 0);
    // plan limits (ART-PLAN): the class step under 600 KB, the domain card step under 250 KB, counting everything loaded including after scrolling
    expect(total("Class (nothing")).toBeLessThan(600_000);
    expect(total("Class (Sorcerer")).toBeLessThan(600_000);
    expect(total("Domain cards")).toBeLessThan(250_000);
    expect(first("Heritage").bytes).toBeLessThan(600_000);
  });
});

test("Look: the five lines sit in two columns on desktop and in one on the phone", async ({ page }) => {
  await routeArt(page);
  await seed(page, mk("u2look", { classId: "sorcerer", subclassId: sub("sorcerer") })); await open(page, "u2look", "background");
  const box = (k: string) => page.getByTestId(`look-${k}`).boundingBox();
  const [a, b, c, e] = await Promise.all(["clothes", "eyes", "body", "attitude"].map(box));
  if (phone()) { expect(Math.abs(a!.x - b!.x)).toBeLessThan(2); expect(b!.y).toBeGreaterThan(a!.y + a!.height - 1); }
  else {
    expect(b!.x).toBeGreaterThan(a!.x + a!.width - 1); expect(Math.abs(a!.y - b!.y)).toBeLessThan(2); // clothes and eyes side by side
    expect(c!.y).toBeGreaterThan(a!.y + 40); expect(Math.abs(c!.x - a!.x)).toBeLessThan(2); // body starts the next row
    expect(e!.x).toBeLessThan(a!.x + a!.width); // the odd fifth line starts the left column
  }
  expect(await noHScroll(page)).toBe(true);
});
