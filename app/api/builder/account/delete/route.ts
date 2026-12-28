import { NextResponse } from "next/server";
import { adminClient } from "../../../../lib/supabase/admin";
import { serverClient } from "../../../../lib/supabase/server";
import { deleteAccount, sameOrigin } from "../../../../lib/builder/accountServer";
import { CONFIRM } from "../../../../lib/builder/accountWords";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const no = { "cache-control": "no-store" };

/** Self-service account delete. The player is read from their session on the server (never from the request body), and must send the confirmation words. */
export async function POST(req: Request) {
  if (!sameOrigin(req.headers.get("origin"), req.headers.get("host"))) return NextResponse.json({ ok: false, error: "wrong origin" }, { status: 403, headers: no });
  let body: { confirm?: unknown } = {};
  try { body = await req.json(); } catch { /* no body */ }
  if (body.confirm !== CONFIRM) return NextResponse.json({ ok: false, error: "confirmation missing" }, { status: 400, headers: no });
  const sb = await serverClient();
  const { data } = sb ? await sb.auth.getUser() : { data: { user: null } };
  const user = data.user;
  if (!user) return NextResponse.json({ ok: false, error: "not signed in" }, { status: 401, headers: no });
  const admin = adminClient();
  if (!admin) return NextResponse.json({ ok: false, error: "not configured" }, { status: 503, headers: no });
  const r = await deleteAccount(admin, user.id);
  if (!r.ok) return NextResponse.json({ ok: false, error: r.step === "storage" ? "pictures" : "account" }, { status: 502, headers: no });
  await sb!.auth.signOut().catch(() => undefined); // the session is already dead; this clears the cookies
  return NextResponse.json({ ok: true }, { headers: no });
}
