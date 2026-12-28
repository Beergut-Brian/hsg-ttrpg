import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { supabaseSettings } from "./env";

/**
 * The server's secret-key client (bypasses row-level security). Only route handlers import this file, so it can never reach a
 * client bundle. The key is read from SUPABASE_SECRET_KEY, a name with no NEXT_PUBLIC_ prefix. Null when it is not set.
 */
export function adminClient(): SupabaseClient | null {
  const s = supabaseSettings(), key = process.env.SUPABASE_SECRET_KEY;
  if (!s || !key) return null;
  return createClient(s.url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}
