"use client";
/** Short links in the browser: the part of shortlink.ts that touches the session and the account. Signed out or accounts off: nothing here runs. */
import { anonClient } from "../supabase/anon";
import { browserClient } from "../supabase/client";
import { loadShared, shortUrl, supabaseShareStore, createOrReuse, turnOff, whyLong, type Shared, type ShareRow } from "./shortlink";
import { syncNow } from "./syncRuntime";
import type { Character } from "./types";

export type ShortResult = { kind: "short"; slug: string; url: string } | { kind: "long"; why: string };

/** Share link for a signed-in player's own character: the account gets the current version first, then the link is made or reused. */
export async function shareShortLink(c: Character, userId: string, origin: string): Promise<ShortResult> {
  const client = browserClient();
  if (!client) return { kind: "long", why: whyLong.error };
  if (!(await syncNow(c.id))) return { kind: "long", why: whyLong.unsynced };
  const r = await createOrReuse(supabaseShareStore(client), c.id, userId);
  return r.ok ? { kind: "short", slug: r.slug, url: shortUrl(origin, r.slug) } : { kind: "long", why: whyLong[r.reason] };
}

/** The character's live short link, if any (null when none or the account cannot be reached). */
export async function liveLinkFor(characterId: string): Promise<string | null> {
  const client = browserClient();
  if (!client) return null;
  return (await supabaseShareStore(client).findLive(characterId)).row?.slug ?? null;
}

export async function turnOffLink(slug: string): Promise<boolean> {
  const client = browserClient();
  return client ? (await turnOff(supabaseShareStore(client), slug)).ok : false;
}

export async function myLinks(): Promise<{ ok: true; links: (ShareRow & { name: string })[] } | { ok: false }> {
  const client = browserClient();
  if (!client) return { ok: false };
  const { rows, error } = await supabaseShareStore(client).listLive();
  if (error) return { ok: false };
  const names = new Map<string, string>();
  if (rows.length) {
    try {
      const { data } = await client.from("characters").select("id, name").in("id", rows.map((r) => r.character_id));
      for (const r of (data ?? []) as { id: string; name: string }[]) names.set(r.id, r.name);
    } catch { /* names are a nicety */ }
  }
  return { ok: true, links: rows.map((r) => ({ ...r, name: names.get(r.character_id)?.trim() || "Unnamed character" })) };
}

/** The shared view's data, read as anyone (no session needed). */
export async function loadSharedBySlug(slug: string): Promise<Shared> {
  const client = anonClient();
  if (!client) return { kind: "error" };
  return loadShared(async (p_slug) => { const { data, error } = await client.rpc("get_shared_character", { p_slug }); return { data, error }; }, slug);
}
