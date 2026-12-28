import { describe, expect, it } from "vitest";
import { marlowe } from "../../app/lib/builder/character";
import { isPortraitPath, newPortraitPath, portraitAction, portraitPull, portraitUrl, randomName } from "../../app/lib/builder/portraitSync";
import { loadShared } from "../../app/lib/builder/shortlink";
import { upgrade } from "../../app/lib/builder/storage";
import { readMeta, toRow, updateMeta } from "../../app/lib/builder/sync";
import type { Character } from "../../app/lib/builder/types";

const U = "11111111-1111-4111-8111-111111111111", C = "c0c0c0c0-0000-4000-8000-000000000001";
const PATH = `${U}/${C}/abcdefgh1234.webp`;
const mem = () => { const m = new Map<string, string>(); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };

/** What the live site (6e76e42) saved: schema 1, no portrait, no Look lines. */
const schema1 = (): Record<string, unknown> => { const { look: _l, portrait: _p, ...rest } = marlowe() as unknown as Record<string, unknown>; void _l; void _p; return { ...rest, schema: 1, id: C, dataVersion: "1.1.0" }; };

describe("portrait paths", () => {
  it("accepts only <user>/<character>/<name>.webp, the shape the table checks", () => {
    expect(isPortraitPath(PATH)).toBe(true);
    for (const bad of [null, "", `${U}/${C}/x.webp`, `${U}/${C}/abcdefgh1234.png`, `${U}/abcdefgh1234.webp`, `${U}/${C}/../abcdefgh1234.webp`, `https://evil.example/${PATH}`, `${PATH}?x=1`, `${U}/${C}/ABCDEFGH1234.webp`]) expect(isPortraitPath(bad)).toBe(false);
  });
  it("a new path has a random 12-letter name and passes its own check; two are never alike", () => {
    const a = newPortraitPath(U, C), b = newPortraitPath(U, C);
    expect(isPortraitPath(a)).toBe(true);
    expect(a).not.toBe(b);
    expect(randomName(() => new Uint8Array(16).fill(251))).toMatch(/^[a-z0-9]{12}$/);
    expect(randomName(() => Uint8Array.from({ length: 16 }, (_, i) => (i < 8 ? 255 : i)))).toMatch(/^[a-z0-9]{12}$/); // bytes at 252 and over are thrown away
  });
  it("the public address is built only from a valid path", () => {
    expect(portraitUrl("https://x.supabase.co/", PATH)).toBe(`https://x.supabase.co/storage/v1/object/public/portraits/${PATH}`);
    expect(portraitUrl("https://x.supabase.co", "javascript:alert(1)")).toBeNull();
    expect(portraitUrl("https://x.supabase.co", `//evil/${PATH}`)).toBeNull();
  });
});

describe("what a push does about the picture", () => {
  const withP = { portrait: C }, none = { portrait: null };
  it("a picture the account does not hold is uploaded; one it holds is left alone", () => {
    expect(portraitAction(withP, undefined, true)).toBe("upload");
    expect(portraitAction(withP, { user: U, path: null }, true)).toBe("upload");
    expect(portraitAction(withP, { user: U, path: PATH }, true)).toBe("none");
  });
  it("a replaced picture (changed here since) is uploaded again", () => {
    expect(portraitAction(withP, { user: U, path: PATH, dirty: "1" }, true)).toBe("upload");
  });
  it("no picture in this browser: nothing to upload (the character still goes)", () => {
    expect(portraitAction(withP, undefined, false)).toBe("none");
    expect(portraitAction(withP, { user: U, path: PATH, dirty: "1" }, false)).toBe("none");
  });
  it("a removed picture removes the account's object; no picture and no object is nothing", () => {
    expect(portraitAction(none, { user: U, path: PATH }, false)).toBe("remove");
    expect(portraitAction(none, { user: U, path: null }, false)).toBe("none");
    expect(portraitAction(none, undefined, false)).toBe("none");
  });
});

describe("what a sign-in merge does about the picture", () => {
  it("a new or changed object is downloaded; the same one with a local copy is kept", () => {
    expect(portraitPull({ path: PATH, entry: undefined, hasBlob: false })).toBe("download");
    expect(portraitPull({ path: PATH, entry: { user: U, path: `${U}/${C}/zzzzzzzz9999.webp` }, hasBlob: true })).toBe("download");
    expect(portraitPull({ path: PATH, entry: { user: U, path: PATH }, hasBlob: false })).toBe("download"); // cleared browser data
    expect(portraitPull({ path: PATH, entry: { user: U, path: PATH }, hasBlob: true })).toBe("keep");
  });
  it("a change made here and not sent yet always wins", () => {
    expect(portraitPull({ path: PATH, entry: { user: U, path: `${U}/${C}/zzzzzzzz9999.webp`, dirty: "1" }, hasBlob: true })).toBe("keep");
    expect(portraitPull({ path: null, entry: { user: U, path: PATH, dirty: "1" }, hasBlob: true })).toBe("keep");
  });
  it("removed on another device: dropped here. A picture that only ever lived here is never dropped", () => {
    expect(portraitPull({ path: null, entry: { user: U, path: PATH }, hasBlob: true })).toBe("drop");
    expect(portraitPull({ path: null, entry: undefined, hasBlob: true })).toBe("keep");
    expect(portraitPull({ path: null, entry: { user: U, path: null }, hasBlob: true })).toBe("keep");
  });
});

describe("rows and the sync record", () => {
  it("the row names the object only when told to (left out: the column is not touched; null: it is cleared)", () => {
    const c = { ...marlowe(), id: C } as Character;
    expect("portrait_path" in toRow(c, U)).toBe(false);
    expect(toRow(c, U, PATH).portrait_path).toBe(PATH);
    expect(toRow(c, U, null).portrait_path).toBeNull();
  });
  it("the portrait record survives a round trip and a damaged entry is dropped", () => {
    const s = mem();
    updateMeta((m) => { m.portraits[C] = { user: U, path: PATH, dirty: "7" }; }, s);
    expect(readMeta(s).portraits[C]).toEqual({ user: U, path: PATH, dirty: "7" });
    s.setItem("dhb:sync:v1", JSON.stringify({ links: {}, deletes: {}, portraits: { a: { user: 3 }, b: { user: U, path: 5 }, c: { user: U, path: null } } }));
    expect(readMeta(s).portraits).toEqual({ c: { user: U, path: null } });
  });
  it("a sync record written by the live site (no portraits key) reads with none", () => {
    const s = mem(); s.setItem("dhb:sync:v1", JSON.stringify({ links: { a: { user: U, at: "x" } }, deletes: {} }));
    expect(readMeta(s)).toEqual({ links: { a: { user: U, at: "x" } }, deletes: {}, portraits: {} });
  });
});

describe("a schema 1 character saved by the live site", () => {
  it("upgrades on load to schema 2 with every field it had, and empty Look lines and no portrait", () => {
    const old = schema1(), c = upgrade(old)!;
    expect(c.schema).toBe(2);
    expect(c.portrait).toBeNull();
    expect(Object.values(c.look).every((v) => v === "")).toBe(true);
    for (const [k, v] of Object.entries(old)) if (k !== "schema") expect(c[k as keyof Character], k).toEqual(v);
  });
  it("goes back to the account as schema 2 with all of its old fields in `data`", () => {
    const old = schema1(), c = upgrade(old)!, row = toRow(c, U);
    expect(row.schema).toBe(2);
    for (const [k, v] of Object.entries(old)) if (k !== "schema") expect((row.data as unknown as Record<string, unknown>)[k], k).toEqual(v);
  });
  it("opens from a short link: the shared view upgrades it and carries the row's portrait path only when valid", async () => {
    const rpc = (portrait_path: unknown) => async () => ({ data: [{ data: schema1(), portrait_path, updated_at: "2026-12-28T00:00:00Z" }], error: null });
    const ok = await loadShared(rpc(PATH), "k3x9q2m7ta");
    expect(ok.kind === "ok" && ok.character.schema).toBe(2);
    expect(ok.kind === "ok" && ok.portraitPath).toBe(PATH);
    const bad = await loadShared(rpc("https://evil.example/x.webp"), "k3x9q2m7ta");
    expect(bad.kind === "ok" && bad.portraitPath).toBeNull();
    const none = await loadShared(rpc(null), "k3x9q2m7ta");
    expect(none.kind === "ok" && none.portraitPath).toBeNull();
  });
  it("schemas other than 1 and 2 are still refused (a row from a newer build is skipped, never rewritten)", () => {
    expect(upgrade({ ...schema1(), schema: 3 })).toBeNull();
    expect(upgrade({ ...schema1(), schema: 2 })?.schema).toBe(2);
  });
});
