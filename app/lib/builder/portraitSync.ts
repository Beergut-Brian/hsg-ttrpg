/**
 * Portraits in the account, the rules with no React and no network. One Storage object per character in the public `portraits`
 * bucket, named <user_id>/<character_id>/<random>.webp (a new name on every change; the old object is deleted), with the name
 * kept on characters.portrait_path. The picture itself stays in this browser's IndexedDB as before (portrait.ts).
 * Which object the account holds for each character lives beside the sync links (dhb:sync:v1, `portraits`).
 */
import type { Character } from "./types";

export const PORTRAIT_BUCKET = "portraits";
/** Same as the check on characters.portrait_path in 0001_builder_accounts.sql. */
const PATH = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[a-z0-9]{8,32}\.webp$/;
export const isPortraitPath = (p: unknown): p is string => typeof p === "string" && PATH.test(p);

const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
export const randomName = (bytes: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string => {
  let s = ""; while (s.length < 12) for (const b of bytes(16)) { if (b < 252) s += ALPHABET[b % 36]; if (s.length === 12) break; }
  return s;
};
export const newPortraitPath = (userId: string, characterId: string, name: string = randomName()) => `${userId}/${characterId}/${name}.webp`;

/** The public address of a stored portrait. Anything that is not one of our own paths gives null (a row is data, not an address). */
export const portraitUrl = (base: string, path: unknown): string | null => isPortraitPath(path) ? `${base.replace(/\/+$/, "")}/storage/v1/object/public/${PORTRAIT_BUCKET}/${path}` : null;

/** What the account holds for one character: `path` is its object (null: none), `dirty` is set when the picture was changed here since. */
export type PortraitEntry = { user: string; path: string | null; dirty?: string };

export type PortraitAction = "upload" | "remove" | "none";
/** What the next push does about the picture. `hasBlob`: this browser has the picture. A character with no picture and no object needs nothing. */
export function portraitAction(c: Pick<Character, "portrait">, entry: PortraitEntry | undefined, hasBlob: boolean): PortraitAction {
  if (c.portrait) return hasBlob && (!entry?.path || !!entry.dirty) ? "upload" : "none";
  return entry?.path ? "remove" : "none";
}

export type PortraitPull = "download" | "drop" | "keep";
/**
 * After the account list is merged: what to do about the picture of one character that now matches the account's row.
 * `path` is the row's object; `hasBlob` whether this browser has a picture for it.
 */
export function portraitPull(a: { path: string | null; entry: PortraitEntry | undefined; hasBlob: boolean }): PortraitPull {
  if (a.entry?.dirty) return "keep"; // changed here and not sent yet: it wins and goes up on the next push
  if (a.path) return a.entry?.path === a.path && a.hasBlob ? "keep" : "download";
  return a.entry?.path ? "drop" : "keep"; // the account had one and now has none: another device removed it (a picture that only ever lived here stays)
}
