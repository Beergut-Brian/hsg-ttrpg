import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { routeArt } from "../e2e/art-route";

/** Start, signed in (design-v15 11a): "My characters" and "This browser only", a round portrait (class art when there is none), Add to my account per row. START_SHOTS=<folder> writes screens. */
const MOCK = "http://127.0.0.1:54399";
const ME = "11111111-1111-4111-8111-111111111111";
const SHOTS = process.env.START_SHOTS || "";
const uid = (n: number) => `c0c0c0c0-0000-4000-8000-${String(n).padStart(12, "0")}`;
const mk = (id: string, name: string, over: Record<string, unknown> = {}) => ({
  schema: 2, id, created: "2026-12-05T00:00:00.000Z", updated: "2026-12-05T00:00:00.000Z", name, pronouns: "", description: "", level: 1, portrait: null,
  look: { clothes: "", eyes: "", body: "", skin: "", attitude: "" }, classId: "guardian", subclassId: "stalwart", featureChoices: {},
  ancestry: { kind: "single", id: "human" }, communityId: "highborne", adjectives: [], traits: { agility: 1, strength: 2, finesse: 1, instinct: 0, presence: 0, knowledge: -1 },
  primaryId: "mace", secondaryId: null, armorId: "leather-armor", potion: "health", classItem: 0, spellFocus: "", gold: "", experiences: [{ name: "A" }, { name: "B" }], domainCardIds: [],
  background: [], connections: [], customEntries: [], dataVersion: "1.4.0", ...over,
});
const row = (c: ReturnType<typeof mk>) => ({ id: c.id, user_id: ME, schema: c.schema, data_version: c.dataVersion, name: c.name, class_id: c.classId, data: c, portrait_path: null, client_updated: c.updated, deleted_at: null, created_at: c.created, updated_at: c.updated });
const signIn = async (page: Page) => { await page.goto(`/auth/confirm?token_hash=goodhash&type=email&next=/builder`); await expect(page).toHaveURL(/\/builder$/); };
const shot = async (page: Page, name: string) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await page.waitForTimeout(250); await page.screenshot({ path: path.join(SHOTS, `${name}-${page.viewportSize()!.width === 390 ? "390" : "1440"}.png`) }); };
const accountRows = async (page: Page) => ((await (await page.request.get(`${MOCK}/__db`)).json()) as { characters: { id: string }[] }).characters;

test.beforeEach(async ({ page }) => { await page.request.post(`${MOCK}/__reset`); await routeArt(page); });

test("signed in: two groups, class art or portrait on each row, the banner and a per-row Add to my account", async ({ page }) => {
  await page.request.post(`${MOCK}/__seed_characters`, { data: { rows: [row(mk(uid(51), "Marlowe Fairwind", { classId: "sorcerer", subclassId: "elemental-origin" }))] } });
  await page.goto("/builder");
  await page.evaluate((cs) => localStorage.setItem("dhb:characters:v1", JSON.stringify(Object.fromEntries(cs.map((c) => [c.id, c])))), [
    mk(uid(52), "Brakka", { classId: "warrior", subclassId: null, primaryId: null, armorId: null }), mk(uid(53), "Wren of the Hollow", { classId: null, subclassId: null, portrait: null }),
  ]);
  await signIn(page);
  await expect(page.getByText("My characters", { exact: true })).toBeVisible();
  await expect(page.getByText("This browser only", { exact: true })).toBeVisible();
  const mine = page.getByTestId("saved"), only = page.getByTestId("saved-browser");
  await expect(mine.getByTestId("saved-row")).toHaveCount(1);
  await expect(only.getByTestId("saved-row")).toHaveCount(2);
  await expect(mine.getByRole("heading", { name: "Marlowe Fairwind" })).toBeVisible();
  await expect(mine.locator(".v-row__meta")).toContainText("Level 1 Sorcerer · Human · Highborne");
  await expect(only.locator(".v-row__meta").first()).toContainText("Not finished:");
  await expect(page.getByTestId("browser-only")).toContainText("Made here before you signed in");
  await expect(page.getByTestId("save-banner")).toBeVisible(); // the live banner stays (Kaden's choice over the 11b dialog)
  // class art when there is no portrait; the round picture is 48 px
  const pic = mine.getByTestId("row-art").first();
  await expect(pic).toBeVisible();
  expect(await pic.evaluate((i: HTMLImageElement) => [Math.round(i.getBoundingClientRect().width), getComputedStyle(i).borderRadius])).toEqual([48, "50%"]);
  await shot(page, "start-signed-in");
  await page.getByTestId("save-banner").scrollIntoViewIfNeeded();
  await page.evaluate(() => { const b = document.querySelector<HTMLElement>('[data-testid="save-banner"]')!; window.scrollTo(0, window.scrollY + b.getBoundingClientRect().top - 90); });
  await shot(page, "start-import-banner");
  await page.evaluate(() => window.scrollTo(0, 0));
  // one row's Add to my account sends only that one
  await only.getByRole("button", { name: /Add to my account/ }).first().click();
  await expect.poll(async () => (await accountRows(page)).length, { timeout: 8000 }).toBe(2);
  await expect(only.getByTestId("saved-row")).toHaveCount(1);
  await expect(mine.getByTestId("saved-row")).toHaveCount(2);
  await expect(page.getByTestId("save-banner")).toContainText("1 character on this browser isn’t saved");
});

test("a row shows the player's own portrait once there is one", async ({ page }) => {
  const id = uid(54);
  await page.request.post(`${MOCK}/__seed_characters`, { data: { rows: [row(mk(id, "Pip"))] } });
  await signIn(page);
  await page.goto(`/builder/edit?c=${id}&step=you`);
  const png = Buffer.from(await page.evaluate(() => { const cv = document.createElement("canvas"); cv.width = 300; cv.height = 300; const g = cv.getContext("2d")!; g.fillStyle = "#c33"; g.fillRect(0, 0, 300, 300); return cv.toDataURL("image/png").split(",")[1]; }), "base64");
  await page.getByTestId("portrait-file").setInputFiles({ name: "p.png", mimeType: "image/png", buffer: png });
  await page.getByTestId("crop-use").click();
  await expect(page.getByTestId("portrait-frame").locator("img")).toBeVisible();
  await page.goto("/builder");
  const pic = page.getByTestId("saved").getByTestId("row-portrait");
  await expect(pic).toBeVisible();
  expect(await pic.evaluate((i: HTMLImageElement) => i.decode().then(() => i.naturalWidth))).toBe(1024);
  await shot(page, "start-with-portrait");
});

test("signed out: one group, Saved characters, the same rows", async ({ page }) => {
  await page.goto("/builder");
  await page.evaluate((c) => localStorage.setItem("dhb:characters:v1", JSON.stringify({ [c.id]: c })), mk(uid(55), "Solo"));
  await page.reload();
  await expect(page.getByText("Saved characters", { exact: true })).toBeVisible();
  await expect(page.getByText("My characters", { exact: true })).toHaveCount(0);
  await expect(page.getByTestId("saved-row")).toHaveCount(1);
  await expect(page.getByTestId("saved-browser")).toHaveCount(0);
  await shot(page, "start-signed-out");
});
