import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { marlowe } from "../../app/lib/builder/character";
import { SLUG_LENGTH, createOrReuse, isSlug, loadShared, makeSlug, shareKind, shortUrl, turnOff, whyLong, type DbFail, type ShareRow, type ShareStore } from "../../app/lib/builder/shortlink";

/** A fake shares table with the live rules: slug check, unique slug, one live row per character, 100 rows per user, revoked rows count. */
function fake(opts: { rows?: ShareRow[]; failNext?: DbFail[]; cap?: number } = {}) {
  const rows: ShareRow[] = opts.rows ?? [];
  const calls: string[] = [];
  const fails = [...(opts.failNext ?? [])];
  const store: ShareStore = {
    async findLive(id) { calls.push("find"); return { row: rows.find((r) => r.character_id === id && !r.revoked_at) ?? null, error: null }; },
    async insert(slug, id) {
      calls.push(`insert:${slug}`);
      const f = fails.shift(); if (f) return f;
      if (!isSlug(slug)) return { code: "23514", message: "shares_slug_check" };
      if (rows.some((r) => r.slug === slug)) return { code: "23505", message: 'duplicate key value violates unique constraint "shares_pkey"' };
      if (rows.some((r) => r.character_id === id && !r.revoked_at)) return { code: "23505", message: 'duplicate key value violates unique constraint "shares_one_live_per_character"' };
      if (rows.length >= (opts.cap ?? 100)) return { code: "23514", message: "share link limit reached" };
      rows.push({ slug, character_id: id, created_at: "2026-12-12T00:00:00Z", revoked_at: null });
      return null;
    },
    async revoke(slug) { calls.push(`revoke:${slug}`); const r = rows.find((x) => x.slug === slug && !x.revoked_at); if (r) r.revoked_at = "2026-12-12T01:00:00Z"; return { done: !!r, error: null }; },
    async deleteRevoked(id) { calls.push(id ? `purge:${id}` : "purge:all"); for (let i = rows.length - 1; i >= 0; i--) if (rows[i].revoked_at && (!id || rows[i].character_id === id)) rows.splice(i, 1); return null; },
    async listLive() { return { rows: rows.filter((r) => !r.revoked_at), error: null }; },
  };
  return { store, rows, calls };
}
const seq = (...s: string[]) => { let i = 0; return () => s[Math.min(i++, s.length - 1)]; };

describe("slug", () => {
  it("is 10 characters of [a-z0-9]", () => {
    for (let i = 0; i < 500; i++) expect(makeSlug()).toMatch(/^[a-z0-9]{10}$/);
  });
  it("uses all 36 letters equally: bytes at 252 or above are thrown away, the rest map by remainder", () => {
    const bytes = (n: number) => Uint8Array.from({ length: n }, (_, i) => [255, 252, 251, 0, 35, 36, 71, 72, 1, 2, 3, 4, 5, 6, 7, 8][i % 16]);
    // 255 and 252 are skipped; 251 % 36 = 35 -> "9"; 0 -> "a"; 35 -> "9"; 36 -> "a"; ...
    expect(makeSlug(bytes).slice(0, 4)).toBe("9a9a");
    const all = new Set<string>();
    for (let b = 0; b < 252; b++) all.add(makeSlug(() => new Uint8Array(16).fill(b))[0]);
    expect(all.size).toBe(36);
  });
  it("keeps asking for bytes until it has 10 (many rejected)", () => {
    let n = 0;
    const slug = makeSlug((k) => Uint8Array.from({ length: k }, (_, i) => (n++ % 3 === 0 ? 7 : 255 - (i % 3))));
    expect(slug).toHaveLength(SLUG_LENGTH);
  });
  it("comes from crypto.getRandomValues, never Math.random", () => {
    const src = readFileSync("app/lib/builder/shortlink.ts", "utf8");
    expect(src).toContain("crypto.getRandomValues");
    expect(src).not.toMatch(/Math\.random/);
  });
  it("the validator accepts only 10 lowercase letters and digits", () => {
    expect(isSlug("k3x9q2m7ta")).toBe(true);
    for (const bad of ["", "k3x9q2m7t", "k3x9q2m7tab", "K3x9q2m7ta", "k3x9q2m7t-", "k3x9q2m7t ", "k3x9q2m7t%", "../etc/pa", "k3x9q2m7ta\n", null, undefined, 12, {}]) expect(isSlug(bad), String(bad)).toBe(false);
  });
  it("the short URL is origin + /builder/s/slug, about 55 characters", () => {
    const u = shortUrl("https://daggerheart.highsodiumgaming.com", "k3x9q2m7ta");
    expect(u).toBe("https://daggerheart.highsodiumgaming.com/builder/s/k3x9q2m7ta");
    expect(u.length).toBeLessThan(65);
  });
});

describe("create, reuse, turn off, share again", () => {
  it("makes a link, and the next Share link reuses it", async () => {
    const f = fake();
    const a = await createOrReuse(f.store, "c1", "u1", seq("aaaaaaaaaa"));
    expect(a).toEqual({ ok: true, slug: "aaaaaaaaaa", reused: false });
    const b = await createOrReuse(f.store, "c1", "u1", seq("bbbbbbbbbb"));
    expect(b).toEqual({ ok: true, slug: "aaaaaaaaaa", reused: true });
    expect(f.rows).toHaveLength(1);
  });
  it("another character gets its own link", async () => {
    const f = fake();
    await createOrReuse(f.store, "c1", "u1", seq("aaaaaaaaaa"));
    expect(await createOrReuse(f.store, "c2", "u1", seq("bbbbbbbbbb"))).toMatchObject({ slug: "bbbbbbbbbb", reused: false });
  });
  it("retries on a slug collision with a new slug", async () => {
    const f = fake({ rows: [{ slug: "aaaaaaaaaa", character_id: "other", created_at: "x", revoked_at: null }] });
    const r = await createOrReuse(f.store, "c1", "u1", seq("aaaaaaaaaa", "aaaaaaaaaa", "cccccccccc"));
    expect(r).toEqual({ ok: true, slug: "cccccccccc", reused: false });
    expect(f.calls.filter((c) => c.startsWith("insert"))).toHaveLength(3);
  });
  it("gives up after the retries with an error, not a loop", async () => {
    const f = fake({ rows: [{ slug: "aaaaaaaaaa", character_id: "other", created_at: "x", revoked_at: null }] });
    expect(await createOrReuse(f.store, "c1", "u1", seq("aaaaaaaaaa"), 4)).toEqual({ ok: false, reason: "error" });
    expect(f.calls.filter((c) => c.startsWith("insert"))).toHaveLength(4);
  });
  it("a second tab made the link first: that link is returned", async () => {
    const f = fake();
    const race: ShareStore = { ...f.store, async findLive(id) { const r = await f.store.findLive(id); if (f.calls.filter((c) => c === "find").length === 1) f.rows.push({ slug: "zzzzzzzzzz", character_id: id, created_at: "x", revoked_at: null }); return r; } };
    expect(await createOrReuse(race, "c1", "u1", seq("aaaaaaaaaa"))).toEqual({ ok: true, slug: "zzzzzzzzzz", reused: true });
  });
  it("turning off keeps the slug dead: the next Share link makes a NEW slug", async () => {
    const f = fake();
    const a = await createOrReuse(f.store, "c1", "u1", seq("aaaaaaaaaa"));
    expect(await turnOff(f.store, "aaaaaaaaaa")).toEqual({ ok: true, done: true });
    const b = await createOrReuse(f.store, "c1", "u1", seq("bbbbbbbbbb"));
    expect(a.ok && b.ok && a.slug !== b.slug && !b.reused).toBe(true);
    expect(f.rows.find((r) => r.slug === "aaaaaaaaaa")).toBeUndefined(); // the old row is deleted, so it cannot be seen as live again
    expect(f.rows.filter((r) => !r.revoked_at).map((r) => r.slug)).toEqual(["bbbbbbbbbb"]);
  });
  it("turning off twice, or an unknown slug, is not an error but changes nothing", async () => {
    const f = fake();
    await createOrReuse(f.store, "c1", "u1", seq("aaaaaaaaaa"));
    await turnOff(f.store, "aaaaaaaaaa");
    expect(await turnOff(f.store, "aaaaaaaaaa")).toEqual({ ok: true, done: false });
    expect(await turnOff(f.store, "qqqqqqqqqq")).toEqual({ ok: true, done: false });
  });
  it("a malformed slug never reaches the database on turn off", async () => {
    const f = fake();
    expect(await turnOff(f.store, "bad slug")).toEqual({ ok: false, done: false });
    expect(f.calls).toEqual([]);
  });
  it("the 100-row limit counts revoked rows: they are deleted for the character first, and all of them if the limit still bites", async () => {
    const old: ShareRow[] = Array.from({ length: 100 }, (_, i) => ({ slug: `x${String(i).padStart(9, "0")}`, character_id: `other${i}`, created_at: "x", revoked_at: "y" }));
    const f = fake({ rows: old });
    const r = await createOrReuse(f.store, "c1", "u1", seq("aaaaaaaaaa"));
    expect(r).toEqual({ ok: true, slug: "aaaaaaaaaa", reused: false });
    expect(f.calls).toContain("purge:c1");
    expect(f.calls).toContain("purge:all");
    expect(f.rows).toHaveLength(1);
  });
  it("100 live links: it says so (the caller falls back to the long link)", async () => {
    const live: ShareRow[] = Array.from({ length: 100 }, (_, i) => ({ slug: `x${String(i).padStart(9, "0")}`, character_id: `other${i}`, created_at: "x", revoked_at: null }));
    const f = fake({ rows: live });
    expect(await createOrReuse(f.store, "c1", "u1", seq("aaaaaaaaaa"))).toEqual({ ok: false, reason: "limit" });
    expect(whyLong.limit).toMatch(/100/);
  });
  it("maps a refused insert to 'denied' and other faults to 'error'", async () => {
    expect(await createOrReuse(fake({ failNext: [{ code: "42501", message: "rls" }] }).store, "c1", "u1", seq("aaaaaaaaaa"))).toEqual({ ok: false, reason: "denied" });
    expect(await createOrReuse(fake({ failNext: [{ code: "XX000", message: "boom" }] }).store, "c1", "u1", seq("aaaaaaaaaa"))).toEqual({ ok: false, reason: "error" });
    expect(await createOrReuse(fake({ failNext: [{ code: "network" }] }).store, "c1", "u1", seq("aaaaaaaaaa"))).toEqual({ ok: false, reason: "network" });
  });
  it("a failed look-up is reported, nothing is inserted", async () => {
    const f = fake();
    const down: ShareStore = { ...f.store, findLive: async () => ({ row: null, error: { code: "network" } }) };
    expect(await createOrReuse(down, "c1", "u1")).toEqual({ ok: false, reason: "network" });
    expect(f.calls).toEqual([]);
  });
});

describe("long or short", () => {
  it("only a signed-in player's own saved character with accounts on gets a short link", () => {
    expect(shareKind({ accountsOn: true, userId: "u1", mine: true })).toBe("short");
    expect(shareKind({ accountsOn: true, userId: null, mine: true })).toBe("long");
    expect(shareKind({ accountsOn: false, userId: "u1", mine: true })).toBe("long");
    expect(shareKind({ accountsOn: true, userId: "u1", mine: false })).toBe("long"); // a shared copy, or another account's character
  });
});

describe("the shared view loader", () => {
  const live = (data: unknown) => async () => ({ data: [{ data, portrait_path: null, updated_at: "2026-12-12T00:00:00Z" }], error: null });
  it("a live row becomes the character", async () => {
    const m = { ...marlowe(), name: "Live Marlowe" };
    const r = await loadShared(live(m), "k3x9q2m7ta");
    expect(r.kind === "ok" && r.character.name).toBe("Live Marlowe");
  });
  it("runs through the same import path as the #s= decoder: older data is upgraded", async () => {
    const old = { ...marlowe(), experiences: [{ text: "Royal Mage" }, { text: "Not On My Watch" }], connections: [{ q: "Why?", a: "Because" }] } as unknown;
    const r = await loadShared(live(old), "k3x9q2m7ta");
    expect(r.kind).toBe("ok");
    if (r.kind === "ok") { expect(r.character.experiences.map((e) => e.name)).toEqual(["Royal Mage", "Not On My Watch"]); expect(r.character.connections[0]).toMatchObject({ character: "", question: "Why?", answer: "Because" }); }
  });
  it("data of the wrong kind is 'bad', not a crash", async () => {
    expect((await loadShared(live({ schema: 9 }), "k3x9q2m7ta")).kind).toBe("bad");
    expect((await loadShared(live({ ...marlowe(), classId: "nonsense" }), "k3x9q2m7ta")).kind).toBe("bad");
  });
  it("no row (unknown, turned off, deleted) is 'off'", async () => {
    expect(await loadShared(async () => ({ data: [], error: null }), "k3x9q2m7ta")).toEqual({ kind: "off" });
    expect(await loadShared(async () => ({ data: null, error: null }), "k3x9q2m7ta")).toEqual({ kind: "off" });
  });
  it("a malformed slug never reaches the database", async () => {
    let asked = 0;
    const rpc = async () => { asked++; return { data: [], error: null }; };
    for (const s of ["", "short", "UPPERCASE1", "k3x9q2m7ta/..", "k3x9q2m7ta?x=1", "k3x9q2m7tab"]) expect(await loadShared(rpc, s)).toEqual({ kind: "off" });
    expect(asked).toBe(0);
  });
  it("a failure of the call is 'error' (not 'turned off')", async () => {
    expect(await loadShared(async () => ({ data: null, error: { code: "500" } }), "k3x9q2m7ta")).toEqual({ kind: "error" });
    expect(await loadShared(async () => { throw new Error("offline"); }, "k3x9q2m7ta")).toEqual({ kind: "error" });
  });
});
