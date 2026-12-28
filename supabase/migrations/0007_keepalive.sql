-- 0007_keepalive.sql
-- The daily keepalive (GET /api/builder/keepalive, called by Vercel Cron) needs one real database write. private.keepalive
-- (0001) is in a schema the Data API does not expose, so the server calls this one function with the secret key instead.
-- Run after 0001_builder_accounts.sql. Plain-words review: handoff/SQL-REVIEW.md. NOT run anywhere by the build run.

create function public.keepalive_ping() returns void
language sql security definer set search_path = '' as $$
  update private.keepalive set pinged_at = now() where id = 1;
$$;

-- Only the server's secret key may call it: not the public, not signed-out visitors, not signed-in players.
revoke all on function public.keepalive_ping() from public, anon, authenticated;
grant execute on function public.keepalive_ping() to service_role;
