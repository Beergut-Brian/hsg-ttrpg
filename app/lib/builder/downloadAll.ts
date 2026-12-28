/** "Download all my characters": the account's characters as .dhchar.json files in one ZIP, portraits included (the same file the sheet's Export file makes). */
import { blobToDataUrl } from "./portrait";
import { isPortraitPath } from "./portraitSync";
import { exportText, upgrade } from "./storage";
import type { Character } from "./types";
import { makeZip, type ZipFile } from "./zip";

export type AccountRow = { id: string; data: unknown; portrait_path?: string | null; deleted_at?: string | null };

const slug = (s: string) => (s.trim().replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase() || "character").slice(0, 60);
/** One file name per character: the name, then the start of the id so two characters of one name never clash. */
export const fileNameFor = (c: Pick<Character, "name" | "id">) => `${slug(c.name)}-${c.id.replace(/[^a-z0-9]/gi, "").slice(0, 8).toLowerCase()}.dhchar.json`;

/** The files for rows already read from the account. `fetchPortrait` returns the picture of a path, or null when it cannot be had (that character is saved without it and counted in `missing`). */
export async function backupFiles(rows: AccountRow[], fetchPortrait: (path: string) => Promise<Blob | null>): Promise<{ files: ZipFile[]; missing: string[]; skipped: number }> {
  const files: ZipFile[] = [], missing: string[] = [], used = new Set<string>();
  let skipped = 0;
  for (const r of rows) {
    if (r.deleted_at) continue;
    const c = upgrade(r.data);
    if (!c || c.id !== r.id) { skipped++; continue; }
    let dataUrl: string | null = null;
    if (isPortraitPath(r.portrait_path)) {
      const blob = await fetchPortrait(r.portrait_path);
      if (blob) dataUrl = await blobToDataUrl(blob); else missing.push(c.name || "Unnamed character");
    }
    const withPic: Character = { ...c, portrait: dataUrl ? c.id : null };
    let name = fileNameFor(c);
    for (let n = 2; used.has(name); n++) name = fileNameFor(c).replace(/\.dhchar\.json$/, `-${n}.dhchar.json`); // never two files of one name in the zip
    used.add(name);
    files.push({ name, data: new TextEncoder().encode(exportText(withPic, dataUrl)) });
  }
  return { files, missing, skipped };
}

export const buildBackup = async (rows: AccountRow[], fetchPortrait: (path: string) => Promise<Blob | null>, when?: Date) => {
  const r = await backupFiles(rows, fetchPortrait);
  return { ...r, zip: makeZip(r.files, when), count: r.files.length };
};

export const zipName = (d: Date = new Date()) => `daggerheart-characters-${d.toISOString().slice(0, 10)}.zip`;
