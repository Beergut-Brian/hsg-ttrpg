import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import subclasses from "../../app/data/daggerheart/subclasses.json";

/** v1.5 U1: the ten-step flow, the You step with the portrait crop sheet, Look chips, suggested gear. Runs at 390 and 1440. */
const SHOTS = process.env.BUILDER_SHOTS;
const shot = async (page: Page, name: string, full = false) => {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(SHOTS, `${name}-${test.info().project.name === "phone-390" ? "390" : "1440"}.png`), fullPage: full });
};
const sub = (classId: string) => (subclasses as { id: string; classId: string }[]).find((s) => s.classId === classId)!.id;
const mk = (id: string, over: Record<string, unknown> = {}) => ({
  schema: 2, id, created: "2026-12-13T00:00:00.000Z", updated: "2026-12-13T00:00:00.000Z", name: id, pronouns: "", description: "", level: 1, portrait: null,
  look: { clothes: "", eyes: "", body: "", skin: "", attitude: "" }, classId: "sorcerer", subclassId: sub("sorcerer"), featureChoices: {},
  ancestry: { kind: "single", id: "human" }, communityId: "highborne", adjectives: [], traits: { agility: null, strength: null, finesse: null, instinct: null, presence: null, knowledge: null },
  primaryId: null, secondaryId: null, armorId: null, potion: "health", classItem: 0, spellFocus: "", gold: "", experiences: [{ name: "Busker" }, { name: "Cook" }], domainCardIds: [],
  background: [], connections: [], customEntries: [], dataVersion: "1.4.0", ...over,
});
async function seed(page: Page, ...cs: ReturnType<typeof mk>[]) {
  await page.goto("/builder");
  await page.evaluate((list) => localStorage.setItem("dhb:characters:v1", JSON.stringify(Object.fromEntries(list.map((c) => [c.id, c])))), cs);
}
/** A 1600 x 900 picture (not square) as PNG bytes, made by the page itself. */
async function picture(page: Page, w = 1600, h = 900): Promise<Buffer> {
  const b64 = await page.evaluate(([w, h]) => {
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h; const g = cv.getContext("2d")!;
    const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, "#d4a5ff"); gr.addColorStop(1, "#2a1a5e"); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = "#f2c66d"; g.beginPath(); g.arc(w / 2, h / 2, h / 4, 0, 7); g.fill();
    return cv.toDataURL("image/png").split(",")[1];
  }, [w, h]);
  return Buffer.from(b64, "base64");
}
/** The stored portrait's type and pixel size, read back from IndexedDB. */
const stored = (page: Page, id: string) => page.evaluate(async (cid) => {
  if (!(await indexedDB.databases()).some((d) => d.name === "dhb-portraits")) return null; // never create it from the test
  const db = await new Promise<IDBDatabase>((res, rej) => { const q = indexedDB.open("dhb-portraits", 1); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
  const blob = await new Promise<Blob | undefined>((res) => { const r = db.transaction("portraits").objectStore("portraits").get(cid); r.onsuccess = () => res(r.result as Blob | undefined); });
  db.close();
  if (!blob) return null;
  const bmp = await createImageBitmap(blob);
  return { type: blob.type, w: bmp.width, h: bmp.height, bytes: blob.size };
}, id);
const next = (page: Page) => page.getByRole("button", { name: /^Next:/ });
const menu = async (page: Page, n: number) => { await page.locator(".hsg-crumb__step").click(); await page.getByRole("button", { name: new RegExp(`^${n}\\.`) }).click(); };

test.describe("U1 flow", () => {
  test("ten steps: New character opens on You, the crumb says N of 10, the menu lists ten plus Review, Next is never blocked on You", async ({ page }) => {
    await page.goto("/builder");
    await page.getByRole("button", { name: "New character" }).click();
    await expect(page).toHaveURL(/step=you/);
    await expect(page.getByRole("heading", { name: "Who are you?" })).toBeVisible();
    await expect(page.locator(".hsg-crumb__step")).toContainText("1 of 10");
    await expect(page.locator(".hsg-crumb__step")).toContainText("You");
    await expect(page.locator("ol.hsg-steps li")).toHaveCount(10);
    await expect(next(page)).toBeEnabled(); // name and portrait never block
    await shot(page, "you-empty", true);
    await page.locator(".hsg-crumb__step").click();
    const items = page.locator("#step-menu li");
    await expect(items).toHaveCount(11);
    await expect(items.nth(0)).toContainText("1. You"); await expect(items.nth(6)).toContainText("7. Look & background"); await expect(items.nth(10)).toContainText("Review");
    await page.getByRole("button", { name: /^2\. Class/ }).click();
    await expect(page.locator(".hsg-crumb__step")).toContainText("2 of 10");
    await expect(page.getByRole("heading", { name: "Choose a class" })).toBeVisible();
    await menu(page, 7);
    await expect(page.locator(".hsg-crumb__step")).toContainText("7 of 10");
    await expect(page.locator("ol.hsg-steps li").nth(6)).toContainText("Look");
  });

  test("armor and thresholds in Sheet so far wait until Equipment (step 6)", async ({ page }) => {
    await seed(page, mk("armor1", { armorId: null }));
    await page.goto("/builder/edit?c=armor1&step=numbers");
    await expect(page.getByText("Armor and thresholds appear after Equipment (step 6).")).toBeAttached();
    await page.goto("/builder/edit?c=armor1&step=equipment");
    await expect(page.getByText("Armor and thresholds appear after Equipment (step 6).")).toHaveCount(0);
  });

  test("name and pronouns live on You: they keep through a reload and reach the Review row, and Look no longer has them", async ({ page }) => {
    await page.goto("/builder");
    await page.getByRole("button", { name: "New character" }).click();
    await page.getByLabel("Name", { exact: true }).fill("Wren Ashgrove");
    await page.getByLabel("Pronouns").fill("they/them");
    await page.waitForTimeout(500);
    await page.reload();
    await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Wren Ashgrove");
    await page.goto(page.url().replace(/step=\w+/, "step=review"));
    await expect(page.getByRole("heading", { name: "You", exact: true })).toBeVisible();
    await expect(page.getByText("Wren Ashgrove (they/them) · no portrait")).toBeVisible();
    await page.goto(page.url().replace(/step=\w+/, "step=background"));
    await expect(page.getByLabel("Name", { exact: true })).toHaveCount(0);
  });

  test("old saves: a schema 1 character in the browser opens as schema 2 and saves as schema 2", async ({ page }) => {
    const old = { ...mk("old1", { name: "Elder Save" }) } as Record<string, unknown>; delete old.portrait; delete old.look; old.schema = 1;
    await page.goto("/builder");
    await page.evaluate((c) => localStorage.setItem("dhb:characters:v1", JSON.stringify({ old1: c })), old);
    await page.goto("/builder/edit?c=old1&step=you");
    await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Elder Save");
    await page.getByLabel("Pronouns").fill("he/him");
    await page.waitForTimeout(500);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("dhb:characters:v1")!).old1);
    expect(saved).toMatchObject({ schema: 2, portrait: null, look: { clothes: "", eyes: "", body: "", skin: "", attitude: "" }, pronouns: "he/him" });
  });

  test("portrait: upload, crop sheet (drag, zoom, Esc), Use this stores a 1024 square WebP in IndexedDB, reload keeps it, Remove clears it", async ({ page }) => {
    await seed(page, mk("pic1"));
    await page.goto("/builder/edit?c=pic1&step=you");
    const png = await picture(page);
    await expect(page.getByTestId("portrait-frame")).toContainText("No portrait yet");
    await page.getByTestId("portrait-file").setInputFiles({ name: "wide.png", mimeType: "image/png", buffer: png });
    const dlg = page.getByRole("dialog", { name: "Crop your portrait" });
    await expect(dlg).toBeVisible();
    await expect(dlg).toContainText("1024 × 1024");
    await shot(page, "crop-sheet");
    // zoom with the slider, move with the arrow keys, then back out: the window never leaves the picture
    await page.getByTestId("crop-zoom").fill("2.5");
    const win = page.getByTestId("crop-window"); await win.focus();
    for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowRight");
    const box = (await win.boundingBox())!; expect(Math.abs(box.width - box.height)).toBeLessThan(2); // a square window
    await page.getByRole("button", { name: "Zoom in" }).click(); await page.getByRole("button", { name: "Zoom out" }).click();
    // Esc cancels: nothing is stored
    await page.keyboard.press("Escape");
    await expect(dlg).toHaveCount(0);
    expect(await stored(page, "pic1")).toBeNull();
    await expect(page.getByTestId("portrait-frame")).toContainText("No portrait yet");
    // again, and use it (dragging first)
    await page.getByTestId("portrait-file").setInputFiles({ name: "wide.png", mimeType: "image/png", buffer: png });
    await expect(dlg).toBeVisible();
    const b2 = (await page.getByTestId("crop-window").boundingBox())!;
    await page.mouse.move(b2.x + b2.width / 2, b2.y + b2.height / 2); await page.mouse.down(); await page.mouse.move(b2.x + b2.width / 2 - 40, b2.y + b2.height / 2 + 10, { steps: 4 }); await page.mouse.up();
    await page.getByTestId("crop-use").click();
    await expect(dlg).toHaveCount(0);
    await expect(page.getByTestId("portrait-frame").locator("img")).toBeVisible();
    await expect(page.getByRole("button", { name: "Change" })).toBeVisible();
    const s = await stored(page, "pic1");
    expect(s).toMatchObject({ type: "image/webp", w: 1024, h: 1024 }); expect(s!.bytes).toBeLessThan(1_000_000);
    await page.waitForTimeout(600); // autosave
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem("dhb:characters:v1")!).pic1.portrait)).toBe("pic1"); // a reference only: no picture in localStorage
    expect(await page.evaluate(() => localStorage.getItem("dhb:characters:v1")!.length)).toBeLessThan(5000);
    await shot(page, "you-portrait", true);
    await page.reload();
    await expect(page.getByTestId("portrait-frame").locator("img")).toBeVisible();
    await page.getByRole("button", { name: "Remove" }).click();
    await expect(page.getByTestId("portrait-frame")).toContainText("No portrait yet");
    expect(await stored(page, "pic1")).toBeNull();
  });

  test("portrait: a file over 15 MB, a non-picture and an unreadable picture each say so; nothing is stored", async ({ page }) => {
    await seed(page, mk("pic2"));
    await page.goto("/builder/edit?c=pic2&step=you");
    const input = page.getByTestId("portrait-file");
    await input.setInputFiles({ name: "huge.jpg", mimeType: "image/jpeg", buffer: Buffer.alloc(15 * 1024 * 1024 + 1) });
    await expect(page.getByTestId("portrait-error")).toContainText("over 15 MB");
    await input.setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
    await expect(page.getByTestId("portrait-error")).toContainText("not a picture");
    await input.setInputFiles({ name: "broken.heic", mimeType: "image/heic", buffer: Buffer.from("not really a photo") });
    await expect(page.getByTestId("portrait-error")).toContainText("can’t be read here, try a screenshot or JPG");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(await stored(page, "pic2")).toBeNull();
    await shot(page, "you-error");
  });

  test("portrait: export carries it as a data URL, import stores it again under the new character", async ({ page }) => {
    await seed(page, mk("pic3", { name: "Portrait Pia", classId: "bard", subclassId: sub("bard") }));
    await page.goto("/builder/edit?c=pic3&step=you");
    await page.getByTestId("portrait-file").setInputFiles({ name: "wide.png", mimeType: "image/png", buffer: await picture(page) });
    await page.getByTestId("crop-use").click();
    await expect(page.getByTestId("portrait-frame").locator("img")).toBeVisible();
    await page.goto("/builder/sheet?c=pic3");
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export file" }).click()]);
    const file = test.info().outputPath("pia.dhchar.json"); await dl.saveAs(file);
    const exported = JSON.parse(fs.readFileSync(file, "utf8"));
    expect(exported.schema).toBe(2); expect(exported.portrait).toBe("pic3"); expect(exported.portraitData).toMatch(/^data:image\/webp;base64,/);
    // delete the character and import the file
    await page.goto("/builder");
    await page.getByRole("button", { name: /^Delete/ }).click(); await page.getByRole("button", { name: "Delete for good" }).click();
    expect(await stored(page, "pic3")).toBeNull(); // deleting the character removed its picture
    await page.locator('input[type="file"]').setInputFiles(file);
    await expect(page).toHaveURL(/step=you/);
    await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Portrait Pia");
    await expect(page.getByTestId("portrait-frame").locator("img")).toBeVisible();
    const id = new URL(page.url()).searchParams.get("c")!;
    expect(await stored(page, id)).toMatchObject({ type: "image/webp", w: 1024, h: 1024 });
    // a share link does not carry the picture
    await page.goto(`/builder/sheet?c=${id}`);
    await expect.poll(() => page.evaluate(() => location.hash)).toMatch(/^#s=/);
  });

  test("Look: chips add and remove words (comma-joined), keep the player's own words, and can be hidden", async ({ page }) => {
    await seed(page, mk("look1"));
    await page.goto("/builder/edit?c=look1&step=background");
    await expect(page.getByRole("heading", { name: "Look & background" })).toBeVisible();
    const clothes = page.getByTestId("look-clothes");
    await expect(clothes.getByRole("button")).toHaveCount(6); // Sorcerer: 6 Clothes words (guide p.17)
    await expect(page.getByTestId("look-eyes").getByRole("button")).toHaveCount(9);
    await expect(page.getByTestId("look-body").getByRole("button")).toHaveCount(11);
    await expect(page.getByTestId("look-skin").getByRole("button")).toHaveCount(8);
    await expect(page.getByTestId("look-attitude").getByRole("button")).toHaveCount(5);
    await expect(page.locator(".hsg-cite--guide")).toContainText("Class guide p.17");
    const input = page.locator("#look-clothes");
    const chip = (w: string) => clothes.getByRole("button", { name: w, exact: true });
    await chip("flamboyant").click(); await expect(input).toHaveValue("flamboyant"); await expect(chip("flamboyant")).toHaveAttribute("aria-pressed", "true");
    await input.fill("flamboyant, patched cloak");
    await chip("layered").click(); await expect(input).toHaveValue("flamboyant, patched cloak, layered");
    await chip("flamboyant").click(); await expect(input).toHaveValue("patched cloak, layered");
    expect((await chip("tight").boundingBox())!.height).toBeGreaterThanOrEqual(43.5); // a 44px tap target
    await page.getByTestId("look-eyes").getByRole("button", { name: "winter", exact: true }).click();
    await page.getByTestId("look-body").getByRole("button", { name: "tall", exact: true }).click();
    await shot(page, "look", true);
    // the line stops at 60 characters: a chip that would not fit is off
    await input.fill("x".repeat(58));
    await expect(chip("tight")).toBeDisabled();
    await input.fill("patched cloak, layered");
    // hide suggestions
    await page.getByRole("switch", { name: "Show suggestions" }).click();
    await expect(clothes.getByRole("button")).toHaveCount(0); await expect(input).toHaveValue("patched cloak, layered");
    await page.getByRole("switch", { name: "Show suggestions" }).click();
    await expect(clothes.getByRole("button")).toHaveCount(6);
    // it reaches Review and the sheet's title block
    await page.waitForTimeout(500);
    await page.goto("/builder/edit?c=look1&step=review");
    await expect(page.getByText("Clothes that are patched cloak, layered; eyes like winter; body that’s tall.")).toBeVisible();
    await page.goto("/builder/sheet?c=look1");
    await expect(page.getByTestId("sheet-look")).toHaveText("Clothes that are patched cloak, layered; eyes like winter; body that’s tall.");
  });

  test("Look for a Hope & Fear class: Clothes and Attitude are plain inputs, Eyes, Body and Skin offer the shared words", async ({ page }) => {
    await seed(page, mk("look2", { classId: "witch", subclassId: sub("witch") }));
    await page.goto("/builder/edit?c=look2&step=background");
    await expect(page.getByTestId("look-clothes").getByRole("button")).toHaveCount(0);
    await expect(page.getByTestId("look-attitude").getByRole("button")).toHaveCount(0);
    await expect(page.getByTestId("look-eyes").getByRole("button")).toHaveCount(9);
    await expect(page.getByText("Hope & Fear prints no Look words for this class")).toBeVisible();
    await page.locator("#look-clothes").fill("a moth-eaten coat");
    await page.getByTestId("look-skin").getByRole("button", { name: "rose", exact: true }).click();
    await expect(page.locator("#look-skin")).toHaveValue("rose");
  });

  test("suggested gear: empty slots fill at once, the guide is cited, Undo puts the old choices back", async ({ page }) => {
    await seed(page, mk("gear1", { classId: "bard", subclassId: sub("bard") }));
    await page.goto("/builder/edit?c=gear1&step=equipment");
    await expect(page.getByTestId("gear-hint")).toContainText("From the Bard class guide");
    await expect(page.getByTestId("gear-hint").locator(".hsg-cite--guide")).toContainText("Class guide p.2");
    await shot(page, "equipment-suggest", false);
    await page.getByRole("button", { name: "Use suggested weapons and armor" }).click();
    await expect(page.getByTestId("gear-confirm")).toHaveCount(0); // nothing to replace
    await expect(page.getByRole("radio", { name: /^Rapier/ })).toHaveAttribute("aria-checked", "true");
    await expect(page.getByRole("radio", { name: /^Small Dagger/ })).toHaveAttribute("aria-checked", "true");
    await expect(page.getByRole("radio", { name: /^Gambeson Armor/ })).toHaveAttribute("aria-checked", "true");
    await expect(page.getByRole("button", { name: "Use suggested weapons and armor" })).toBeDisabled();
    await page.getByTestId("gear-undo").click();
    await expect(page.getByRole("radio", { name: /^Rapier/ })).toHaveAttribute("aria-checked", "false");
    await expect(page.getByRole("radio", { name: /^Gambeson Armor/ })).toHaveAttribute("aria-checked", "false");
    await expect(page.getByTestId("gear-undo")).toHaveCount(0);
  });

  test("suggested gear: a filled slot asks first (Keep mine changes nothing, Replace does), then Undo restores, and the Undo link goes after 10 seconds", async ({ page }) => {
    await page.clock.install();
    await seed(page, mk("gear2", { classId: "bard", subclassId: sub("bard"), primaryId: "arcane-gauntlets", armorId: "leather-armor" }));
    await page.goto("/builder/edit?c=gear2&step=equipment");
    await page.getByRole("button", { name: "Use suggested weapons and armor" }).click();
    const ask = page.getByTestId("gear-confirm");
    await expect(ask).toContainText("Replace your primary weapon and your armor?");
    await expect(ask).toContainText("You chose Arcane Gauntlets; this puts Rapier in its place.");
    await expect(ask).toContainText("You chose Leather Armor; this puts Gambeson Armor in its place.");
    await shot(page, "equipment-confirm", false);
    await ask.getByRole("button", { name: "Keep mine" }).click();
    await expect(ask).toHaveCount(0);
    await expect(page.getByRole("radio", { name: /^Arcane Gauntlets/ })).toHaveAttribute("aria-checked", "true");
    await page.getByRole("button", { name: "Use suggested weapons and armor" }).click();
    await page.getByTestId("gear-replace").click();
    await expect(page.getByRole("radio", { name: /^Rapier/ })).toHaveAttribute("aria-checked", "true");
    await expect(page.getByRole("radio", { name: /^Leather Armor/ })).toHaveAttribute("aria-checked", "false");
    await page.getByTestId("gear-undo").click();
    await expect(page.getByRole("radio", { name: /^Arcane Gauntlets/ })).toHaveAttribute("aria-checked", "true");
    await expect(page.getByRole("radio", { name: /^Leather Armor/ })).toHaveAttribute("aria-checked", "true");
    await page.getByRole("button", { name: "Use suggested weapons and armor" }).click(); await page.getByTestId("gear-replace").click();
    await expect(page.getByTestId("gear-undo")).toBeVisible();
    await page.clock.runFor(10_500);
    await expect(page.getByTestId("gear-undo")).toHaveCount(0);
    await expect(page.getByRole("radio", { name: /^Rapier/ })).toHaveAttribute("aria-checked", "true"); // the choice stays; only the Undo link goes
  });

  test("suggested gear: Bare Bones armor counts as a choice and is replaced only after the confirm; a two-handed suggestion clears the secondary", async ({ page }) => {
    await seed(page, mk("gear3", { classId: "guardian", subclassId: sub("guardian"), primaryId: "dagger", secondaryId: "small-dagger", armorId: "bare-bones", domainCardIds: ["bare-bones", "whirlwind"] }));
    await page.goto("/builder/edit?c=gear3&step=equipment");
    await page.getByRole("button", { name: "Use suggested weapons and armor" }).click();
    await expect(page.getByTestId("gear-confirm")).toContainText("You chose Bare Bones (no armor); this puts Chainmail Armor in its place.");
    await expect(page.getByRole("radio", { name: /^Bare Bones/ })).toHaveAttribute("aria-checked", "true");
    await page.getByTestId("gear-replace").click();
    await expect(page.getByRole("radio", { name: /^Battleaxe/ })).toHaveAttribute("aria-checked", "true");
    await expect(page.getByRole("radio", { name: /^Chainmail Armor/ })).toHaveAttribute("aria-checked", "true");
    await expect(page.getByRole("radio", { name: "No secondary" })).toHaveAttribute("aria-checked", "true");
  });

  test("suggested gear: Hope & Fear classes have no button and say so; Brawler names its built-in weapon", async ({ page }) => {
    await seed(page, mk("gear4", { classId: "brawler", subclassId: sub("brawler") }), mk("gear5", { classId: "warlock", subclassId: sub("warlock") }));
    await page.goto("/builder/edit?c=gear4&step=equipment");
    await expect(page.getByRole("button", { name: "Use suggested weapons and armor" })).toHaveCount(0);
    await expect(page.getByTestId("gear-none")).toContainText("Hope & Fear prints no suggested gear for this class.");
    await expect(page.getByTestId("gear-none")).toContainText("Brawler's Strike is your built-in weapon");
    await shot(page, "equipment-hf");
    await page.goto("/builder/edit?c=gear5&step=equipment");
    await expect(page.getByTestId("gear-none")).not.toContainText("built-in");
  });

  test("the standard take shows as fixed chips above Also in your pack, and they are not buttons", async ({ page }) => {
    await seed(page, mk("take1"));
    await page.goto("/builder/edit?c=take1&step=equipment");
    const take = page.getByTestId("standard-take");
    await expect(take.locator(".v-chip")).toHaveText(["a torch", "50 feet of rope", "basic supplies", "a handful of gold"]);
    await expect(take.getByRole("button")).toHaveCount(0);
  });

  test("Martial Artist: the Favored stance offers an optional trait that is saved as stance-favored-trait", async ({ page }) => {
    await seed(page, mk("ma1", { classId: "brawler", subclassId: "martial-artist" }));
    await page.goto("/builder/edit?c=ma1&step=class");
    await expect(page.locator("#stance-favored-trait")).toHaveCount(0);
    await page.getByLabel(/^Favored/).check();
    await page.locator("#stance-favored-trait").selectOption("strength");
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem("dhb:characters:v1")!).ma1.featureChoices["stance-favored-trait"])).toBe("strength");
  });
});
