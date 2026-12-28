import { NextResponse } from "next/server";
import { adminClient } from "../../../lib/supabase/admin";
import { bearerOk, keepalive } from "../../../lib/builder/accountServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Vercel Cron calls this once a day with `Authorization: Bearer $CRON_SECRET`. It makes one database write so the free project stays awake. */
export async function GET(req: Request) {
  if (!bearerOk(req.headers.get("authorization"), process.env.CRON_SECRET)) return NextResponse.json({ ok: false }, { status: 401, headers: { "cache-control": "no-store" } });
  const admin = adminClient();
  if (!admin) return NextResponse.json({ ok: false, error: "not configured" }, { status: 503, headers: { "cache-control": "no-store" } });
  const ok = await keepalive(admin);
  return NextResponse.json({ ok }, { status: ok ? 200 : 502, headers: { "cache-control": "no-store" } });
}
