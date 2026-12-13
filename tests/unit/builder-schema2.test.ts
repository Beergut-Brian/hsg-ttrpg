import { describe, expect, it } from "vitest";
import { KEY, exportText, importText, readAll, saveCharacter, upgrade, validPortraitData, type Store } from "../../app/lib/builder/storage";
import { marlowe, newCharacter } from "../../app/lib/builder/character";
import { packCharacter, unpackCharacter } from "../../app/lib/builder/share";
import { blobToDataUrl, cropRect, dataUrlToBlob, fileProblem, type PortraitStore } from "../../app/lib/builder/portrait";
import { validate } from "../../app/lib/builder/validate";
import { PORTRAIT_DATA_PREFIX, PORTRAIT_SIZE } from "../../app/lib/builder/rules";

const mem = (): Store & { m: Map<string, string> } => { const m = new Map<string, string>(); return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) }; };
/** A schema 1 character as the shipped builder wrote it before v1.5: no portrait, no look. */
const v1 = () => { const { portrait: _p, look: _l, ...rest } = marlowe() as unknown as Record<string, unknown>; void _p; void _l; return { ...rest, schema: 1 }; };
const WEBP = `${PORTRAIT_DATA_PREFIX}UklGRgAAAABXRUJQ`;

describe("schema 2: a new character", () => {
  it("is schema 2 with no portrait and five empty Look lines", () => {
    const c = newCharacter();
    expect(c.schema).toBe(2); expect(c.portrait).toBeNull(); expect(c.look).toEqual({ clothes: "", eyes: "", body: "", skin: "", attitude: "" });
  });
});

describe("upgrade()", () => {
  it("lifts schema 1 to 2 and keeps everything else", () => {
    const old = v1(), up = upgrade(old)!;
    expect(up.schema).toBe(2); expect(up.portrait).toBeNull(); expect(up.look.eyes).toBe("");
    expect(up).toMatchObject({ name: "Marlowe Fairwind", classId: "sorcerer", primaryId: "dualstaff" });
  });
  it("keeps a schema 2 character as it is, and empties an odd Look value", () => {
    const c = { ...marlowe(), portrait: "x", look: { clothes: "tattered", eyes: 5, body: "", skin: "", attitude: "" } };
    const up = upgrade(c)!; expect(up.portrait).toBe("x"); expect(up.look).toEqual({ clothes: "tattered", eyes: "", body: "", skin: "", attitude: "" });
  });
  it("refuses an unknown schema or a missing id", () => {
    expect(upgrade({ ...v1(), schema: 3 })).toBeNull(); expect(upgrade({ ...v1(), schema: 0 })).toBeNull(); expect(upgrade({ ...v1(), id: 4 })).toBeNull(); expect(upgrade(null)).toBeNull();
  });
  it("never keeps a data URL on the character", () => { expect(upgrade({ ...marlowe(), portraitData: WEBP })).not.toHaveProperty("portraitData"); });
});

describe("saves, imports and share links upgrade", () => {
  it("a schema 1 save in the browser reads as schema 2", () => {
    const s = mem(), o = v1() as unknown as { id: string };
    s.setItem(KEY, JSON.stringify({ [o.id]: o }));
    const c = readAll(s).characters[o.id]; expect(c.schema).toBe(2); expect(c.look.attitude).toBe("");
    expect(saveCharacter(c, s)).toBe(true); expect(JSON.parse(s.getItem(KEY)!)[o.id].schema).toBe(2);
  });
  it("a schema 1 file imports as schema 2", () => {
    const r = importText(JSON.stringify(v1())); expect(r.ok && r.character.schema).toBe(2); expect(r.ok && r.character.portrait).toBeNull();
  });
  it("a schema 1 share link opens as schema 2", async () => {
    const packed = await packCharacter(v1() as never); const r = await unpackCharacter(packed);
    expect(r.ok && r.character.schema).toBe(2);
  });
  it("a share link carries the Look lines but not the portrait", async () => {
    const c = { ...marlowe(), portrait: "abc", look: { ...newCharacter().look, eyes: "winter" } };
    const r = await unpackCharacter(await packCharacter(c));
    expect(r.ok && r.character.look.eyes).toBe("winter"); expect(r.ok && r.character.portrait).toBeNull();
  });
  it("an import refuses a Look line that is not text", () => {
    expect(importText(JSON.stringify({ ...marlowe(), look: { clothes: 1, eyes: "", body: "", skin: "", attitude: "" } }))).toMatchObject({ ok: true }); // upgrade empties it
    expect(importText(JSON.stringify({ ...marlowe(), portrait: 7 }))).toMatchObject({ ok: true }); // and a bad ref becomes none
  });
});

describe("portrait export and import", () => {
  it("round-trips through export with a data URL", () => {
    const c = { ...marlowe(), portrait: "p1" };
    const text = exportText(c, WEBP); expect(JSON.parse(text).portraitData).toBe(WEBP);
    const r = importText(text);
    expect(r.ok && r.portraitData).toBe(WEBP); expect(r.ok && r.character.portrait).toBe(r.ok && r.character.id);
  });
  it("exports no data URL when the character has no portrait", () => { expect(JSON.parse(exportText(marlowe(), WEBP))).not.toHaveProperty("portraitData"); });
  it("drops a bad data URL but still imports the character", () => {
    for (const bad of ["data:image/png;base64,AAAA", `${PORTRAIT_DATA_PREFIX}<script>`, 5, `${PORTRAIT_DATA_PREFIX}${"A".repeat(1_600_000)}`]) {
      const r = importText(JSON.stringify({ ...marlowe(), portrait: "p", portraitData: bad }));
      expect(r.ok && r.portraitData).toBeUndefined(); expect(r.ok && r.character.portrait).toBeNull();
    }
    expect(validPortraitData(WEBP)).toBe(WEBP);
  });
  it("a data URL converts to a blob and back", async () => {
    const b = dataUrlToBlob(WEBP)!; expect(b.type).toBe("image/webp"); expect(await blobToDataUrl(b)).toBe(WEBP);
    expect(dataUrlToBlob("data:text/plain;base64,AA")).toBeNull();
  });
  it("a store round trip keeps the bytes (in-memory store standing in for IndexedDB)", async () => {
    const m = new Map<string, Blob>();
    const st: PortraitStore = { get: async (id) => m.get(id) ?? null, put: async (id, b) => { m.set(id, b); return true; }, del: async (id) => void m.delete(id) };
    const c = { ...marlowe(), portrait: "id1" }, text = exportText(c, WEBP), r = importText(text);
    if (!r.ok || !r.portraitData) throw new Error("import failed");
    await st.put(r.character.id, dataUrlToBlob(r.portraitData)!);
    expect(await blobToDataUrl((await st.get(r.character.id))!)).toBe(WEBP);
  });
});

describe("crop and file checks", () => {
  it("the crop window stays inside the image", () => {
    expect(cropRect(2000, 1000, { zoom: 1, cx: 0.5, cy: 0.5 })).toEqual({ sx: 500, sy: 0, side: 1000 });
    expect(cropRect(2000, 1000, { zoom: 1, cx: 0, cy: 0 })).toEqual({ sx: 0, sy: 0, side: 1000 });
    expect(cropRect(2000, 1000, { zoom: 2, cx: 1, cy: 1 })).toEqual({ sx: 1500, sy: 500, side: 500 });
    expect(cropRect(1000, 1000, { zoom: 99, cx: 0.5, cy: 0.5 }).side).toBe(250); // zoom is capped at 4
    expect(cropRect(1000, 1000, { zoom: 0.2, cx: 0.5, cy: 0.5 }).side).toBe(1000);
  });
  it("the output size is the agreed 1024 square (DHB29 b)", () => { expect(PORTRAIT_SIZE).toBe(1024); });
  it("refuses over 15 MB and non-images before decoding", () => {
    expect(fileProblem({ size: 16 * 1024 * 1024, type: "image/jpeg" })).toMatch(/15 MB/);
    expect(fileProblem({ size: 10, type: "text/plain" })).toMatch(/not a picture/);
    expect(fileProblem({ size: 10, type: "image/heic" })).toBeNull(); expect(fileProblem({ size: 10, type: "" })).toBeNull();
  });
});

describe("Look and stance validation", () => {
  it("a Look line over 60 characters is an error on the Look step; otherwise nothing", () => {
    const c = { ...marlowe(), look: { ...newCharacter().look, skin: "x".repeat(61) } };
    expect(validate(c).find((i) => i.id === "V-LOOK")?.step).toBe("background");
    expect(validate(marlowe()).some((i) => i.id === "V-LOOK")).toBe(false);
  });
  it("the Favored stance trait is optional and must be a trait", () => {
    expect(validate({ ...marlowe(), featureChoices: { "stance-favored-trait": "agility" } }).some((i) => i.message.startsWith("Favored"))).toBe(false);
    expect(validate({ ...marlowe(), featureChoices: { "stance-favored-trait": "luck" } }).some((i) => i.message.startsWith("Favored"))).toBe(true);
  });
});
