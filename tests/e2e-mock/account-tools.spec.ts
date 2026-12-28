import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

/** /builder/account: Download all my characters, Delete my account; the keepalive route; the "accounts resting" note on Start. */
const MOCK = "http://127.0.0.1:54399";
const ME = "11111111-1111-4111-8111-111111111111";
const uid = (n: number) => `c0c0c0c0-0000-4000-8000-${String(n).padStart(12, "0")}`;
const mk = (id: string, name: string) => ({
  schema: 1, id, created: "2026-12-05T00:00:00.000Z", updated: "2026-12-05T00:00:00.000Z", name, pronouns: "", description: "", level: 1, classId: "guardian", subclassId: "stalwart", featureChoices: {},
  ancestry: { kind: "single", id: "human" }, communityId: "highborne", adjectives: [], traits: { agility: 1, strength: 2, finesse: 1, instinct: 0, presence: 0, knowledge: -1 },
  primaryId: "mace", secondaryId: null, armorId: "leather-armor", potion: "health", classItem: 0, spellFocus: "", gold: "", experiences: [{ name: "A" }, { name: "B" }], domainCardIds: [],
  background: [], connections: [], customEntries: [], dataVersion: "1.1.0",
});
const row = (c: ReturnType<typeof mk>, portrait_path: string | null = null) => ({ id: c.id, user_id: ME, schema: 1, data_version: c.dataVersion, name: c.name, class_id: c.classId, data: c, portrait_path, client_updated: c.updated, deleted_at: null, created_at: c.created, updated_at: c.updated });
const dbOf = async (page: Page) => (await (await page.request.get(`${MOCK}/__db`)).json()) as { characters: { id: string }[]; shares: unknown[]; pings: number; deletedUsers: string[] };
const signIn = async (page: Page) => { await page.goto(`/auth/confirm?token_hash=goodhash&type=email&next=/builder`); await expect(page).toHaveURL(/\/builder$/); };

test.beforeEach(async ({ page }) => { await page.request.post(`${MOCK}/__reset`); });

test("download all: a ZIP with a file per character, readable by Import file", async ({ page }) => {
  await page.request.post(`${MOCK}/__seed_characters`, { data: { rows: [row(mk(uid(41), "Ash")), row(mk(uid(42), "Briar"))] } });
  await signIn(page);
  await page.goto("/builder/account");
  const dl = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download all my characters" }).click();
  const d = await dl;
  expect(d.suggestedFilename()).toMatch(/^daggerheart-characters-\d{4}-\d{2}-\d{2}\.zip$/);
  const zip = readFileSync(await d.path());
  expect(zip.readUInt32LE(0)).toBe(0x04034b50); // a ZIP
  expect(zip.toString("latin1")).toContain("ash-c0c0c0c0.dhchar.json");
  expect(zip.toString("latin1")).toContain("briar-c0c0c0c0.dhchar.json");
  await expect(page.getByTestId("tools-msg")).toContainText("Downloaded 2 characters.");
});

test("download all with no characters says so", async ({ page }) => {
  await signIn(page);
  await page.goto("/builder/account");
  await page.getByRole("button", { name: "Download all my characters" }).click();
  await expect(page.getByTestId("tools-msg")).toContainText("no characters in your account");
});

test("delete my account: needs the words typed, removes pictures, rows and the sign-in, and leaves this browser's copies", async ({ page }) => {
  const c = mk(uid(43), "Doomed");
  await page.request.post(`${MOCK}/__seed_characters`, { data: { rows: [row(c)] } });
  await signIn(page);
  await expect(page.getByTestId("saved").getByRole("heading", { name: "Doomed" })).toBeVisible();
  await page.goto("/builder/account");
  await page.getByRole("button", { name: "Delete my account" }).click();
  const go = page.getByRole("button", { name: "Delete my account for good" });
  await expect(go).toBeDisabled();
  await page.getByLabel(/Type .delete my account. to go ahead/).fill("delete my account");
  expect((await dbOf(page)).characters).toHaveLength(1); // nothing happened yet
  await go.click();
  await expect(page.getByTestId("account-deleted")).toBeVisible();
  const db = await dbOf(page);
  expect(db.characters).toHaveLength(0);
  expect(db.deletedUsers).toEqual([ME]);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("dhb:characters:v1") ?? "{}")["c0c0c0c0-0000-4000-8000-000000000043"]?.name)).toBe("Doomed"); // the browser copy stays
  expect(await page.evaluate(() => localStorage.getItem("dhb:sync:v1"))).toBeNull(); // and is no longer tied to the deleted account
});

test("delete my account: the player's portrait files go with it, and another player's stay", async ({ page }) => {
  const mine = `${ME}/${uid(44)}/abcdefgh1234.webp`, theirs = `33333333-3333-4333-8333-333333333333/${uid(47)}/zzzzzzzz9999.webp`;
  for (const path of [mine, theirs, `${ME}/${uid(48)}/qqqqqqqq1111.webp`]) await page.request.post(`${MOCK}/__seed_object`, { data: { path } });
  await signIn(page);
  await page.goto("/builder/account");
  await page.getByRole("button", { name: "Delete my account" }).click();
  await page.getByLabel(/Type .delete my account. to go ahead/).fill("delete my account");
  await page.getByRole("button", { name: "Delete my account for good" }).click();
  await expect(page.getByTestId("account-deleted")).toBeVisible();
  const left = ((await (await page.request.get(`${MOCK}/__objects`)).json()) as { path: string }[]).map((o) => o.path);
  expect(left).toEqual([theirs]);
});

test("delete without the words, or signed out, is refused by the server and deletes nothing", async ({ page }) => {
  await page.request.post(`${MOCK}/__seed_characters`, { data: { rows: [row(mk(uid(45), "Safe"))] } });
  const out = await page.request.post("/api/builder/account/delete", { data: { confirm: "delete my account" } });
  expect(out.status()).toBe(401);
  await signIn(page);
  const wrong = await page.request.post("/api/builder/account/delete", { data: { confirm: "yes" } });
  expect(wrong.status()).toBe(400);
  const foreign = await page.request.post("/api/builder/account/delete", { data: { confirm: "delete my account" }, headers: { origin: "https://evil.example" } });
  expect(foreign.status()).toBe(403);
  const db = await dbOf(page);
  expect(db.characters).toHaveLength(1);
  expect(db.deletedUsers).toEqual([]);
});

test("keepalive: only with the cron bearer; one write", async ({ page }) => {
  const none = await page.request.get("/api/builder/keepalive");
  expect(none.status()).toBe(401);
  const wrong = await page.request.get("/api/builder/keepalive", { headers: { authorization: "Bearer nope-nope-nope-nope" } });
  expect(wrong.status()).toBe(401);
  expect((await dbOf(page)).pings).toBe(0);
  const ok = await page.request.get("/api/builder/keepalive", { headers: { authorization: "Bearer mock-cron-0123456789abcdef" } });
  expect(ok.status()).toBe(200);
  expect(await ok.json()).toEqual({ ok: true });
  expect((await dbOf(page)).pings).toBe(1);
});

test("accounts resting: when the account cannot be read, Start says so and keeps the browser's characters", async ({ page }) => {
  await page.goto("/builder");
  await page.evaluate((c) => localStorage.setItem("dhb:characters:v1", JSON.stringify({ [c.id]: c })), { ...mk(uid(46), "Local"), schema: 2, portrait: null, look: { clothes: "", eyes: "", body: "", skin: "", attitude: "" } });
  await signIn(page);
  await page.route(/\/rest\/v1\/characters/, (r) => (r.request().method() === "GET" ? r.abort() : r.continue()));
  await page.reload();
  await expect(page.getByText("Your account could not be reached")).toBeVisible({ timeout: 20_000 }); // the client retries a failed read a few times first
  await expect(page.getByTestId("saved").getByRole("heading", { name: "Local" })).toBeVisible();
});
