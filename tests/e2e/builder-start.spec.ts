import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import subclasses from "../../app/data/daggerheart/subclasses.json";
import { routeArt } from "./art-route";

/** Start, signed out (design-v15 11b): saved characters as rows with a round picture (portrait, else class art), "Not finished: N choices left", no groups. BUILDER_SHOTS=<folder> writes screens. */
const SHOTS = process.env.BUILDER_SHOTS;
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true }); await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(SHOTS, `${name}-${test.info().project.name === "phone-390" ? "390" : "1440"}.png`) });
};
const sub = (classId: string) => (subclasses as { id: string; classId: string }[]).find((s) => s.classId === classId)!.id;
const mk = (id: string, name: string, over: Record<string, unknown> = {}) => ({
  schema: 2, id, created: "2026-12-13T00:00:00.000Z", updated: "2026-12-13T00:00:00.000Z", name, pronouns: "", description: "", level: 1, portrait: null,
  look: { clothes: "", eyes: "", body: "", skin: "", attitude: "" }, classId: "sorcerer", subclassId: sub("sorcerer"), featureChoices: {},
  ancestry: { kind: "single", id: "elf" }, communityId: "loreborne", adjectives: [], traits: { agility: null, strength: null, finesse: null, instinct: null, presence: null, knowledge: null },
  primaryId: null, secondaryId: null, armorId: null, potion: "health", classItem: 0, spellFocus: "", gold: "", experiences: [{ name: "Busker" }, { name: "Cook" }], domainCardIds: [],
  background: [], connections: [], customEntries: [], dataVersion: "1.4.0", ...over,
});

test.beforeEach(async ({ page }) => {
  await routeArt(page);
  await page.goto("/builder");
  await page.evaluate((cs) => localStorage.setItem("dhb:characters:v1", JSON.stringify(Object.fromEntries(cs.map((c) => [c.id, c])))), [
    mk("st1", "Marlowe Fairwind"), mk("st2", "Brakka", { classId: "warrior", subclassId: sub("warrior"), ancestry: { kind: "single", id: "orc" }, communityId: "ridgeborne" }), mk("st3", "", { classId: null, subclassId: null, ancestry: null, communityId: null }),
  ]);
  await page.reload();
});

test("signed out: one group, a round 48 px picture on each row (class art without a portrait), level, class, ancestry, community, and what is left to choose @quick", async ({ page }) => {
  await expect(page.getByText("Saved characters", { exact: true })).toBeVisible();
  await expect(page.getByText("My characters", { exact: true })).toHaveCount(0);
  await expect(page.getByText("This browser only", { exact: true })).toHaveCount(0);
  const rows = page.getByTestId("saved-row");
  await expect(rows).toHaveCount(3);
  const marlowe = rows.filter({ has: page.getByRole("heading", { name: "Marlowe Fairwind" }) });
  await expect(marlowe.locator(".v-row__meta")).toContainText("Level 1 Sorcerer · Elf · Loreborne");
  await expect(marlowe.locator(".v-row__meta .v-unf")).toContainText(/^Not finished: \d+ choices? left$/);
  const art = marlowe.getByTestId("row-art");
  await expect(art).toBeVisible();
  expect(await art.evaluate((i: HTMLImageElement) => [Math.round(i.getBoundingClientRect().width), Math.round(i.getBoundingClientRect().height), getComputedStyle(i).borderRadius])).toEqual([48, 48, "50%"]);
  await expect(rows.filter({ has: page.getByRole("heading", { name: "Unnamed character" }) }).locator(".v-row__meta")).toContainText("Level 1");
  await shot(page, "start-signed-out");
  await page.setViewportSize({ width: 390, height: 844 });
  for (const r of await rows.all()) { const b = await r.boundingBox(); expect(b!.x + b!.width).toBeLessThanOrEqual(390); } // nothing runs off a phone
  for (const b of await page.locator(".v-row__acts .hsg-btn").all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
});

test("a stored portrait replaces the class art in the row, 1024 square behind a 48 px circle", async ({ page }) => {
  await page.goto("/builder/edit?c=st1&step=you");
  const b64 = await page.evaluate(() => { const cv = document.createElement("canvas"); cv.width = 500; cv.height = 300; const g = cv.getContext("2d")!; g.fillStyle = "#d4a5ff"; g.fillRect(0, 0, 500, 300); return cv.toDataURL("image/png").split(",")[1]; });
  await page.getByTestId("portrait-file").setInputFiles({ name: "p.png", mimeType: "image/png", buffer: Buffer.from(b64, "base64") });
  await page.getByTestId("crop-use").click();
  await expect(page.getByTestId("portrait-frame").locator("img")).toBeVisible();
  await page.goto("/builder");
  const row = page.getByTestId("saved-row").filter({ has: page.getByRole("heading", { name: "Marlowe Fairwind" }) });
  const pic = row.getByTestId("row-portrait");
  await expect(pic).toBeVisible();
  expect(await pic.evaluate((i: HTMLImageElement) => i.decode().then(() => [i.naturalWidth, i.naturalHeight]))).toEqual([1024, 1024]);
  await expect(row.getByTestId("row-art")).toHaveCount(0);
  await shot(page, "start-with-portrait");
});

test("a class picture that will not load falls back to the mark, not a broken image", async ({ page }) => {
  await page.unroute("**/art/v1/**");
  await routeArt(page, { missing: () => true });
  await page.reload();
  await expect(page.getByTestId("saved-row")).toHaveCount(3);
  await expect(page.locator(".v-row__pic--none").first()).toBeVisible();
  await expect(page.getByTestId("row-art")).toHaveCount(0);
});

test("Open, Edit, Duplicate and Delete still work from a row; Delete asks first", async ({ page }) => {
  const row = page.getByTestId("saved-row").filter({ has: page.getByRole("heading", { name: "Brakka", exact: true }) });
  await row.getByRole("button", { name: "Duplicate Brakka" }).click();
  await expect(page.getByTestId("saved-row")).toHaveCount(4);
  await expect(page.getByRole("heading", { name: "Brakka (copy)" })).toBeVisible();
  await row.getByRole("button", { name: "Delete Brakka" }).click();
  await row.getByRole("button", { name: "Keep" }).click();
  await expect(page.getByTestId("saved-row")).toHaveCount(4);
  await row.getByRole("button", { name: "Delete Brakka" }).click();
  await row.getByRole("button", { name: "Delete for good" }).click();
  await expect(page.getByTestId("saved-row")).toHaveCount(3);
  await page.getByRole("link", { name: "Open Marlowe Fairwind" }).click();
  await expect(page).toHaveURL(/\/builder\/sheet\?c=st1/);
});
