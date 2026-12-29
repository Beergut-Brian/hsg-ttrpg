import { expect, test, type Browser, type Page } from "@playwright/test";

/** Short share links (S2b) against the mock Supabase: /builder/s/<slug>, Turn off short link, My links, Save a copy. SHORT_SHOTS=<folder> writes screens. */
const MOCK = "http://127.0.0.1:54399";
const ME = "11111111-1111-4111-8111-111111111111";
const SHOTS = process.env.SHORT_SHOTS || "";
const uid = (n: number) => `c0c0c0c0-0000-4000-8000-${String(n).padStart(12, "0")}`;
const mk = (id: string, name: string, updated = "2026-12-05T00:00:00.000Z") => ({
  schema: 1, id, created: "2026-12-05T00:00:00.000Z", updated, name, pronouns: "", description: "", level: 1, classId: "guardian", subclassId: "stalwart", featureChoices: {},
  ancestry: { kind: "single", id: "human" }, communityId: "highborne", adjectives: [], traits: { agility: 1, strength: 2, finesse: 1, instinct: 0, presence: 0, knowledge: -1 },
  primaryId: "mace", secondaryId: null, armorId: "leather-armor", potion: "health", classItem: 0, spellFocus: "", gold: "", experiences: [{ name: "A" }, { name: "B" }], domainCardIds: [],
  background: [], connections: [], customEntries: [], dataVersion: "1.1.0",
});
const row = (c: ReturnType<typeof mk>, user_id = ME) => ({ id: c.id, user_id, schema: 1, data_version: c.dataVersion, name: c.name, class_id: c.classId, data: c, portrait_path: null, client_updated: c.updated, deleted_at: null, created_at: c.created, updated_at: c.updated });
const db = async (page: Page) => (await (await page.request.get(`${MOCK}/__db`)).json()) as { characters: ReturnType<typeof row>[]; shares: { slug: string; character_id: string; user_id: string; revoked_at: string | null }[] };
const log = async (page: Page) => (await (await page.request.get(`${MOCK}/__log`)).json()) as { method: string; path: string }[];
const signIn = async (page: Page) => { await page.goto(`/auth/confirm?token_hash=goodhash&type=email&next=/builder`); await expect(page).toHaveURL(/\/builder$/); };
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${page.viewportSize()!.width}.png`, fullPage: false }); };
const fresh = async (browser: Browser, page: Page) => { const ctx = await browser.newContext({ viewport: page.viewportSize()!, baseURL: test.info().project.use.baseURL }); return { ctx, p: await ctx.newPage() }; };
const SLUG = /^[a-z0-9]{10}$/;

/** What Share link put on the clipboard (or in the fallback box when the browser refused). */
async function shareLink(page: Page): Promise<string> {
  await page.getByRole("button", { name: "Share link" }).click();
  const manual = page.locator("#manual-copy");
  await expect(manual.or(page.getByTestId("sheet-status").filter({ hasText: "Share link copied." }))).toBeVisible();
  return (await manual.count()) ? manual.inputValue() : page.evaluate(() => navigator.clipboard.readText());
}
/** Signed in as the player with one account character open on its sheet. */
async function ownSheet(page: Page, name = "Dara", n = 11) {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
  await page.request.post(`${MOCK}/__seed_characters`, { data: { rows: [row(mk(uid(n), name))] } });
  await signIn(page);
  await page.goto(`/builder/sheet?c=${uid(n)}`);
  await expect(page.getByTestId("sheet")).toContainText(name);
  await expect(page.getByTestId("short-hint")).toHaveCount(0);
  return uid(n);
}

test.beforeEach(async ({ page }) => { await page.request.post(`${MOCK}/__reset`); });

test("a-d: signed in, Share link is a short link; it opens signed out, follows edits, and dies when turned off (a new Share link is a new slug)", async ({ page, browser }) => {
  const id = await ownSheet(page);
  await expect(page.getByText("Saved to your account and in this browser.")).toBeVisible(); // signed in: the line names the account
  await expect(page.getByRole("button", { name: "Turn off short link" })).toHaveCount(0); // no link yet
  // (a)
  const link = await shareLink(page);
  const slug = /^http:\/\/localhost:3101\/builder\/s\/([a-z0-9]{10})$/.exec(link)?.[1] ?? "";
  expect(slug, link).toMatch(SLUG);
  expect(link.length).toBeLessThan(60);
  expect((await db(page)).shares).toHaveLength(1);
  expect(await shareLink(page)).toBe(link); // the same live link is reused
  expect((await db(page)).shares).toHaveLength(1);
  await expect(page.getByRole("button", { name: "Turn off short link" })).toBeVisible();
  await shot(page, "sheet-toolbar");
  // (b) a fresh signed-out browser
  const a = await fresh(browser, page);
  await a.p.goto(link);
  await expect(a.p.getByRole("heading", { name: "Dara", level: 1 })).toBeVisible();
  await expect(a.p.getByText(/A shared sheet: it shows the character as it is now/)).toBeVisible();
  await expect(a.p.getByTestId("sheet")).toContainText("Dara");
  expect(await a.p.evaluate(() => localStorage.getItem("dhb:characters:v1"))).toBeNull(); // viewing saved nothing
  await shot(a.p, "shared-view");
  // (c) the owner edits; the link shows it on reload
  await page.goto(`/builder/edit?c=${id}&step=you`);
  await page.getByLabel("Name", { exact: true }).fill("Dara the Bold");
  await expect.poll(async () => (await db(page)).characters[0].name, { timeout: 8000 }).toBe("Dara the Bold");
  await a.p.reload();
  await expect(a.p.getByRole("heading", { name: "Dara the Bold", level: 1 })).toBeVisible();
  // (d) turn off
  await page.goto(`/builder/sheet?c=${id}`);
  await page.getByRole("button", { name: "Turn off short link" }).click();
  await expect(page.getByTestId("sheet-status")).toContainText("Short link turned off");
  await expect(page.getByRole("button", { name: "Turn off short link" })).toHaveCount(0);
  expect((await db(page)).shares[0].revoked_at).not.toBeNull();
  await a.p.reload();
  await expect(a.p.getByRole("heading", { name: "This link was turned off or doesn't exist" })).toBeVisible();
  await expect(a.p.getByRole("link", { name: "Back to the builder" })).toHaveAttribute("href", "/builder");
  await shot(a.p, "link-off");
  const link2 = await shareLink(page);
  const slug2 = /\/builder\/s\/([a-z0-9]{10})$/.exec(link2)?.[1] ?? "";
  expect(slug2).toMatch(SLUG);
  expect(slug2).not.toBe(slug);
  await a.p.goto(link);
  await expect(a.p.getByRole("heading", { name: "This link was turned off or doesn't exist" })).toBeVisible(); // the old one stays dead
  await a.p.goto(link2);
  await expect(a.p.getByRole("heading", { name: "Dara the Bold", level: 1 })).toBeVisible();
  const shares = (await db(page)).shares;
  expect(shares.filter((s) => !s.revoked_at).map((s) => s.slug)).toEqual([slug2]);
  await a.ctx.close();
});

test("unknown, malformed and deleted: the turned-off page; a malformed slug never reaches the database", async ({ page, browser }) => {
  await ownSheet(page);
  const link = await shareLink(page);
  const { ctx, p } = await fresh(browser, page);
  await p.request.post(`${MOCK}/__reset`); // empties the log; the account character and its link stay
  await p.request.post(`${MOCK}/__seed_characters`, { data: { rows: [] } });
  for (const bad of ["not-a-slug", "SHORT", "k3x9q2m7tab", "k3x9q2m7t%20"]) {
    await p.goto(`/builder/s/${bad}`);
    await expect(p.getByRole("heading", { name: "This link was turned off or doesn't exist" })).toBeVisible();
  }
  expect((await log(p)).filter((r) => r.path.includes("get_shared_character"))).toHaveLength(0);
  await p.goto("/builder/s/zzzzzzzzzz"); // well formed, unknown
  await expect(p.getByRole("heading", { name: "This link was turned off or doesn't exist" })).toBeVisible();
  expect((await log(p)).filter((r) => r.path.includes("get_shared_character"))).toHaveLength(1);
  void link;
  await ctx.close();
});

test("a deleted character's link is turned off", async ({ page, browser }) => {
  const id = await ownSheet(page);
  const link = await shareLink(page);
  const { ctx, p } = await fresh(browser, page);
  await p.goto(link);
  await expect(p.getByRole("heading", { name: "Dara", level: 1 })).toBeVisible();
  await page.goto("/builder");
  await page.getByRole("button", { name: "Delete Dara" }).click();
  await page.getByRole("button", { name: "Delete for good" }).click();
  await expect.poll(async () => (await db(page)).characters.find((c) => c.id === id)?.deleted_at ?? null, { timeout: 8000 }).not.toBeNull();
  await p.reload();
  await expect(p.getByRole("heading", { name: "This link was turned off or doesn't exist" })).toBeVisible();
  await ctx.close();
});

test("e: My links lists the link with name, link and date, copies it and turns it off; the editor menu links to it", async ({ page, browser }) => {
  const id = await ownSheet(page, "Eli", 12);
  const link = await shareLink(page);
  await page.goto("/builder/account");
  const rows = page.getByTestId("link-row");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Eli");
  await expect(rows.first().getByTestId("link-url")).toHaveText(link);
  await expect(rows.first()).toContainText(/Made \d{4}-\d{2}-\d{2}/);
  await shot(page, "my-links");
  await rows.first().getByRole("button", { name: /^Copy/ }).click();
  await expect(page.getByTestId("links-status")).toContainText(/Link copied|Could not copy/);
  if (await page.getByTestId("links-status").getByText("Link copied.").count()) expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);
  const { ctx, p } = await fresh(browser, page);
  await p.goto(link);
  await expect(p.getByRole("heading", { name: "Eli", level: 1 })).toBeVisible();
  await rows.first().getByRole("button", { name: /^Turn off/ }).click();
  await expect(page.getByTestId("no-links")).toBeVisible();
  await expect(page.getByTestId("links-status")).toContainText("turned off");
  expect((await db(page)).shares[0].revoked_at).not.toBeNull();
  await p.reload();
  await expect(p.getByRole("heading", { name: "This link was turned off or doesn't exist" })).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("no-links")).toBeVisible(); // turned-off links are not listed
  await ctx.close();
  // the account menu in the editor points to the page
  await page.goto(`/builder/edit?c=${id}&step=class`);
  await expect(page.getByRole("link", { name: "My links" })).toHaveAttribute("href", "/builder/account");
  await page.goto("/builder");
  await expect(page.getByRole("link", { name: "My links" })).toHaveAttribute("href", "/builder/account");
});

test("My links signed out asks to sign in", async ({ page }) => {
  await page.goto("/builder/account");
  await expect(page.getByRole("heading", { name: "My links" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in", exact: true })).toHaveAttribute("href", /\/signin\?next=/);
  expect((await log(page)).filter((r) => r.path.includes("/shares"))).toHaveLength(0);
});

test("f, g: signed out, Share link is the long #s= link with one quiet note, and it still opens (old links keep working)", async ({ page, browser }) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
  await page.goto("/builder");
  await page.evaluate((c) => localStorage.setItem("dhb:characters:v1", JSON.stringify({ [c.id]: c })), mk("loc1", "Local Lou"));
  await page.goto("/builder/sheet?c=loc1");
  await expect(page.getByTestId("sheet")).toContainText("Local Lou");
  await expect(page.getByTestId("short-hint")).toHaveText("Sign in for a short link");
  await shot(page, "signed-out-toolbar");
  const link = await shareLink(page);
  expect(link).toMatch(/\/builder\/sheet#s=z1\./);
  expect((await log(page)).filter((r) => r.path.includes("/shares"))).toHaveLength(0);
  const { ctx, p } = await fresh(browser, page);
  await p.goto(link);
  await expect(p.getByRole("heading", { name: "Local Lou", level: 1 })).toBeVisible();
  await expect(p.getByText(/A shared copy/)).toBeVisible();
  await expect(p.getByTestId("short-hint")).toHaveCount(0);
  // (h) signed out: Save a copy from a short link lands in this browser; a long link too
  await ctx.close();
});

test("g: an old #s= link opens signed in, too, as a shared copy", async ({ page, browser }) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
  await page.goto("/builder");
  await page.evaluate((c) => localStorage.setItem("dhb:characters:v1", JSON.stringify({ [c.id]: c })), mk("loc2", "Old Olive"));
  await page.goto("/builder/sheet?c=loc2");
  const link = await shareLink(page);
  const { ctx, p } = await fresh(browser, page);
  await p.request.post(`${MOCK}/__reset`);
  await signIn(p);
  await p.goto(link);
  await expect(p.getByRole("heading", { name: "Old Olive", level: 1 })).toBeVisible();
  await expect(p.getByText(/A shared copy/)).toBeVisible();
  // (h) signed in: Save a copy from an old link goes to the account under a new id
  await p.getByRole("button", { name: "Save a copy to my account" }).click();
  await expect(p).toHaveURL(/\/builder\/sheet\?c=/);
  const newId = new URL(p.url()).searchParams.get("c")!;
  expect(newId).not.toBe("loc2");
  await expect.poll(async () => (await db(p)).characters.map((c) => c.id), { timeout: 8000 }).toContain(newId);
  expect((await db(p)).characters.find((c) => c.id === newId)).toMatchObject({ name: "Old Olive", user_id: ME });
  await ctx.close();
});

test("h: Save a copy from a short link: signed in it lands in the account under a new id; signed out it lands in this browser", async ({ page, browser }) => {
  const id = await ownSheet(page, "Hana", 31);
  const link = await shareLink(page);
  // signed out
  const o = await fresh(browser, page);
  await o.p.goto(link);
  await expect(o.p.getByRole("heading", { name: "Hana", level: 1 })).toBeVisible();
  await o.p.getByRole("button", { name: "Save a copy in this browser" }).click();
  await expect(o.p).toHaveURL(/\/builder\/sheet\?c=/);
  const outId = new URL(o.p.url()).searchParams.get("c")!;
  expect(outId).not.toBe(id);
  await expect(o.p.getByText(/Saved in this browser\./)).toBeVisible();
  expect(await o.p.evaluate((i) => !!JSON.parse(localStorage.getItem("dhb:characters:v1")!)[i], outId)).toBe(true);
  await o.p.waitForTimeout(2600);
  expect((await db(page)).characters).toHaveLength(1); // nothing reached the account
  await o.ctx.close();
  // signed in, as a second player (bea): the copy is hers
  const s = await fresh(browser, page);
  await s.p.goto(`/auth/confirm?token_hash=goodhash&type=email&next=/builder`);
  await s.p.goto(link);
  await expect(s.p.getByRole("heading", { name: "Hana", level: 1 })).toBeVisible();
  await s.p.getByRole("button", { name: "Save a copy to my account" }).click();
  await expect(s.p).toHaveURL(/\/builder\/sheet\?c=/);
  const inId = new URL(s.p.url()).searchParams.get("c")!;
  expect(inId).not.toBe(id);
  await expect.poll(async () => (await db(page)).characters.map((c) => c.id), { timeout: 8000 }).toContain(inId);
  const rows = (await db(page)).characters;
  expect(rows).toHaveLength(2);
  expect(rows.find((c) => c.id === id)!.name).toBe("Hana"); // the original is untouched
  await s.ctx.close();
});

test("fallbacks: a character that cannot be saved to the account, or a refused insert, gives the long link and one line saying why", async ({ page }) => {
  const id = await ownSheet(page, "Fay", 41);
  // the account refuses the upload that Share link sends first
  await page.request.post(`${MOCK}/__fail_characters`, { data: { n: 1 } });
  let link = await shareLink(page);
  expect(link).toMatch(/\/builder\/sheet#s=z1\./);
  await expect(page.getByTestId("sheet-status")).toContainText("could not be saved to your account just now");
  expect((await db(page)).shares).toHaveLength(0);
  // the account takes the character again, but the link insert fails
  await page.request.post(`${MOCK}/__fail_shares`, { data: { n: 1 } });
  link = await shareLink(page);
  expect(link).toMatch(/\/builder\/sheet#s=z1\./);
  await expect(page.getByTestId("sheet-status")).toContainText("A short link could not be made");
  link = await shareLink(page); // and the next try works
  expect(link).toMatch(/\/builder\/s\/[a-z0-9]{10}$/);
});

test("a character made signed out, not yet in the account, is saved there first when its short link is made", async ({ page }) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
  await page.goto("/builder");
  await page.evaluate((c) => localStorage.setItem("dhb:characters:v1", JSON.stringify({ [c.id]: c })), mk(uid(51), "Ned"));
  await signIn(page);
  await page.goto(`/builder/sheet?c=${uid(51)}`);
  await expect(page.getByTestId("sheet")).toContainText("Ned");
  expect((await db(page)).characters).toHaveLength(0);
  const link = await shareLink(page);
  expect(link).toMatch(/\/builder\/s\/[a-z0-9]{10}$/);
  expect((await db(page)).characters.map((c) => c.id)).toEqual([uid(51)]);
});
