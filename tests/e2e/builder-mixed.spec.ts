import { expect, test, type Page } from "@playwright/test";
import { routeArt } from "./art-route";

/** Heritage, mixed ancestry: the two ancestries are ticked on the card grid (as Domain cards ticks), then a feature is picked from each with the two selects. Runs at 390 and 1440. */
const mk = (id: string, over: Record<string, unknown> = {}) => ({
  schema: 2, id, created: "2026-12-16T00:00:00.000Z", updated: "2026-12-16T00:00:00.000Z", name: id, pronouns: "", description: "", level: 1, portrait: null,
  look: { clothes: "", eyes: "", body: "", skin: "", attitude: "" }, classId: null, subclassId: null, featureChoices: {},
  ancestry: null, communityId: null, adjectives: [], traits: { agility: null, strength: null, finesse: null, instinct: null, presence: null, knowledge: null },
  primaryId: null, secondaryId: null, armorId: null, potion: "health", classItem: 0, spellFocus: "", gold: "", experiences: [{ name: "Busker" }, { name: "Cook" }], domainCardIds: [],
  background: [], connections: [], customEntries: [], dataVersion: "1.4.0", ...over,
});
const mixedSaved = (id: string, over: Record<string, unknown> = {}) => mk(id, { ancestry: { kind: "mixed", label: "Orc-Elf", first: "elf", second: "orc" }, ...over });
async function seed(page: Page, ...cs: ReturnType<typeof mk>[]) {
  await page.goto("/builder");
  await page.evaluate((list) => localStorage.setItem("dhb:characters:v1", JSON.stringify(Object.fromEntries(list.map((c) => [c.id, c])))), cs);
}
const open = async (page: Page, id: string, step = "heritage") => { await page.goto(`/builder/edit?c=${id}&step=${step}`); await page.locator("#step-h").waitFor(); };
const saved = (page: Page, id: string) => page.evaluate((cid) => JSON.parse(localStorage.getItem("dhb:characters:v1") ?? "{}")[cid]?.ancestry, id);
const card = (page: Page, id: string) => page.locator(`li[data-opt="a-${id}"]`);
const tick = (page: Page, name: RegExp) => page.getByRole("checkbox", { name });
const thumbs = (page: Page) => page.getByTestId("mixed-thumbs");

test.describe("mixed ancestry on the card grid", () => {
  test.beforeEach(async ({ page }) => { await routeArt(page); });

  test("tick two cards, pick a feature from each; a card stays half-dim until its feature is picked", async ({ page }) => {
    await seed(page, mk("mx1")); await open(page, "mx1");
    await page.getByRole("radio", { name: /^Mixed ancestry/ }).click();
    await expect(page.locator('ul[aria-label="Core Rulebook ancestries"] li.v-card')).toHaveCount(18);
    await expect(thumbs(page).locator("figure.v-half")).toHaveCount(2);
    await tick(page, /^Elf/).click(); await tick(page, /^Orc/).click();
    await expect(card(page, "elf")).toHaveAttribute("data-checked", "true");
    await expect(card(page, "orc")).toHaveAttribute("data-checked", "true");
    await expect(card(page, "elf")).toHaveClass(/v-card--half/); await expect(card(page, "orc")).toHaveClass(/v-card--half/);
    // nothing is saved for a bare tick: the saved shape holds features only
    expect(await saved(page, "mx1")).toMatchObject({ kind: "mixed", first: "", second: "" });
    // the selects now offer only the two ticked ancestries
    await expect(page.locator("#mix-first option")).toHaveText(["Choose…", "Elf: Quick Reactions", "Orc: Sturdy"]);
    await page.locator("#mix-first").selectOption("elf");
    await expect(card(page, "elf")).not.toHaveClass(/v-card--half/); await expect(card(page, "orc")).toHaveClass(/v-card--half/);
    await expect(thumbs(page).locator("figure.v-half")).toHaveCount(1);
    await expect(thumbs(page).locator("figure.v-half figcaption")).toHaveText("Second feature from Orc (not picked yet)");
    // never the same ancestry twice
    await expect(page.locator("#mix-second option")).toHaveText(["Choose…", "Orc: Tusks"]);
    await page.locator("#mix-second").selectOption("orc");
    await expect(card(page, "orc")).not.toHaveClass(/v-card--half/);
    await expect(thumbs(page).locator("figure.v-half")).toHaveCount(0);
    await expect(page.locator("#mix-first option")).toHaveText(["Choose…", "Elf: Quick Reactions"]);
    await expect.poll(() => saved(page, "mx1")).toMatchObject({ kind: "mixed", first: "elf", second: "orc" });
  });

  test("a third tick: the other cards dim and say Remove one first; untick one and they open again", async ({ page }) => {
    await seed(page, mk("mx2")); await open(page, "mx2");
    await page.getByRole("radio", { name: /^Mixed ancestry/ }).click();
    await tick(page, /^Elf/).click(); await tick(page, /^Orc/).click();
    const dwarf = card(page, "dwarf");
    await expect(dwarf).toHaveClass(/v-card--blocked/);
    await expect(dwarf.locator(".v-nope")).toHaveText("Remove one first");
    await expect(tick(page, /^Dwarf/)).toHaveAttribute("aria-disabled", "true");
    await tick(page, /^Dwarf/).focus(); await page.keyboard.press("Space"); // a blocked card does not tick
    await expect(dwarf).toHaveAttribute("data-checked", "false");
    await expect(page.locator('ul[aria-label="Hope & Fear ancestries"] li.v-card--blocked').first()).toBeVisible();
    await tick(page, /^Orc/).click();
    await expect(dwarf).not.toHaveClass(/v-card--blocked/);
    await tick(page, /^Dwarf/).click();
    await expect(page.locator("#mix-first option")).toHaveText(["Choose…", "Elf: Quick Reactions", "Dwarf: Thick Skin"]);
  });

  test("unticking a card with a feature picked clears that feature", async ({ page }) => {
    await seed(page, mk("mx3")); await open(page, "mx3");
    await page.getByRole("radio", { name: /^Mixed ancestry/ }).click();
    await page.getByLabel("Your heritage's name").fill("Orc-Elf");
    await page.locator("#mix-first").selectOption("elf"); await page.locator("#mix-second").selectOption("orc");
    await expect(card(page, "elf")).toHaveAttribute("data-checked", "true"); await expect(card(page, "orc")).toHaveAttribute("data-checked", "true");
    await tick(page, /^Orc/).click();
    await expect(card(page, "orc")).toHaveAttribute("data-checked", "false");
    await expect(page.locator("#mix-second")).toHaveValue("");
    await expect(page.locator("#mix-first")).toHaveValue("elf");
    await expect.poll(() => saved(page, "mx3")).toMatchObject({ kind: "mixed", label: "Orc-Elf", first: "elf", second: "" });
    await expect(thumbs(page).locator("figure.v-half")).toHaveCount(1);
  });

  test("a saved mixed character opens with its two cards ticked, and so does a schema 1 one", async ({ page }) => {
    const v1 = (() => { const { portrait: _p, look: _l, ...rest } = mixedSaved("mx5") as unknown as Record<string, unknown>; void _p; void _l; return { ...rest, schema: 1 }; })();
    await seed(page, mixedSaved("mx4"), v1 as unknown as ReturnType<typeof mk>);
    for (const id of ["mx4", "mx5"]) {
      await open(page, id);
      await expect(page.getByRole("radio", { name: /^Mixed ancestry/ })).toHaveAttribute("aria-checked", "true");
      await expect(card(page, "elf")).toHaveAttribute("data-checked", "true"); await expect(card(page, "orc")).toHaveAttribute("data-checked", "true");
      await expect(card(page, "elf")).not.toHaveClass(/v-card--half/);
      await expect(card(page, "dwarf")).toHaveClass(/v-card--blocked/);
      await expect(page.locator("#mix-first")).toHaveValue("elf"); await expect(page.locator("#mix-second")).toHaveValue("orc");
      await expect(page.getByLabel("Your heritage's name")).toHaveValue("Orc-Elf");
      await expect(thumbs(page).locator("figure.v-half")).toHaveCount(0);
    }
  });

  test("keyboard only: Tab to a card's tick, Space ticks it, a select picks the feature", async ({ page }) => {
    await seed(page, mk("mx6")); await open(page, "mx6");
    await page.getByRole("radio", { name: /^Mixed ancestry/ }).focus(); await page.keyboard.press("Space");
    await expect(page.getByRole("radio", { name: /^Mixed ancestry/ })).toHaveAttribute("aria-checked", "true");
    const elf = tick(page, /^Elf/);
    await elf.focus(); await expect(elf).toBeFocused();
    await page.keyboard.press("Space");
    await expect(elf).toHaveAttribute("aria-checked", "true");
    await tick(page, /^Orc/).focus(); await page.keyboard.press("Enter");
    await expect(tick(page, /^Orc/)).toHaveAttribute("aria-checked", "true");
    await tick(page, /^Dwarf/).focus(); await page.keyboard.press("Space");
    await expect(tick(page, /^Dwarf/)).toHaveAttribute("aria-checked", "false");
    await page.locator("#mix-first").focus(); await page.keyboard.press("ArrowDown");
    await expect(page.locator("#mix-first")).toHaveValue("elf");
    await page.locator("#mix-second").focus(); await page.keyboard.press("ArrowDown");
    await expect(page.locator("#mix-second")).toHaveValue("orc");
    await expect.poll(() => saved(page, "mx6")).toMatchObject({ first: "elf", second: "orc" });
  });

  test("the sheet shows the same result as before: the saved shape, the two features, the heritage name", async ({ page }) => {
    await seed(page, mixedSaved("mx7", { classId: "sorcerer", communityId: "loreborne" }));
    await page.goto("/builder/sheet?c=mx7");
    await expect(page.getByText("Ancestry · Orc-Elf")).toBeVisible();
    await expect(page.getByText("Quick Reactions").first()).toBeVisible();
    await expect(page.getByText("Tusks").first()).toBeVisible();
    await expect(page.getByText("Celestial Trance")).toHaveCount(0);
    await expect(page.getByText("Sturdy")).toHaveCount(0);
  });
});
