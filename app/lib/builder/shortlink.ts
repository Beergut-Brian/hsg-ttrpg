/**
 * Short share links, the logic with no React and no browser state: the slug, the rules for creating, reusing and turning off a
 * link, and loading a shared character by slug. Supabase sits behind `ShareStore`; the adapter at the bottom is the only
 * code that knows the table. public.shares: one live row per character, 100 rows per user (revoked rows count),
 * insert slug / character_id / user_id, update revoked_at only (supabase/migrations/0001_builder_accounts.sql).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { isPortraitPath } from "./portraitSync";
import { importText } from "./storage";
import type { Character } from "./types";

export const SLUG_LENGTH = 10;
const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
/** The largest multiple of 36 that fits in a byte: bytes at or above it are thrown away, so every letter is equally likely. */
const LIMIT = 252;

export type RandomBytes = (n: number) => Uint8Array;
const cryptoBytes: RandomBytes = (n) => crypto.getRandomValues(new Uint8Array(n));

/** A random 10-character [a-z0-9] slug from the browser's CSPRNG, by rejection sampling (no modulo bias). */
export function makeSlug(bytes: RandomBytes = cryptoBytes): string {
  let out = "";
  while (out.length < SLUG_LENGTH) {
    for (const b of bytes(16)) {
      if (b >= LIMIT) continue;
      out += ALPHABET[b % ALPHABET.length];
      if (out.length === SLUG_LENGTH) break;
    }
  }
  return out;
}

/** Only a string of this shape is ever sent to the database. */
export const isSlug = (s: unknown): s is string => typeof s === "string" && /^[a-z0-9]{10}$/.test(s);
export const shortPath = (slug: string) => `/builder/s/${slug}`;
export const shortUrl = (origin: string, slug: string) => `${origin}${shortPath(slug)}`;

export type ShareRow = { slug: string; character_id: string; created_at: string; revoked_at: string | null };
export type DbFail = { code?: string; message?: string } | null;

/** The shares table, as the rules below need it. */
export interface ShareStore {
  findLive(characterId: string): Promise<{ row: ShareRow | null; error: DbFail }>;
  insert(slug: string, characterId: string, userId: string): Promise<DbFail>;
  /** Sets revoked_at on a live row of the signed-in user; `done` is false when there was no such live row. */
  revoke(slug: string): Promise<{ done: boolean; error: DbFail }>;
  /** Deletes the signed-in user's own revoked rows (of one character, or all). */
  deleteRevoked(characterId?: string): Promise<DbFail>;
  listLive(): Promise<{ rows: ShareRow[]; error: DbFail }>;
}

export type Failure = "limit" | "denied" | "network" | "error";
export type Made = { ok: true; slug: string; reused: boolean } | { ok: false; reason: Failure };

const text = (e: DbFail) => `${e?.message ?? ""}`;
const isOneLive = (e: DbFail) => e?.code === "23505" && text(e).includes("shares_one_live_per_character");
const isSlugClash = (e: DbFail) => e?.code === "23505" && !isOneLive(e);
const isLimit = (e: DbFail) => text(e).includes("share link limit");
const reasonOf = (e: DbFail): Failure => isLimit(e) ? "limit" : e?.code === "network" ? "network" : e?.code === "42501" || e?.code === "401" || e?.code === "PGRST301" ? "denied" : "error";

/**
 * The live link of a character, made if there is none. A link that was turned off is never brought back: a new slug is made,
 * and the character's revoked rows are deleted first so they do not use up the 100-row limit (they only ever answer "turned off"
 * and a deleted row answers the same). If the limit is hit anyway, all the player's revoked rows go and the insert is tried once more.
 */
export async function createOrReuse(db: ShareStore, characterId: string, userId: string, gen: () => string = makeSlug, tries = 6): Promise<Made> {
  const found = await db.findLive(characterId);
  if (found.error) return { ok: false, reason: reasonOf(found.error) };
  if (found.row) return { ok: true, slug: found.row.slug, reused: true };
  const cleared = await db.deleteRevoked(characterId);
  if (cleared?.code === "network") return { ok: false, reason: "network" };
  let purged = false;
  for (let i = 0; i < tries; i++) {
    const slug = gen();
    const err = await db.insert(slug, characterId, userId);
    if (!err) return { ok: true, slug, reused: false };
    if (isOneLive(err)) { // another tab made the link a moment ago
      const again = await db.findLive(characterId);
      if (again.row) return { ok: true, slug: again.row.slug, reused: true };
      continue;
    }
    if (isSlugClash(err)) continue; // a 10-character slug that already exists: try another
    if (isLimit(err) && !purged) { purged = true; const p = await db.deleteRevoked(); if (p?.code === "network") return { ok: false, reason: "network" }; i--; continue; }
    return { ok: false, reason: reasonOf(err) };
  }
  return { ok: false, reason: "error" };
}

/** Turns a link off. Turning off a link that is already off (or not yours) is not an error; `done` says whether a live link was changed. */
export async function turnOff(db: ShareStore, slug: string): Promise<{ ok: boolean; done: boolean }> {
  if (!isSlug(slug)) return { ok: false, done: false };
  const r = await db.revoke(slug);
  return { ok: !r.error, done: r.done };
}

/** One line for the player when the short link could not be made and the long link was copied. */
export const whyLong: Record<Failure | "unsynced", string> = {
  unsynced: "This character could not be saved to your account just now, so the long link was copied.",
  limit: "You have 100 short links already, so the long link was copied. Turn some off under My links.",
  denied: "Your account would not make a short link, so the long link was copied.",
  network: "Your account could not be reached, so the long link was copied.",
  error: "A short link could not be made, so the long link was copied.",
};

/** Which kind of Share link a sheet gives. Only a signed-in player's own saved character gets a short link. */
export function shareKind(a: { accountsOn: boolean; userId: string | null; mine: boolean }): "short" | "long" {
  return a.accountsOn && !!a.userId && a.mine ? "short" : "long";
}

export type Shared = { kind: "ok"; character: Character; portraitPath: string | null } | { kind: "off" } | { kind: "bad"; error: string } | { kind: "error" };
export type SharedRpc = (slug: string) => Promise<{ data: unknown; error: DbFail }>;

/**
 * The shared view's data: get_shared_character(p_slug), then the same import path the #s= decoder uses (upgrade, fill gaps, check ids).
 * A slug of the wrong shape never reaches the database. Unknown, turned off and deleted all answer "off" (the function returns no row).
 */
export async function loadShared(rpc: SharedRpc, slug: string): Promise<Shared> {
  if (!isSlug(slug)) return { kind: "off" };
  let res: Awaited<ReturnType<SharedRpc>>;
  try { res = await rpc(slug); } catch { return { kind: "error" }; }
  if (res.error) return { kind: "error" };
  const row = Array.isArray(res.data) ? res.data[0] : res.data;
  if (!row || typeof row !== "object" || !("data" in row) || !row.data) return { kind: "off" };
  const r = importText(JSON.stringify((row as { data: unknown }).data));
  return r.ok ? { kind: "ok", character: r.character, portraitPath: isPortraitPath((row as { portrait_path?: unknown }).portrait_path) ? (row as { portrait_path: string }).portrait_path : null } : { kind: "bad", error: r.error };
}

// ---- the Supabase adapter (the one place that knows the table)
const COLS = "slug, character_id, created_at, revoked_at";
const fail = (e: unknown): DbFail => (e && typeof e === "object" && "message" in e ? (e as DbFail) : { code: "network", message: "network" });

export function supabaseShareStore(client: SupabaseClient): ShareStore {
  const guard = async <T>(run: () => PromiseLike<T>, dflt: (e: DbFail) => T): Promise<T> => { try { return await run(); } catch { return dflt({ code: "network" }); } };
  return {
    findLive: (id) => guard(async () => {
      const { data, error } = await client.from("shares").select(COLS).eq("character_id", id).is("revoked_at", null).limit(1);
      return { row: error ? null : ((data as ShareRow[] | null)?.[0] ?? null), error: error ? fail(error) : null };
    }, (e) => ({ row: null, error: e })),
    insert: (slug, characterId, userId) => guard(async () => {
      const { error } = await client.from("shares").insert({ slug, character_id: characterId, user_id: userId });
      return error ? fail(error) : null;
    }, (e) => e),
    revoke: (slug) => guard(async () => {
      const { data, error } = await client.from("shares").update({ revoked_at: new Date().toISOString() }).eq("slug", slug).is("revoked_at", null).select("slug");
      return { done: !error && Array.isArray(data) && data.length > 0, error: error ? fail(error) : null };
    }, (e) => ({ done: false, error: e })),
    deleteRevoked: (id) => guard(async () => {
      let q = client.from("shares").delete().not("revoked_at", "is", null);
      if (id) q = q.eq("character_id", id);
      const { error } = await q;
      return error ? fail(error) : null;
    }, (e) => e),
    listLive: () => guard(async () => {
      const { data, error } = await client.from("shares").select(COLS).is("revoked_at", null).order("created_at", { ascending: false });
      return { rows: error ? [] : ((data as ShareRow[] | null) ?? []), error: error ? fail(error) : null };
    }, (e) => ({ rows: [], error: e })),
  };
}
