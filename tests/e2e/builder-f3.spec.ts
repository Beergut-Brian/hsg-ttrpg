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

