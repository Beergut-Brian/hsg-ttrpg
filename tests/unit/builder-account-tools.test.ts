import { describe, expect, it } from "vitest";
import { marlowe } from "../../app/lib/builder/character";
import { CONFIRM, bearerOk, deleteAccount, keepalive, portraitObjects, sameOrigin, type AdminLike } from "../../app/lib/builder/accountServer";
import { buildBackup, fileNameFor } from "../../app/lib/builder/downloadAll";
import { importText } from "../../app/lib/builder/storage";
import { crc32, makeZip } from "../../app/lib/builder/zip";

const U = "11111111-1111-4111-8111-111111111111", C1 = "c0c0c0c0-0000-4000-8000-000000000001", C2 = "c0c0c0c0-0000-4000-8000-000000000002";

/** A reader for the ZIP the writer makes: finds the central directory and returns each file with its checked CRC. */
function unzip(z: Uint8Array): { name: string; data: Uint8Array }[] {
  const v = new DataView(z.buffer, z.byteOffset, z.byteLength);
  let e = z.length - 22; while (v.getUint32(e, true) !== 0x06054b50) e--;
  const n = v.getUint16(e + 10, true); let p = v.getUint32(e + 16, true);
  const out: { name: string; data: Uint8Array }[] = [];
  for (let i = 0; i < n; i++) {
    expect(v.getUint32(p, true)).toBe(0x02014b50);
    const crc = v.getUint32(p + 16, true), size = v.getUint32(p + 24, true), nl = v.getUint16(p + 28, true), off = v.getUint32(p + 42, true);
    const name = new TextDecoder().decode(z.subarray(p + 46, p + 46 + nl));
    expect(v.getUint32(off, true)).toBe(0x04034b50);
    const start = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true);
    const data = z.subarray(start, start + size);
    expect(crc32(data)).toBe(crc);
    out.push({ name, data }); p += 46 + nl;
  }
  return out;
}

describe("zip", () => {
  it("crc32 matches the known check value", () => { expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926); });
  it("writes files that read back by name and content, UTF-8 names included, and an empty zip is valid", () => {
    const files = [{ name: "a.dhchar.json", data: new TextEncoder().encode('{"a":1}') }, { name: "Zoë-b.dhchar.json", data: Uint8Array.from({ length: 70000 }, (_, i) => i % 251) }];
    const back = unzip(makeZip(files, new Date(2026, 11, 28, 10, 30, 12)));
    expect(back.map((f) => f.name)).toEqual(files.map((f) => f.name));
    back.forEach((f, i) => expect(Array.from(f.data)).toEqual(Array.from(files[i].data)));
    expect(unzip(makeZip([]))).toEqual([]);
  });
});

describe("download all", () => {
  const row = (id: string, name: string, extra = {}) => ({ id, data: { ...marlowe(), id, name, schema: 1, dataVersion: "1.1.0" }, portrait_path: null, deleted_at: null, ...extra });
  it("one importable file per live character; deleted and unreadable rows are left out and counted", async () => {
    const r = await buildBackup([row(C1, "Ash"), row(C2, "Ash"), row(C1.replace("1", "3"), "Gone", { deleted_at: "2026-12-01T00:00:00Z" }), { id: "x", data: { schema: 9 } }], async () => null, new Date(2026, 11, 28));
    expect(r.count).toBe(2);
    expect(r.skipped).toBe(1);
    const files = unzip(r.zip);
    expect(new Set(files.map((f) => f.name)).size).toBe(2); // two characters called Ash do not clash
    const back = importText(new TextDecoder().decode(files[0].data));
    expect(back.ok && back.character.name).toBe("Ash");
    expect(back.ok && back.character.schema).toBe(2); // a schema 1 row is upgraded in the file
  });
  it("a portrait rides along as a data URL the importer accepts; one that cannot be fetched is saved without it and named", async () => {
    const path = `${U}/${C1}/abcdefgh1234.webp`, bad = `${U}/${C2}/abcdefgh1234.webp`;
    const webp = new Blob([Uint8Array.from([82, 73, 70, 70, 1, 2, 3, 4])], { type: "image/webp" });
    const r = await buildBackup([row(C1, "With", { portrait_path: path }), row(C2, "Without", { portrait_path: bad })], async (p) => (p === path ? webp : null));
    expect(r.missing).toEqual(["Without"]);
    const [a, b] = unzip(r.zip).map((f) => importText(new TextDecoder().decode(f.data)));
    expect(a.ok && a.portraitData?.startsWith("data:image/webp;base64,")).toBe(true);
    expect(a.ok && a.character.portrait).toBe(C1);
    expect(b.ok && b.portraitData).toBeUndefined();
    expect(b.ok && b.character.portrait).toBeNull();
  });
  it("file names are safe", () => { expect(fileNameFor({ name: "../../Évil/Name ", id: C1 })).toMatch(/^[\w-]+\.dhchar\.json$/); expect(fileNameFor({ name: "", id: C1 })).toBe("character-c0c0c0c0.dhchar.json"); });
});

function fake(opts: { tree?: Record<string, { name: string }[]>; listFails?: boolean; removeFails?: boolean; userFails?: boolean; rpcFails?: boolean } = {}) {
  const calls: string[] = [];
  const admin: AdminLike = {
    storage: { from: () => ({
      list: async (p) => (opts.listFails ? { data: null, error: { message: "x" } } : { data: opts.tree?.[p] ?? [], error: null }),
      remove: async (paths) => { calls.push("remove:" + paths.join(",")); return { error: opts.removeFails ? { message: "x" } : null }; },
    }) },
    auth: { admin: { deleteUser: async (id) => { calls.push("user:" + id); return { error: opts.userFails ? { message: "x" } : null }; } } },
    rpc: async (fn) => { calls.push("rpc:" + fn); return { error: opts.rpcFails ? { message: "x" } : null }; },
  };
  return { admin, calls };
}

describe("delete account", () => {
  const tree = { [U]: [{ name: C1 }, { name: C2 }], [`${U}/${C1}`]: [{ name: "aaaaaaaa1111.webp" }], [`${U}/${C2}`]: [{ name: "bbbbbbbb2222.webp" }, { name: "cccccccc3333.webp" }] };
  it("lists every portrait object of the user", async () => {
    expect(await portraitObjects(fake({ tree }).admin, U)).toEqual([`${U}/${C1}/aaaaaaaa1111.webp`, `${U}/${C2}/bbbbbbbb2222.webp`, `${U}/${C2}/cccccccc3333.webp`]);
  });
  it("removes the pictures first, then the sign-in", async () => {
    const f = fake({ tree });
    expect(await deleteAccount(f.admin, U)).toEqual({ ok: true, removed: 3 });
    expect(f.calls).toEqual([`remove:${U}/${C1}/aaaaaaaa1111.webp,${U}/${C2}/bbbbbbbb2222.webp,${U}/${C2}/cccccccc3333.webp`, `user:${U}`]);
  });
  it("an account with no pictures still goes", async () => { const f = fake(); expect(await deleteAccount(f.admin, U)).toEqual({ ok: true, removed: 0 }); expect(f.calls).toEqual([`user:${U}`]); });
  it("if the pictures cannot be listed or removed, the sign-in is NOT deleted (so it can be tried again)", async () => {
    const a = fake({ tree, listFails: true }); expect(await deleteAccount(a.admin, U)).toEqual({ ok: false, step: "storage" }); expect(a.calls).toEqual([]);
    const b = fake({ tree, removeFails: true }); expect(await deleteAccount(b.admin, U)).toEqual({ ok: false, step: "storage" }); expect(b.calls.some((c) => c.startsWith("user:"))).toBe(false);
  });
  it("a sign-in that will not delete is reported", async () => { expect(await deleteAccount(fake({ tree, userFails: true }).admin, U)).toEqual({ ok: false, step: "user" }); });
  it("a user id that is not a UUID never reaches storage", async () => { const f = fake({ tree }); expect(await deleteAccount(f.admin, "../x")).toEqual({ ok: false, step: "storage" }); expect(f.calls).toEqual([]); });
  it("the confirmation words are fixed", () => { expect(CONFIRM).toBe("delete my account"); });
});

describe("keepalive and request checks", () => {
  it("one rpc call; a failure is false, never a throw", async () => {
    const f = fake(); expect(await keepalive(f.admin)).toBe(true); expect(f.calls).toEqual(["rpc:keepalive_ping"]);
    expect(await keepalive(fake({ rpcFails: true }).admin)).toBe(false);
    expect(await keepalive({ ...fake().admin, rpc: () => { throw new Error("down"); } })).toBe(false);
  });
  it("the cron bearer is checked in full; no secret set (or a short one) lets no one in", () => {
    const s = "0123456789abcdef-secret";
    expect(bearerOk(`Bearer ${s}`, s)).toBe(true);
    for (const h of [null, "", s, `Bearer ${s}x`, `bearer ${s}`, `Bearer ${s.slice(1)}`]) expect(bearerOk(h, s)).toBe(false);
    expect(bearerOk("Bearer ", "")).toBe(false); expect(bearerOk("Bearer short", "short")).toBe(false); expect(bearerOk("Bearer x", undefined)).toBe(false);
  });
  it("a delete must come from this site", () => {
    expect(sameOrigin("https://daggerheart.highsodiumgaming.com", "daggerheart.highsodiumgaming.com")).toBe(true);
    expect(sameOrigin("https://evil.example", "daggerheart.highsodiumgaming.com")).toBe(false);
    expect(sameOrigin("not a url", "x.example")).toBe(false);
    expect(sameOrigin(null, "x.example")).toBe(true);
  });
});
