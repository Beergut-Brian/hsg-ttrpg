"use client";
/**
 * Character sync in the browser: the part of sync.ts that talks to Supabase. Signed out it does nothing at all.
 * Saves reach localStorage first (storage.ts); this module then sends them to public.characters about 2 s after the last change.
 */
import { useSyncExternalStore } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { browserClient } from "../supabase/client";
import { supabaseSettings } from "../supabase/env";
import { newId } from "./character";
import { hooks, loadCharacter, readAll, upgrade, writeAll } from "./storage";
import { idbStore } from "./portrait";
import { PORTRAIT_BUCKET, newPortraitPath, portraitAction, portraitPull, portraitUrl, isPortraitPath } from "./portraitSync";
import { offerable, planMerge, readMeta, standing, toRow, updateMeta, type Remote } from "./sync";
import type { Character } from "./types";

export const PUSH_DELAY_MS = 2000;

export type SyncState = {
  /** The signed-in account, or null (signed out, or accounts are off). */
  userId: string | null;
  /** The account list has been merged with this browser's list. */
  ready: boolean;
  /** The sign-in has been read (so a null userId now means signed out, not "not known yet"). */
  checked: boolean;
  /** The account could not be reached on load. */
  offline: boolean;
  /** "Save to my account" is running. */
  busy: boolean;
  /** Characters whose last upload failed: they stay in this browser and show "Try again". */
  failed: ReadonlySet<string>;
  /** Characters whose portrait could not be sent: the picture stays in this browser and is tried again. */
  portraitFailed: ReadonlySet<string>;
  /** Changes whenever sync changed this browser's characters, so screens re-read them. */
  version: number;
  /** A line for the player after the button ran. */
  note: string | null;
};
const FIRST: SyncState = { userId: null, checked: false, ready: false, offline: false, busy: false, failed: new Set(), portraitFailed: new Set(), version: 0, note: null };
let state: SyncState = FIRST;
const listeners = new Set<() => void>();
const set = (f: Partial<SyncState>) => { state = { ...state, ...f }; listeners.forEach((l) => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => void listeners.delete(l); };
export const useSync = (): SyncState => useSyncExternalStore(subscribe, () => state, () => FIRST);

let client: SupabaseClient | null = null;
let started = false;
let loaded: Promise<void> = Promise.resolve();
const timers = new Map<string, ReturnType<typeof setTimeout>>();
const chain = new Map<string, Promise<unknown>>();
const bump = () => set({ version: state.version + 1 });
const markPortraitFailed = (id: string, bad: boolean) => { if (state.portraitFailed.has(id) === bad) return; const f = new Set(state.portraitFailed); if (bad) f.add(id); else f.delete(id); set({ portraitFailed: f }); };
const markFailed = (id: string, bad: boolean) => { const f = new Set(state.failed); if (bad) f.add(id); else f.delete(id); set({ failed: f }); };

/** Runs one id's network calls one after another, so an older upload cannot land after a newer one. */
function serial<T>(id: string, f: () => Promise<T>): Promise<T> {
  const next = (chain.get(id) ?? Promise.resolve()).then(f, f);
  chain.set(id, next);
  return next;
}

type Fail = { code?: string };
/** The account refuses an id that belongs to someone else (row-level security or a key clash). */
const idTaken = (e: Fail | null) => !!e && (e.code === "42501" || e.code === "23505");

async function upsert(c: Character, userId: string, portraitPath?: string | null): Promise<Fail | null> {
  try { const { error } = await client!.from("characters").upsert(toRow(c, userId, portraitPath), { onConflict: "id" }); return error; } catch { return {}; } // a thrown error is a network failure
}

// ---- portraits: one object per character in the public bucket; the row names it (characters.portrait_path)
async function uploadObject(path: string, blob: Blob): Promise<boolean> {
  try { const { error } = await client!.storage.from(PORTRAIT_BUCKET).upload(path, blob, { contentType: "image/webp", cacheControl: "31536000", upsert: false }); return !error; } catch { return false; }
}
async function removeObject(path: string | null | undefined): Promise<void> {
  if (!path) return;
  try { await client!.storage.from(PORTRAIT_BUCKET).remove([path]); } catch { /* an old object left behind is harmless */ }
}
const MAX_OBJECT = 1_572_864;
async function downloadObject(path: string): Promise<Blob | null> {
  const s = supabaseSettings(), u = s ? portraitUrl(s.url, path) : null;
  if (!u) return null;
  try { const r = await fetch(u); if (!r.ok) return null; const b = await r.blob(); return b.size > 0 && b.size <= MAX_OBJECT && b.type === "image/webp" ? b : null; } catch { return null; }
}

/** The portrait of one character was added, replaced or removed in this browser. Works signed out too: the next push to an account sends the change. */
export function portraitEdited(id: string): void {
  updateMeta((m) => { const e = m.portraits[id]; if (e) e.dirty = `${Date.now()}-${Math.random()}`; });
}

/** Sends one browser character to the account and records the link. Only characters already linked to this account go through here. */
function pushNow(id: string): Promise<boolean> {
  const userId = state.userId;
  return serial(id, async () => {
    if (!client || !userId || state.userId !== userId) return false;
    const c = loadCharacter(id); if (!c) return true;
    // the picture first: the row names the new object only once it is stored
    const before = readMeta().portraits[id], entry = before?.user === userId ? before : undefined;
    const blob = c.portrait ? await idbStore.get(id) : null;
    const act = portraitAction(c, entry, !!blob);
    let pp: string | null | undefined, made: string | null = null;
    if (act === "upload") {
      const path = newPortraitPath(userId, id);
      if (await uploadObject(path, blob!)) { pp = made = path; markPortraitFailed(id, false); } else markPortraitFailed(id, true); // the local picture stays; the character itself still goes
    } else if (act === "remove") { pp = null; markPortraitFailed(id, false); } else if (c.portrait) markPortraitFailed(id, false);
    const err = await upsert(c, userId, pp);
    if (state.userId !== userId) return false;
    if (err) { if (made) await removeObject(made); markFailed(id, true); return false; }
    updateMeta((m) => {
      m.links[id] = { user: userId, at: c.updated };
      if (pp !== undefined) { const cur = m.portraits[id]; m.portraits[id] = { user: userId, path: pp, ...(cur?.dirty && cur.dirty !== entry?.dirty ? { dirty: cur.dirty } : {}) }; }
    });
    if (pp !== undefined) await removeObject(entry?.path);
    markFailed(id, false);
    return true;
  });
}

function schedule(id: string) {
  clearTimeout(timers.get(id));
  timers.set(id, setTimeout(() => { timers.delete(id); void loaded.then(() => pushNow(id)); }, PUSH_DELAY_MS));
}

async function softDelete(id: string, userId: string): Promise<void> {
  if (!client || state.userId !== userId) return;
  clearTimeout(timers.get(id)); timers.delete(id);
  await serial(id, async () => {
    try {
      const { error } = await client!.from("characters").update({ deleted_at: new Date().toISOString() }).eq("id", id).eq("user_id", userId);
      if (!error) updateMeta((m) => { if (m.deletes[id] === userId) delete m.deletes[id]; });
    } catch { /* stays recorded; tried again on the next load */ }
  });
}

/** Account list in, merged with this browser's list. Never uploads a browser-only character. */
async function mergeOnLoad(userId: string): Promise<void> {
  if (!client) return;
  let rows: unknown[] | null = null;
  try {
    const { data, error } = await client.from("characters").select("id, client_updated, deleted_at, data, portrait_path");
    if (!error && Array.isArray(data)) rows = data;
  } catch { /* offline */ }
  if (state.userId !== userId) return;
  if (!rows) { set({ ready: true, offline: true }); return; }
  const remote: Remote[] = [];
  for (const r of rows as { id: string; client_updated: string; deleted_at: string | null; data: unknown; portrait_path?: string | null }[]) {
    const ch = upgrade(r.data);
    const path = isPortraitPath(r.portrait_path) ? r.portrait_path : null; // the row, not the text inside it, says whether the account holds a picture
    if (ch && ch.id === r.id) remote.push({ id: r.id, client_updated: r.client_updated, deleted: !!r.deleted_at, character: { ...ch, portrait: path ? ch.id : null }, portrait_path: path });
  }
  const local = readAll();
  if (local.corrupt) { set({ ready: true }); return; } // a blob we could not read is never overwritten
  const meta = readMeta();
  const plan = planMerge({ local: local.characters, remote, meta, userId, newId });

  const chars = { ...local.characters };
  const links = { ...meta.links }, deletes = { ...meta.deletes };
  for (const p of plan.pull) {
    const now = chars[p.character.id];
    if ((p.base === null ? now : now?.updated !== p.base)) continue; // changed in this browser while we were asking: left for the next load
    chars[p.character.id] = p.character; links[p.character.id] = { user: userId, at: p.character.updated };
  }
  for (const id of plan.removeLocal) { delete chars[id]; delete links[id]; }
  for (const id of plan.relink) if (chars[id]) links[id] = { user: userId, at: chars[id].updated };
  for (const id of plan.unlink) delete links[id];
  for (const id of plan.dropDeletes) delete deletes[id];
  for (const c of plan.copies) {
    // the older side of a conflict keeps its own picture when it is this browser's (the account's older picture is not fetched)
    let copy = c;
    if (c.portrait) { const blob = local.characters[c.portrait]?.updated === c.updated ? await idbStore.get(c.portrait) : null; copy = { ...c, portrait: blob && (await idbStore.put(c.id, blob)) ? c.id : null }; }
    chars[c.id] = copy; links[c.id] = { user: userId, at: "" };
  }
  if (writeAll(chars)) { updateMeta((m) => { m.links = links; m.deletes = deletes; }); bump(); }
  set({ ready: true, offline: false });

  for (const id of plan.deleteRemote) void softDelete(id, userId);
  for (const id of [...plan.push, ...plan.copies.map((c) => c.id)]) void pushNow(id);
  await pullPortraits(userId, remote, new Set([...plan.push, ...plan.deleteRemote, ...plan.removeLocal, ...plan.copies.map((c) => c.id)]));
}

/** Pictures follow the account: a new or changed one is downloaded into this browser, a removed one is dropped, one that never went up is sent. */
async function pullPortraits(userId: string, remote: Remote[], skip: Set<string>): Promise<void> {
  const patches: Record<string, string | null> = {};
  for (const r of remote) {
    if (r.deleted || skip.has(r.id) || state.userId !== userId) continue;
    const mine = loadCharacter(r.id), meta = readMeta();
    if (!mine || meta.links[r.id]?.user !== userId) continue;
    const e = meta.portraits[r.id]?.user === userId ? meta.portraits[r.id] : undefined;
    const path = r.portrait_path ?? null;
    const act = portraitPull({ path, entry: e, hasBlob: !!(await idbStore.get(r.id)) });
    if (act === "download" && path) {
      const blob = await downloadObject(path);
      if (blob && (await idbStore.put(r.id, blob))) { updateMeta((m) => { m.portraits[r.id] = { user: userId, path }; }); if (mine.portrait !== r.id) patches[r.id] = r.id; } // else: tried again on the next load
    } else if (act === "drop") {
      await idbStore.del(r.id); updateMeta((m) => { delete m.portraits[r.id]; }); if (mine.portrait) patches[r.id] = null;
    } else if (!path && mine.portrait) schedule(r.id); // a picture that never reached the account
  }
  const ids = Object.keys(patches);
  if (!ids.length) { bump(); return; }
  const all = readAll();
  if (!all.corrupt) { for (const id of ids) if (all.characters[id]) all.characters[id] = { ...all.characters[id], portrait: patches[id] }; writeAll(all.characters); }
  bump();
}

function setUser(userId: string | null) {
  if (userId === state.userId) return;
  timers.forEach((t) => clearTimeout(t)); timers.clear();
  state = { ...FIRST, checked: true, version: state.version + 1, userId };
  listeners.forEach((l) => l());
  if (userId) loaded = mergeOnLoad(userId).catch(() => set({ ready: true, offline: true }));
  else loaded = Promise.resolve();
}

/** Starts watching the sign-in (once per page load). Accounts off or signed out: nothing is ever sent. */
export function startSync() {
  if (started) return;
  started = true;
  client = browserClient();
  if (!client) return;
  hooks.saved = (c, isNew) => {
    const userId = state.userId; if (!userId) return;
    const st = standing(c.id, userId, readMeta().links);
    if (isNew && st === "browser-only") updateMeta((m) => { m.links[c.id] = { user: userId, at: "" }; }); // made while signed in: it goes to the account
    else if (st !== "synced") return;
    schedule(c.id);
  };
  hooks.deleted = (id) => {
    const userId = state.userId; if (!userId) return;
    clearTimeout(timers.get(id)); timers.delete(id);
    if (readMeta().deletes[id] === userId) void softDelete(id, userId);
  };
  void client.auth.getSession().then(({ data }) => { setUser(data.session?.user.id ?? null); if (!state.checked) set({ checked: true }); });
  client.auth.onAuthStateChange((event, session) => {
    if (event === "INITIAL_SESSION") return;
    setTimeout(() => setUser(session?.user.id ?? null), 0); // never await Supabase inside this callback
  });
}

/** The button: sends browser-only characters (all, or the ones named) to the account. One that fails stays in this browser. */
export async function saveToAccount(only?: string[]): Promise<void> {
  const userId = state.userId;
  if (!client || !userId || state.busy) return;
  set({ busy: true, note: null });
  const all = readAll().characters;
  const todo = offerable(Object.values(all), userId, readMeta().links).filter((c) => !only || only.includes(c.id));
  let saved = 0;
  for (const original of todo) {
    let c = original, err = await upsert(c, userId);
    if (idTaken(err)) {
      // the id belongs to another account: this character gets a new one, here and in the account
      const id = c.id;
      c = { ...c, id: newId() };
      const cur = readAll().characters; delete cur[id]; cur[c.id] = c; writeAll(cur);
      updateMeta((m) => { delete m.links[id]; });
      markFailed(id, false);
      err = await upsert(c, userId);
    }
    if (err) { markFailed(c.id, true); continue; }
    updateMeta((m) => { m.links[c.id] = { user: userId, at: c.updated }; });
    markFailed(c.id, false);
    saved++;
  }
  const failedNow = todo.length - saved;
  set({ busy: false, note: failedNow ? `${failedNow} could not be saved. ${failedNow === 1 ? "It is" : "They are"} still in this browser: try again.` : `Saved ${saved} ${saved === 1 ? "character" : "characters"} to your account.` });
  bump();
}

/** "Try again" on one row: a browser-only character goes through the button's path, a linked one is simply sent again. */
export async function retry(id: string): Promise<void> {
  const userId = state.userId; if (!userId) return;
  if (standing(id, userId, readMeta().links) === "browser-only") await saveToAccount([id]);
  else { await pushNow(id); bump(); }
}

/**
 * Before a short link is made: the account must hold this character's current version. Waits for the sign-in merge, sends a pending
 * edit now, and saves a browser-only character to the account (sharing it is a choice to send it). True when the account is up to date.
 */
export async function syncNow(id: string): Promise<boolean> {
  const userId = state.userId;
  if (!client || !userId) return false;
  await loaded;
  if (state.userId !== userId || state.offline) return false;
  const st = standing(id, userId, readMeta().links);
  if (st === "other-account") return false;
  if (st === "browser-only") { await saveToAccount([id]); return standing(id, userId, readMeta().links) === "synced" && !state.failed.has(id); }
  clearTimeout(timers.get(id)); timers.delete(id);
  return pushNow(id);
}
