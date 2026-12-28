/**
 * What the server does with the secret key, with the client passed in so it can be tested without a network:
 * delete an account (its portrait files first, then the sign-in, and the rows go with it) and the daily keepalive write.
 */
import { timingSafeEqual } from "node:crypto";
import { CONFIRM } from "./accountWords";
import { PORTRAIT_BUCKET } from "./portraitSync";

type Fail = { message?: string } | null;
/** The parts of a Supabase client these functions use. */
export interface AdminLike {
  storage: { from(bucket: string): {
    list(path: string, opts?: { limit?: number; offset?: number }): Promise<{ data: { name: string }[] | null; error: Fail }>;
    remove(paths: string[]): Promise<{ data?: unknown; error: Fail }>;
  } };
  auth: { admin: { deleteUser(id: string): Promise<{ error: Fail }> } };
  rpc(fn: string): PromiseLike<{ error: Fail }>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Every object under <user>/ (one folder per character). Null when the bucket could not be read. */
export async function portraitObjects(admin: AdminLike, userId: string): Promise<string[] | null> {
  if (!UUID.test(userId)) return null;
  const bucket = admin.storage.from(PORTRAIT_BUCKET), out: string[] = [];
  const folders = await bucket.list(userId, { limit: 1000 });
  if (folders.error || !folders.data) return null;
  for (const f of folders.data) {
    if (!f.name || f.name.includes("/")) continue;
    const files = await bucket.list(`${userId}/${f.name}`, { limit: 1000 });
    if (files.error || !files.data) return null;
    for (const o of files.data) if (o.name && !o.name.includes("/")) out.push(`${userId}/${f.name}/${o.name}`);
  }
  return out;
}

export type Deleted = { ok: true; removed: number } | { ok: false; step: "storage" | "user" };
/** Portrait files first (so no picture outlives its owner), then the sign-in; characters and share links cascade from the user row. */
export async function deleteAccount(admin: AdminLike, userId: string): Promise<Deleted> {
  const paths = await portraitObjects(admin, userId);
  if (!paths) return { ok: false, step: "storage" };
  if (paths.length) { const r = await admin.storage.from(PORTRAIT_BUCKET).remove(paths); if (r.error) return { ok: false, step: "storage" }; }
  const u = await admin.auth.admin.deleteUser(userId);
  return u.error ? { ok: false, step: "user" } : { ok: true, removed: paths.length };
}

/** One real write so the free project is not paused for low activity: public.keepalive_ping() (0007_keepalive.sql) updates private.keepalive. */
export async function keepalive(admin: AdminLike): Promise<boolean> {
  try { return !(await admin.rpc("keepalive_ping")).error; } catch { return false; }
}

/** `Authorization: Bearer <secret>`, compared in constant time. No secret set means no one gets in. */
export function bearerOk(header: string | null, secret: string | undefined): boolean {
  if (!secret || secret.length < 16 || !header) return false;
  const want = Buffer.from(`Bearer ${secret}`), got = Buffer.from(header);
  return want.length === got.length && timingSafeEqual(want, got);
}

/** A POST from this site only: the Origin header, when there is one, must be this host. */
export function sameOrigin(origin: string | null, host: string | null): boolean {
  if (!origin) return true; // not a browser form post: the session cookie is still required
  try { return !!host && new URL(origin).host === host; } catch { return false; }
}

export { CONFIRM };
