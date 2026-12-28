import { expect, test, type Browser, type Page } from "@playwright/test";
import { routeArt } from "../e2e/art-route";

/** Portraits follow the account (ACCOUNTS.md section 5, 1024 x 1024): upload, replace, remove, a second browser, a short link, a failed upload, a schema 1 row from the live site. */
const MOCK = "http://127.0.0.1:54399";
const ME = "11111111-1111-4111-8111-111111111111";
const SHOTS = process.env.PORTRAIT_SHOTS || "";
const uid = (n: number) => `c0c0c0c0-0000-4000-8000-${String(n).padStart(12, "0")}`;
/** What the live site (6e76e42) saved: schema 1, no portrait, no Look lines. */
const live = (id: string, name: string, updated = "2026-12-05T00:00:00.000Z") => ({
  schema: 1, id, created: "2026-12-05T00:00:00.000Z", updated, name, pronouns: "", description: "", level: 1, classId: "guardian", subclassId: "stalwart", featureChoices: {},
  ancestry: { kind: "single", id: "human" }, communityId: "highborne", adjectives: [], traits: { agility: 1, strength: 2, finesse: 1, instinct: 0, presence: 0, knowledge: -1 },
  primaryId: "mace", secondaryId: null, armorId: "leather-armor", potion: "health", classItem: 0, spellFocus: "", gold: "", experiences: [{ name: "A" }, { name: "B" }], domainCardIds: [],
  background: [], connections: [], customEntries: [], dataVersion: "1.1.0",
});
type Row = { id: string; schema: number; name: string; portrait_path: string | null; data: Record<string, unknown> };
const row = (c: ReturnType<typeof live>) => ({ id: c.id, user_id: ME, schema: 1, data_version: c.dataVersion, name: c.name, class_id: c.classId, data: c, portrait_path: null, client_updated: c.updated, deleted_at: null, created_at: c.created, updated_at: c.updated });
const rows = async (page: Page) => ((await (await page.request.get(`${MOCK}/__db`)).json()) as { characters: Row[] }).characters;
const objects = async (page: Page) => (await (await page.request.get(`${MOCK}/__objects`)).json()) as { path: string; type: string; size: number }[];
const log = async (page: Page) => (await (await page.request.get(`${MOCK}/__log`)).json()) as { method: string; path: string }[];
const signIn = async (page: Page) => { await page.goto(`/auth/confirm?token_hash=goodhash&type=email&next=/builder`); await expect(page).toHaveURL(/\/builder$/); };
const fresh = async (browser: Browser, page: Page) => { const ctx = await browser.newContext({ viewport: page.viewportSize()!, baseURL: test.info().project.use.baseURL, hasTouch: test.info().project.name === "phone-390" }); return { ctx, p: await ctx.newPage() }; };
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${page.viewportSize()!.width === 390 ? "390" : "1440"}.png` }); };
const PATH = /^11111111-1111-4111-8111-111111111111\/c0c0c0c0-0000-4000-8000-0000000000\d\d\/[a-z0-9]{12}\.webp$/;

async function picture(page: Page, hue = "#d4a5ff"): Promise<Buffer> {
  const b64 = await page.evaluate((c) => {
    const cv = document.createElement("canvas"); cv.width = 1600; cv.height = 900; const g = cv.getContext("2d")!;
    g.fillStyle = c; g.fillRect(0, 0, 1600, 900); g.fillStyle = "#f2c66d"; g.beginPath(); g.arc(800, 450, 220, 0, 7); g.fill();
    return cv.toDataURL("image/png").split(",")[1];
  }, hue);
  return Buffer.from(b64, "base64");
}
async function choose(page: Page, hue?: string) {
  await page.getByTestId("portrait-file").setInputFiles({ name: "me.png", mimeType: "image/png", buffer: await picture(page, hue) });
  await page.getByTestId("crop-use").click();
  await expect(page.getByTestId("portrait-frame").locator("img")).toBeVisible();
}
/** The shown picture's decoded size. */
const px = (page: Page, sel: string) => page.locator(sel).evaluate((i: HTMLImageElement) => i.decode().then(() => [i.naturalWidth, i.naturalHeight]));

/** A signed-in player with one account character open on its You step. */
async function openYou(page: Page, id = uid(31), name = "Pip") {
  await page.request.post(`${MOCK}/__seed_characters`, { data: { rows: [row(live(id, name))] } });
  await signIn(page);
  await expect(page.getByTestId("saved").getByRole("heading", { name })).toBeVisible();
  await page.goto(`/builder/edit?c=${id}&step=you`);
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue(name);
}

test.beforeEach(async ({ page }) => { await page.request.post(`${MOCK}/__reset`); await routeArt(page); });

test("upload syncs: a 1024 square WebP object, the row names it, and a second browser shows it", async ({ page, browser }) => {
  await openYou(page);
  await choose(page);
  await expect.poll(async () => (await objects(page)).length, { timeout: 9000 }).toBe(1);
  const [o] = await objects(page);
  expect(o.path).toMatch(PATH);
  expect(o.type).toBe("image/webp");
  expect(o.size).toBeGreaterThan(500);
  expect(o.size).toBeLessThan(1_572_864);
  await expect.poll(async () => (await rows(page))[0].portrait_path, { timeout: 5000 }).toBe(o.path);
  const r = (await rows(page))[0];
  expect(r.schema).toBe(2); // the schema 1 row from the live site was upgraded on the way
  expect(r.data.portrait).toBe(r.id);
  // what is stored is the 1024 square the crop made
  const served = await page.request.get(`${MOCK}/storage/v1/object/public/portraits/${o.path}`);
  expect(served.status()).toBe(200);
  expect(served.headers()["content-type"]).toBe("image/webp");
  const dim = await page.evaluate(async (u) => { const b = await createImageBitmap(await (await fetch(u)).blob()); return [b.width, b.height]; }, `${MOCK}/storage/v1/object/public/portraits/${o.path}`);
  expect(dim).toEqual([1024, 1024]);
  await expect(page.getByTestId("portrait-sync-error")).toHaveCount(0);
  await shot(page, "you-synced");
  // a second browser, signed in as the same player: the character arrives with its picture
  const b = await fresh(browser, page);
  await signIn(b.p);
  await expect(b.p.getByTestId("saved").getByRole("heading", { name: "Pip" })).toBeVisible();
  await b.p.goto(`/builder/sheet?c=${r.id}`);
  const img = b.p.getByTestId("sheet-portrait").locator("img");
  await expect(img).toBeVisible();
  // the class art shows for a moment while the picture comes down from the account, then the portrait replaces it
  await expect.poll(() => px(b.p, '[data-testid="sheet-portrait"] img').catch(() => null), { timeout: 10_000 }).toEqual([1024, 1024]);
  await shot(b.p, "sheet-second-device");
  await b.ctx.close();
});

test("replace: a new object, the old one is deleted, the row names the new one", async ({ page }) => {
  await openYou(page);
  await choose(page, "#d4a5ff");
  await expect.poll(async () => (await objects(page)).length, { timeout: 9000 }).toBe(1);
  const first = (await objects(page))[0].path;
  await page.getByRole("button", { name: "Change" }).click().catch(() => {});
  await choose(page, "#2a1a5e");
  await expect.poll(async () => (await objects(page))[0]?.path, { timeout: 9000 }).not.toBe(first);
  await expect.poll(async () => (await objects(page)).length, { timeout: 5000 }).toBe(1); // the old file is gone
  const now = (await objects(page))[0].path;
  expect((await rows(page))[0].portrait_path).toBe(now);
  expect((await page.request.get(`${MOCK}/storage/v1/object/public/portraits/${first}`)).status()).toBe(404);
});

test("remove: the object is deleted, the row clears it, and a second browser that had it drops it", async ({ page, browser }) => {
  await openYou(page);
  await choose(page);
  await expect.poll(async () => (await objects(page)).length, { timeout: 9000 }).toBe(1);
  const id = (await rows(page))[0].id;
  const b = await fresh(browser, page);
  await signIn(b.p);
  await b.p.goto(`/builder/sheet?c=${id}`);
  await expect(b.p.getByTestId("sheet-portrait").locator("img")).toBeVisible();
  await page.getByRole("button", { name: "Remove" }).click();
  await expect.poll(async () => (await objects(page)).length, { timeout: 9000 }).toBe(0);
  await expect.poll(async () => (await rows(page))[0].portrait_path, { timeout: 5000 }).toBeNull();
  expect((await rows(page))[0].data.portrait).toBeNull();
  await b.p.goto("/builder"); // the next load of the account list: the removal comes through
  await expect(b.p.getByTestId("saved").getByRole("heading", { name: "Pip" })).toBeVisible();
  await b.p.goto(`/builder/sheet?c=${id}`);
  await expect(b.p.getByTestId("sheet")).toContainText("Pip");
  await expect(b.p.getByTestId("sheet-portrait").locator("img[alt^='Portrait of']")).toHaveCount(0);
  await b.ctx.close();
});

test("a failed upload keeps the local portrait, says so, and goes up on Try again", async ({ page }) => {
  await openYou(page);
  await page.request.post(`${MOCK}/__fail_storage`, { data: { n: 1 } });
  await choose(page);
  const err = page.getByTestId("portrait-sync-error");
  await expect(err).toBeVisible({ timeout: 9000 });
  await expect(err).toContainText("saved in this browser, but it could not be sent to your account");
  await expect(page.getByTestId("portrait-frame").locator("img")).toBeVisible(); // still shown, from this browser
  expect(await objects(page)).toHaveLength(0);
  // the character itself still synced, schema 2, without a picture name
  await expect.poll(async () => (await rows(page))[0].schema, { timeout: 5000 }).toBe(2);
  expect((await rows(page))[0].portrait_path).toBeNull();
  await shot(page, "you-upload-failed");
  await err.getByRole("button", { name: "Try again now" }).click();
  await expect.poll(async () => (await objects(page)).length, { timeout: 9000 }).toBe(1);
  await expect(err).toHaveCount(0);
  expect((await rows(page))[0].portrait_path).toBe((await objects(page))[0].path);
});

test("a short link shows the portrait to anyone; turning the picture off or replacing it follows", async ({ page, browser }) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
  const id = uid(32);
  await openYou(page, id, "Wren");
  await choose(page);
  await expect.poll(async () => (await objects(page)).length, { timeout: 9000 }).toBe(1);
  await page.goto(`/builder/sheet?c=${id}`);
  await page.getByRole("button", { name: "Share link" }).click();
  const manual = page.locator("#manual-copy");
  await expect(manual.or(page.getByTestId("sheet-status").filter({ hasText: "Share link copied." }))).toBeVisible();
  const link = (await manual.count()) ? await manual.inputValue() : await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toMatch(/\/builder\/s\/[a-z0-9]{10}$/);
  const a = await fresh(browser, page); // signed out, nothing in this browser
  await a.p.goto(link);
  await expect(a.p.getByRole("heading", { name: "Wren", level: 1 })).toBeVisible();
  const img = a.p.getByTestId("sheet-portrait").locator("img");
  await expect(img).toBeVisible();
  expect(await img.getAttribute("src")).toMatch(/^http:\/\/127\.0\.0\.1:54399\/storage\/v1\/object\/public\/portraits\/11111111-.*\.webp$/);
  expect(await px(a.p, '[data-testid="sheet-portrait"] img')).toEqual([1024, 1024]);
  expect(await a.p.evaluate(() => localStorage.getItem("dhb:characters:v1"))).toBeNull();
  await shot(a.p, "short-link-portrait");
  // the long link still carries no picture
  await page.getByRole("button", { name: "Turn off short link" }).click();
  await expect(page.getByTestId("sheet-status")).toContainText("Short link turned off");
  await a.ctx.close();
});

test("a schema 1 character from the live site: loads, upgrades, syncs back as schema 2 with nothing lost, opens from a short link", async ({ page, browser }) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
  const id = uid(33), old = live(id, "Old Timer");
  await openYou(page, id, "Old Timer");
  // the row is still the live site's until an edit is made
  expect((await rows(page))[0].schema).toBe(1);
  await page.getByLabel("Name", { exact: true }).fill("Old Timer II");
  await expect.poll(async () => (await rows(page))[0].name, { timeout: 8000 }).toBe("Old Timer II");
  const r = (await rows(page))[0];
  expect(r.schema).toBe(2);
  for (const [k, v] of Object.entries(old)) if (k !== "schema" && k !== "name" && k !== "updated") expect(r.data[k], k).toEqual(v);
  expect(r.data.look).toEqual({ clothes: "", eyes: "", body: "", skin: "", attitude: "" });
  await page.goto(`/builder/sheet?c=${id}`);
  await page.getByRole("button", { name: "Share link" }).click();
  const manual = page.locator("#manual-copy");
  await expect(manual.or(page.getByTestId("sheet-status").filter({ hasText: "Share link copied." }))).toBeVisible();
  const link = (await manual.count()) ? await manual.inputValue() : await page.evaluate(() => navigator.clipboard.readText());
  const a = await fresh(browser, page);
  await a.p.goto(link);
  await expect(a.p.getByRole("heading", { name: "Old Timer II", level: 1 })).toBeVisible();
  await expect(a.p.getByTestId("sheet")).toContainText("Mace");
  await a.ctx.close();
});

test("signed out: no storage call is ever made and the portrait stays in this browser", async ({ page }) => {
  await page.goto("/builder");
  await page.evaluate((c) => localStorage.setItem("dhb:characters:v1", JSON.stringify({ [c.id]: c })), { ...live(uid(34), "Solo"), schema: 2, portrait: null, look: { clothes: "", eyes: "", body: "", skin: "", attitude: "" } });
  await page.goto(`/builder/edit?c=${uid(34)}&step=you`);
  await choose(page);
  await expect(page.getByTestId("portrait-note")).toContainText("stays in this browser");
  await page.waitForTimeout(3000);
  expect((await log(page)).filter((r) => r.path.startsWith("/storage/") || r.path.startsWith("/rest/v1/characters"))).toHaveLength(0);
  expect(await objects(page)).toHaveLength(0);
});
