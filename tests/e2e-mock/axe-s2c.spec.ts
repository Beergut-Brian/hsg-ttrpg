import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import { routeArt } from "../e2e/art-route";

/** axe (wcag2a, wcag2aa, wcag21a, wcag21aa) on what the S2c run added or changed: Start signed in with both groups, Start with the offline note, the You step with a portrait and with the upload note, /builder/account with the data tools and the delete confirmation. */
const MOCK = "http://127.0.0.1:54399";
const ME = "11111111-1111-4111-8111-111111111111";
const AXE = "node_modules/axe-core/axe.min.js";
const uid = (n: number) => `c0c0c0c0-0000-4000-8000-${String(n).padStart(12, "0")}`;
const mk = (id: string, name: string, over: Record<string, unknown> = {}) => ({
  schema: 2, id, created: "2026-12-05T00:00:00.000Z", updated: "2026-12-05T00:00:00.000Z", name, pronouns: "", description: "", level: 1, portrait: null,
  look: { clothes: "", eyes: "", body: "", skin: "", attitude: "" }, classId: "guardian", subclassId: "stalwart", featureChoices: {},
  ancestry: { kind: "single", id: "human" }, communityId: "highborne", adjectives: [], traits: { agility: 1, strength: 2, finesse: 1, instinct: 0, presence: 0, knowledge: -1 },
  primaryId: "mace", secondaryId: null, armorId: "leather-armor", potion: "health", classItem: 0, spellFocus: "", gold: "", experiences: [{ name: "A" }, { name: "B" }], domainCardIds: [],
  background: [], connections: [], customEntries: [], dataVersion: "1.4.0", ...over,
});
const row = (c: ReturnType<typeof mk>) => ({ id: c.id, user_id: ME, schema: 2, data_version: c.dataVersion, name: c.name, class_id: c.classId, data: c, portrait_path: null, client_updated: c.updated, deleted_at: null, created_at: c.created, updated_at: c.updated });
async function axe(page: Page, name: string) {
  await page.waitForTimeout(500);
  await page.addScriptTag({ content: fs.readFileSync(AXE, "utf8") });
  const v = await page.evaluate(async () => {
    // @ts-expect-error injected above
    const r = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] } });
    return r.violations.map((x: { id: string; nodes: { target: unknown[] }[] }) => `${x.id}: ${x.nodes.slice(0, 3).map((n) => String(n.target)).join(" ; ")}`);
  });
  expect(v, `axe on ${name}`).toEqual([]);
}
const signIn = async (page: Page) => { await page.goto(`/auth/confirm?token_hash=goodhash&type=email&next=/builder`); await expect(page).toHaveURL(/\/builder$/); };

test.beforeEach(async ({ page }) => { await page.request.post(`${MOCK}/__reset`); await routeArt(page); });

test("axe: Start signed in, You step with a portrait and a failed upload, the account page and its delete confirmation", async ({ page }) => {
  test.setTimeout(120_000);
  await page.request.post(`${MOCK}/__seed_characters`, { data: { rows: [row(mk(uid(61), "Marlowe"))] } });
  await page.goto("/builder");
  await page.evaluate((c) => localStorage.setItem("dhb:characters:v1", JSON.stringify({ [c.id]: c })), mk(uid(62), "Brakka", { classId: null, subclassId: null }));
  await signIn(page);
  await expect(page.getByTestId("saved-browser").getByTestId("saved-row")).toHaveCount(1);
  await axe(page, "Start signed in");
  await page.goto(`/builder/edit?c=${uid(61)}&step=you`);
  const png = Buffer.from(await page.evaluate(() => { const cv = document.createElement("canvas"); cv.width = 300; cv.height = 300; cv.getContext("2d")!.fillRect(0, 0, 300, 300); return cv.toDataURL("image/png").split(",")[1]; }), "base64");
  await page.request.post(`${MOCK}/__fail_storage`, { data: { n: 1 } });
  await page.getByTestId("portrait-file").setInputFiles({ name: "p.png", mimeType: "image/png", buffer: png });
  await page.getByTestId("crop-use").click();
  await expect(page.getByTestId("portrait-sync-error")).toBeVisible({ timeout: 9000 });
  await axe(page, "You step, upload failed");
  await page.goto("/builder/account");
  await expect(page.getByTestId("account-tools")).toBeVisible();
  await axe(page, "Account page");
  await page.getByRole("button", { name: "Delete my account" }).click();
  await axe(page, "Account page, delete confirmation");
});
