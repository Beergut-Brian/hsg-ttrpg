"use client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { supabaseSettings } from "./env";

let shared: SupabaseClient | null = null;

/** A publishable-key client with no session, for what anyone may read (a shared character). Null when accounts are not switched on. */
export function anonClient(): SupabaseClient | null {
  const s = supabaseSettings();
  if (!s) return null;
  return (shared ??= createClient(s.url, s.key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "dhb-anon" } }));
}
