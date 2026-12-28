// A tiny stand-in for Supabase Auth, for the e2e-mock suite. Never talks to the network beyond localhost.
//   POST /auth/v1/otp      -> {} (429 for ratelimit@...)
//   POST /auth/v1/verify   -> a session for code 123456 or token_hash goodhash, else 403 otp_expired
//   GET  /auth/v1/user     -> the user
//   POST /auth/v1/logout   -> 204
//   GET  /__log, POST /__reset: what the page asked for (reset also restores the board's seed data)
//   /rest/v1/*: the feedback board (profiles, ideas, idea_votes, idea_comments and the list_ideas / get_idea / ... / gm_* functions)
//     in memory, with the same rules as supabase/migrations/0003_feedback.sql (names only, hidden rows, caps, GM checks).
//   Changelog: list_changelog, gm_save_changelog, gm_publish_changelog, gm_delete_changelog, gm_admin_counts (0005_admin.sql), seeded from app/data/changelog.json.
//   public.characters (0001_builder_accounts.sql): rows of your own only; an id that belongs to someone else is refused (403, 42501) like row-level security does.
//     POST /__seed_characters {rows:[...]} adds rows; POST /__fail_characters {n} makes the next n writes fail with a 500.
//   public.shares + public.get_shared_character (0001_builder_accounts.sql): slug check, one live row per character, 100 rows per user (revoked rows count),
//     insert slug/character_id/user_id for a character of your own, update revoked_at only, select and delete your own; the rpc works for anon and shows live, undeleted rows only.
//     POST /__seed_shares {rows:[...]} adds rows; GET /__db shows them.
//   Storage (0002_storage.sql, bucket portraits): POST /storage/v1/object/portraits/<uid>/<character id>/<name>.webp (multipart or raw; own folder, image/webp, 1.5 MB),
//     DELETE /storage/v1/object/portraits {prefixes}, public GET /storage/v1/object/public/portraits/<path>. POST /__fail_storage {n} fails the next n writes; GET /__objects lists what is stored.
//   Sign in as player@example.com (a player), gm@example.com (the GM) or bea@example.com (a second player, display name Bea).
import { createServer } from "node:http";
import { readFileSync } from "node:fs";

// The seven release notes the site ships with, the same text 0005_admin.sql seeds.
const SEED_NOTES = JSON.parse(readFileSync(new URL("../../app/data/changelog.json", import.meta.url), "utf8"));

const port = Number(process.env.MOCK_SUPABASE_PORT || 54399);
const log = [];
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const mkUser = (id, email) => ({ id, aud: "authenticated", role: "authenticated", email, app_metadata: {}, user_metadata: {}, created_at: "2026-12-06T00:00:00Z" });
const USER = mkUser("11111111-1111-4111-8111-111111111111", "player@example.com");
const GM = mkUser("22222222-2222-4222-8222-222222222222", "gm@example.com");
const BEA = mkUser("33333333-3333-4333-8333-333333333333", "bea@example.com");
const USERS = [USER, GM, BEA];
function session(user = USER) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const jwt = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: user.id, email: user.email, aud: "authenticated", role: "authenticated", exp })}.mock`;
  return { access_token: jwt, token_type: "bearer", expires_in: 3600, expires_at: exp, refresh_token: `mock-refresh-${user.id}`, user };
}
const userOf = (req) => {
  const t = /^Bearer (.+)$/.exec(req.headers.authorization || "")?.[1];
  try { const sub = JSON.parse(Buffer.from(t.split(".")[1], "base64url").toString()).sub; return USERS.find((u) => u.id === sub) ?? null; } catch { return null; }
};

// ---- the board, in memory
const iso = (daysAgo) => new Date(Date.now() - daysAgo * 86400000).toISOString();
const ID = (n) => `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, "0")}`;
let db;
function seed() {
  const stamp = (e) => `${e.date}T12:00:00Z`;
  const idea = (n, user_id, title, body, status, days, extra = {}) => ({ id: ID(n), user_id, title, body, status, hidden: false, changelog_slug: null, status_changed_at: iso(days), created_at: iso(days + 1), ...extra });
  db = {
    profiles: { [USER.id]: { display_name: null, role: "player" }, [GM.id]: { display_name: "Kaden", role: "gm" }, [BEA.id]: { display_name: "Bea", role: "player" } },
    ideas: [
      idea(1, BEA.id, "Dark mode for the printed sheet", "Printing the sheet in grayscale loses the trait colours. A print option that keeps them readable would help at the table.", "new", 1),
      idea(2, BEA.id, "Level up flow for the builder", "Let me take a finished level 1 character to level 2 and walk through the new choices.", "planned", 3),
      idea(3, GM.id, "Share a character with a short link", "Short links that always show the current sheet.", "in_progress", 5),
      idea(4, BEA.id, "Search inside the builder", "A search box for domain cards and weapons.", "shipped", 4, { changelog_slug: "2026-12-06-a-new-look-for-the-builder" }),
      idea(5, BEA.id, "Add a dragon monster to the table", "Something big.", "not_planned", 6),
      idea(6, BEA.id, "Buy my cheap watches", "Click here for deals", "new", 2, { hidden: true }),
      idea(7, BEA.id, "Dice roller on the sheet", "Tap a trait to roll Hope and Fear dice.", "next", 2),
      idea(8, GM.id, "Export the sheet as an image", "A PNG to post in the group chat.", "new", 11),
    ],
    characters: [],
    shares: [],
    changelog: SEED_NOTES.map((e) => ({ slug: e.slug, entry_date: e.date, title: e.title, version: e.version ?? null, summary: e.summary, status: "published", published_at: stamp(e), updated_at: stamp(e), sections: e.sections.map((x) => ({ kind: x.kind, items: x.items.map((i) => i.text) })) })),
    votes: [{ idea_id: ID(1), user_id: BEA.id, at: iso(1) }, { idea_id: ID(2), user_id: BEA.id, at: iso(2) }, { idea_id: ID(2), user_id: GM.id, at: iso(2) }, { idea_id: ID(3), user_id: BEA.id, at: iso(3) }],
    comments: [{ id: ID(101), idea_id: ID(1), user_id: BEA.id, body: "Even a plain black-and-white option would do.", hidden: false, created_at: iso(0.5) }, { id: ID(102), idea_id: ID(1), user_id: GM.id, body: "Spam comment from a bot", hidden: true, created_at: iso(0.4) }],
    events: [
      { idea_id: ID(1), status: "new", note: null, created_at: iso(1) }, { idea_id: ID(2), status: "new", note: null, created_at: iso(4) }, { idea_id: ID(2), status: "planned", note: "Fits after the next builder release.", created_at: iso(3) },
      { idea_id: ID(3), status: "new", note: null, created_at: iso(6) }, { idea_id: ID(3), status: "in_progress", note: null, created_at: iso(5) },
      { idea_id: ID(4), status: "new", note: null, created_at: iso(5) }, { idea_id: ID(4), status: "shipped", note: "It is in the builder now.", created_at: iso(4) },
      { idea_id: ID(7), status: "new", note: null, created_at: iso(4) }, { idea_id: ID(7), status: "next", note: null, created_at: iso(3) }, { idea_id: ID(8), status: "new", note: null, created_at: iso(12) },
      { idea_id: ID(5), status: "new", note: null, created_at: iso(7) }, { idea_id: ID(5), status: "not_planned", note: "Out of scope for the site.", created_at: iso(6) },
    ],
  };
}
seed();
let seq = 1000;
let failWrites = 0;
let failShares = 0;
let failStorage = 0;
const SECRET = "sb_secret_mock_value_for_tests"; // the mock's stand-in for the server's secret key; the real one never appears in this repo
const isSecret = (req) => req.headers.apikey === SECRET && req.headers.authorization === `Bearer ${SECRET}`;
let pings = 0, deletedUsers = [];
const objects = new Map(); // storage.objects of the portraits bucket: path -> { type, bytes }
const PORTRAIT_PATH = /^([0-9a-f-]{36})\/([0-9a-f-]{36})\/[a-z0-9]{8,32}\.webp$/;
const STATUSES = ["new", "planned", "next", "in_progress", "shipped", "not_planned"];
const nameOf = (uid) => db.profiles[uid]?.display_name?.trim() || "Player";
const isGm = (u) => !!u && db.profiles[u.id]?.role === "gm";
const votesOf = (id) => db.votes.filter((v) => v.idea_id === id);
function ideaRow(i, me) {
  return { id: i.id, title: i.title, excerpt: i.body.slice(0, 240), body: i.body, status: i.status, status_changed_at: i.status_changed_at, changelog_slug: i.changelog_slug, author_name: nameOf(i.user_id), created_at: i.created_at,
    vote_count: votesOf(i.id).length, comment_count: db.comments.filter((c) => c.idea_id === i.id && !c.hidden).length, i_voted: !!me && votesOf(i.id).some((v) => v.user_id === me.id), mine: !!me && i.user_id === me.id, hidden: i.hidden };
}
const like = (text, q) => text.toLowerCase().includes(q.toLowerCase());
const PGERR = (message, code = "23514") => [400, { code, message, details: null, hint: null }];
function rpc(fn, a, me, req) {
  if (fn === "keepalive_ping") { if (!isSecret(req)) return [403, { code: "42501", message: "permission denied for function keepalive_ping" }]; pings++; return [204, undefined]; }
  if (fn === "get_shared_character") { // works for anyone: live shares of characters that are not deleted
    const s = db.shares.find((x) => x.slug === a.p_slug && !x.revoked_at), c = s && db.characters.find((x) => x.id === s.character_id && !x.deleted_at);
    return [200, c ? [{ data: c.data, portrait_path: c.portrait_path ?? null, updated_at: c.updated_at }] : []];
  }
  const gm = isGm(me);
  if (fn === "list_ideas") {
    let rows = db.ideas.filter((i) => (!i.hidden || (a.p_include_hidden && gm)) && (!a.p_statuses || a.p_statuses.includes(i.status)) && (!a.p_search?.trim() || like(i.title, a.p_search.trim()) || like(i.body, a.p_search.trim())));
    const key = a.p_sort === "newest" ? (i) => -Date.parse(i.created_at) : a.p_sort === "updated" ? (i) => -Date.parse(i.status_changed_at) : (i) => -votesOf(i.id).length * 1e13 - Date.parse(i.created_at);
    rows = rows.sort((x, y) => key(x) - key(y));
    const total = rows.length, off = a.p_offset ?? 0, lim = Math.min(a.p_limit ?? 50, 100);
    return [200, rows.slice(off, off + lim).map((i) => ({ ...ideaRow(i, me), body: undefined, total }))];
  }
  if (fn === "get_idea") { const i = db.ideas.find((x) => x.id === a.p_id && (!x.hidden || gm)); return [200, i ? [ideaRow(i, me)] : []]; }
  if (fn === "list_idea_comments") {
    const i = db.ideas.find((x) => x.id === a.p_idea);
    if (!i || (i.hidden && !gm)) return [200, []];
    return [200, db.comments.filter((c) => c.idea_id === i.id && (!c.hidden || gm)).map((c) => ({ id: c.id, author_name: nameOf(c.user_id), body: c.body, created_at: c.created_at, mine: !!me && c.user_id === me.id, hidden: c.hidden }))];
  }
  if (fn === "list_idea_events") { const i = db.ideas.find((x) => x.id === a.p_idea); return [200, !i || (i.hidden && !gm) ? [] : db.events.filter((e) => e.idea_id === i.id).map(({ status, note, created_at }) => ({ status, note, created_at }))]; }
  if (fn === "list_changelog") {
    const rows = db.changelog.filter((e) => e.status === "published" || (a.p_include_drafts && gm));
    rows.sort((x, y) => (x.entry_date === y.entry_date ? y.slug.localeCompare(x.slug) : y.entry_date.localeCompare(x.entry_date)));
    return [200, rows.map((e) => ({ ...e,
      sections: e.sections.filter((x) => x.items.length).map((x) => ({ kind: x.kind, items: x.items.map((text) => ({ text, ideas: [] })) })),
      ideas: db.ideas.filter((i) => i.changelog_slug === e.slug && (!i.hidden || gm)).map((i) => ({ id: i.id, title: i.title, hidden: i.hidden })) }))];
  }
  if (fn.startsWith("gm_")) {
    if (!gm) return PGERR("not allowed", "42501");
    if (fn === "gm_save_changelog") {
      const old = db.changelog.find((e) => e.slug === a.p_slug);
      if (a.p_new && old) return PGERR("an entry with this address already exists", "23505");
      if (!a.p_new && !old) return PGERR("no such entry", "P0002");
      if (!/^\d{4}-\d{2}-\d{2}(-[a-z0-9]+)*$/.test(a.p_slug) || !String(a.p_title ?? "").trim() || String(a.p_title).length > 140 || !String(a.p_summary ?? "").trim()) return PGERR("violates check constraint");
      const sections = ["New", "Improved", "Fixed"].map((kind) => ({ kind, items: (a.p_sections.find((x) => x.kind === kind)?.items ?? []).map((t) => String(t).trim()) }));
      if (sections.some((x) => x.items.some((t) => !t || t.length > 400))) return PGERR("violates check constraint");
      const e = old ?? { slug: a.p_slug, published_at: null };
      Object.assign(e, { entry_date: a.p_date, title: a.p_title.trim(), version: a.p_version?.trim() || null, summary: a.p_summary.trim(), status: a.p_status, sections, updated_at: new Date().toISOString() });
      if (a.p_status === "published") e.published_at ??= e.updated_at;
      if (!old) db.changelog.push(e);
      return [204, undefined];
    }
    if (fn === "gm_publish_changelog") {
      const e = db.changelog.find((x) => x.slug === a.p_slug);
      if (!e) return PGERR("no such entry", "P0002");
      e.status = a.p_published ? "published" : "draft"; if (a.p_published) e.published_at ??= new Date().toISOString();
      return [204, undefined];
    }
    if (fn === "gm_delete_changelog") {
      if (!db.changelog.some((x) => x.slug === a.p_slug)) return PGERR("no such entry", "P0002");
      db.changelog = db.changelog.filter((x) => x.slug !== a.p_slug);
      for (const i of db.ideas) if (i.changelog_slug === a.p_slug) i.changelog_slug = null;
      return [204, undefined];
    }
    if (fn === "gm_admin_counts") {
      const fresh = db.ideas.filter((i) => i.status === "new" && !i.hidden);
      return [200, [{ new_since: fresh.filter((i) => !a.p_since || Date.parse(i.created_at) > Date.parse(a.p_since)).length, new_total: fresh.length, drafts: db.changelog.filter((e) => e.status === "draft").length, hidden: db.ideas.filter((i) => i.hidden).length }]];
    }
    if (fn === "gm_set_status") {
      const i = db.ideas.find((x) => x.id === a.p_idea);
      if (!i || !STATUSES.includes(a.p_status)) return PGERR("unknown status");
      i.status = a.p_status; i.status_changed_at = new Date().toISOString();
      db.events.push({ idea_id: i.id, status: a.p_status, note: a.p_note?.trim() || null, created_at: i.status_changed_at });
    }
    if (fn === "gm_set_idea_hidden") db.ideas.find((x) => x.id === a.p_idea).hidden = a.p_hidden;
    if (fn === "gm_set_comment_hidden") db.comments.find((x) => x.id === a.p_comment).hidden = a.p_hidden;
    if (fn === "gm_link_changelog") {
      const slug = a.p_slug?.trim() || null;
      if (slug && !db.changelog.some((x) => x.slug === slug)) return PGERR("no such changelog entry", "P0002");
      db.ideas.find((x) => x.id === a.p_idea).changelog_slug = slug;
    }
    return [204, undefined];
  }
  return [404, { message: "mock: no such function" }];
}
// PostgREST filters used by the shares calls: col=eq.x, col=is.null, col=not.is.null, col=in.(a,b)
const RESERVED = new Set(["select", "order", "limit", "offset", "on_conflict", "columns"]);
function matches(row, url) {
  for (const [col, f] of url.searchParams) {
    if (RESERVED.has(col)) continue;
    if (f.startsWith("eq.")) { if (String(row[col]) !== f.slice(3)) return false; }
    else if (f === "is.null") { if (row[col] != null) return false; }
    else if (f === "not.is.null") { if (row[col] == null) return false; }
    else if (f.startsWith("in.(")) { if (!f.slice(4, -1).split(",").includes(String(row[col]))) return false; }
  }
  return true;
}
const eq = (url, col) => { const v = url.searchParams.get(col); return v?.startsWith("eq.") ? v.slice(3) : null; };
function table(req, url, body, me) {
  const t = url.pathname.split("/")[3], m = req.method;
  const day = Date.now() - 86400000;
  if (!me) return [401, { code: "42501", message: "permission denied for table " + t }];
  if (t === "profiles") {
    const id = eq(url, "id"), p = db.profiles[id];
    if (m === "GET") return p && id === me.id ? [200, [{ id, ...p }]] : [200, []];
    if (m === "PATCH") { if (id !== me.id || !p) return [200, []]; if ("role" in body) return [403, { code: "42501", message: "permission denied for table profiles" }]; p.display_name = body.display_name; return [200, [{ id }]]; }
  }
  if (t === "characters") {
    if (m === "GET") return [200, db.characters.filter((r) => r.user_id === me.id && matches(r, url))];
    if (m === "POST" || m === "PATCH") {
      if (failWrites > 0) { failWrites--; return [500, { code: "XX000", message: "mock: write failed" }]; }
      if (m === "PATCH") {
        const r = db.characters.find((x) => x.id === eq(url, "id") && x.user_id === me.id);
        if (r) Object.assign(r, body, { updated_at: new Date().toISOString() });
        return [204, undefined];
      }
      for (const b of Array.isArray(body) ? body : [body]) {
        if (b.user_id !== me.id) return [403, { code: "42501", message: "new row violates row-level security policy for table \"characters\"" }];
        const old = db.characters.find((x) => x.id === b.id);
        if (old && old.user_id !== me.id) return [403, { code: "42501", message: "new row violates row-level security policy (USING expression) for table \"characters\"" }];
        if (b.portrait_path != null && !(PORTRAIT_PATH.test(b.portrait_path) && b.portrait_path.startsWith(`${b.user_id}/${b.id}/`))) return PGERR("new row for relation \"characters\" violates check constraint \"characters_portrait_path_check\"");
        if (!old && db.characters.filter((x) => x.user_id === me.id).length >= 100) return PGERR("character limit reached");
        const row = { ...b, created_at: old?.created_at ?? new Date().toISOString(), updated_at: new Date().toISOString() };
        if (old) Object.assign(old, row); else db.characters.push(row);
      }
      return [201, undefined];
    }
  }
  if (t === "shares") {
    const mine = db.shares.filter((r) => r.user_id === me.id);
    if (m === "GET") return [200, mine.filter((r) => matches(r, url))];
    if (m === "DELETE") { const gone = mine.filter((r) => matches(r, url)); db.shares = db.shares.filter((r) => !gone.includes(r)); return [204, undefined]; }
    if (m === "PATCH") {
      if (Object.keys(body).some((k) => k !== "revoked_at")) return [403, { code: "42501", message: "permission denied for table shares" }];
      const hit = mine.filter((r) => matches(r, url)); for (const r of hit) Object.assign(r, body);
      return [200, hit.map((r) => ({ slug: r.slug }))];
    }
    if (m === "POST") {
      if (failShares > 0) { failShares--; return [500, { code: "XX000", message: "mock: write failed" }]; }
      const b = Array.isArray(body) ? body[0] : body, uid = b.user_id ?? me.id;
      if (Object.keys(b).some((k) => !["slug", "character_id", "user_id"].includes(k))) return [403, { code: "42501", message: "permission denied for table shares" }];
      if (uid !== me.id || !db.characters.some((c) => c.id === b.character_id && c.user_id === me.id)) return [403, { code: "42501", message: "new row violates row-level security policy for table \"shares\"" }];
      if (!/^[a-z0-9]{10}$/.test(String(b.slug))) return PGERR('new row for relation "shares" violates check constraint "shares_slug_check"');
      if (db.shares.some((r) => r.slug === b.slug)) return [409, { code: "23505", message: 'duplicate key value violates unique constraint "shares_pkey"' }];
      if (db.shares.some((r) => r.character_id === b.character_id && !r.revoked_at)) return [409, { code: "23505", message: 'duplicate key value violates unique constraint "shares_one_live_per_character"' }];
      if (db.shares.filter((r) => r.user_id === me.id).length >= 100) return PGERR("share link limit reached");
      db.shares.push({ slug: b.slug, character_id: b.character_id, user_id: me.id, created_at: new Date().toISOString(), revoked_at: null });
      return [201, undefined];
    }
  }
  if (t === "ideas") {
    if (m === "POST") {
      if (!db.profiles[me.id].display_name?.trim()) return PGERR("set a display name first");
      if (db.ideas.filter((i) => i.user_id === me.id && Date.parse(i.created_at) > day).length >= 10) return PGERR("idea limit reached for today");
      const title = String(body.title ?? "").trim(), text = String(body.body ?? "").trim();
      if (!title || title.length > 120 || !text || text.length > 4000) return PGERR("violates check constraint");
      const i = { id: `bbbbbbbb-0000-4000-8000-${String(++seq).padStart(12, "0")}`, user_id: me.id, title, body: text, status: "new", hidden: false, changelog_slug: null, status_changed_at: new Date().toISOString(), created_at: new Date().toISOString() };
      db.ideas.push(i); db.events.push({ idea_id: i.id, status: "new", note: null, created_at: i.created_at });
      return [201, { id: i.id }];
    }
    if (m === "PATCH") {
      const i = db.ideas.find((x) => x.id === eq(url, "id") && x.user_id === me.id && x.status === "new" && !x.hidden);
      if (!i) return [200, []];
      if (Object.keys(body).some((k) => !["title", "body"].includes(k))) return [403, { code: "42501", message: "permission denied for table ideas" }];
      Object.assign(i, body); return [200, [{ id: i.id }]];
    }
  }
  if (t === "idea_votes") {
    const idea_id = body.idea_id ?? eq(url, "idea_id");
    if (m === "POST") {
      const i = db.ideas.find((x) => x.id === idea_id && !x.hidden);
      if (!i) return [403, { code: "42501", message: "new row violates row-level security policy" }];
      if (votesOf(idea_id).some((v) => v.user_id === me.id)) return [409, { code: "23505", message: "duplicate key value violates unique constraint" }];
      db.votes.push({ idea_id, user_id: me.id, at: new Date().toISOString() }); return [201, undefined];
    }
    if (m === "DELETE") { db.votes = db.votes.filter((v) => !(v.idea_id === idea_id && v.user_id === me.id)); return [204, undefined]; }
  }
  if (t === "idea_comments") {
    if (m === "POST") {
      if (!db.profiles[me.id].display_name?.trim()) return PGERR("set a display name first");
      const i = db.ideas.find((x) => x.id === body.idea_id && !x.hidden);
      if (!i) return [403, { code: "42501", message: "new row violates row-level security policy" }];
      const text = String(body.body ?? "").trim();
      if (!text || text.length > 2000) return PGERR("violates check constraint");
      db.comments.push({ id: `cccccccc-0000-4000-8000-${String(++seq).padStart(12, "0")}`, idea_id: i.id, user_id: me.id, body: text, hidden: false, created_at: new Date().toISOString() });
      return [201, undefined];
    }
    if (m === "DELETE") { const id = eq(url, "id"); db.comments = db.comments.filter((c) => !(c.id === id && c.user_id === me.id)); return [204, undefined]; }
  }
  return [404, { message: "mock: not found" }];
}

// Storage, the portraits bucket (0002_storage.sql): public read, signed-in writes in your own folder, exactly two folders deep, .webp, image/webp, at most 1.5 MB.
function storage(req, res, url, buf, body, send) {
  const m = req.method, p = decodeURIComponent(url.pathname.slice("/storage/v1/".length));
  const pub = /^object\/public\/portraits\/(.+)$/.exec(p);
  if (pub) {
    const o = objects.get(pub[1]);
    if (m !== "GET" || !o) return send(404, { statusCode: "404", error: "not_found", message: "Object not found" });
    res.writeHead(200, { "content-type": o.type, "cache-control": "public, max-age=31536000" }); return res.end(o.bytes);
  }
  if (p === "object/list/portraits" && m === "POST") { // the server's secret key lists a folder: sub-folders (no id) and files
    if (!isSecret(req)) return send(403, { statusCode: "403", error: "Unauthorized", message: "mock: list needs the secret key" });
    const prefix = (body.prefix ?? "").replace(/\/+$/, ""), seen = new Map();
    for (const path of objects.keys()) {
      if (prefix && !path.startsWith(prefix + "/")) continue;
      const rest = prefix ? path.slice(prefix.length + 1) : path, [first, ...more] = rest.split("/");
      seen.set(first, more.length ? { name: first, id: null } : { name: first, id: "obj-" + first });
    }
    return send(200, [...seen.values()]);
  }
  if (p === "object/portraits" && m === "DELETE" && isSecret(req)) { for (const path of body.prefixes ?? []) objects.delete(path); return send(200, []); }
  const me = userOf(req);
  if (!me) return send(401, { statusCode: "403", error: "Unauthorized", message: "new row violates row-level security policy" });
  if (failStorage > 0 && m !== "GET") { failStorage--; return send(500, { statusCode: "500", error: "Internal", message: "mock: storage failed" }); }
  const up = /^object\/portraits\/(.+)$/.exec(p);
  if (up && m === "POST") {
    const path = up[1], ok = PORTRAIT_PATH.exec(path);
    if (!ok || ok[1] !== me.id) return send(403, { statusCode: "403", error: "Unauthorized", message: "new row violates row-level security policy" });
    if (objects.has(path)) return send(409, { statusCode: "409", error: "Duplicate", message: "The resource already exists" });
    let type = req.headers["content-type"] || "", bytes = buf;
    const bd = /boundary=(.+)$/.exec(type);
    if (bd) { // supabase-js sends a Blob as multipart form data: the file part is the one with a content-type of its own
      const text = buf.toString("latin1"), parts = text.split(`--${bd[1]}`);
      for (const part of parts) {
        const head = part.indexOf("\r\n\r\n"); if (head < 0 || !/filename=/.test(part.slice(0, head))) continue;
        type = /content-type:\s*([^\r\n]+)/i.exec(part.slice(0, head))?.[1] ?? "";
        bytes = Buffer.from(part.slice(head + 4, part.length - 2), "latin1");
      }
    }
    if (type !== "image/webp") return send(415, { statusCode: "415", error: "invalid_mime_type", message: "mime type " + type + " is not supported" });
    if (bytes.length > 1572864) return send(413, { statusCode: "413", error: "Payload too large", message: "The object exceeded the maximum allowed size" });
    objects.set(path, { type, bytes }); return send(200, { Key: "portraits/" + path });
  }
  if (p === "object/portraits" && m === "DELETE") { // remove(): own folder only; a path that is not there is not an error
    for (const path of body.prefixes ?? []) if (path.startsWith(me.id + "/")) objects.delete(path);
    return send(200, []);
  }
  return send(404, { statusCode: "404", error: "not_found", message: "mock: storage route not found" });
}

createServer((req, res) => {
  res.setHeader("connection", "close"); // no keep-alive: a client reusing a socket the server just timed out can stall until the test times out
  const origin = req.headers.origin || "*";
  res.setHeader("access-control-allow-origin", origin);
  res.setHeader("access-control-allow-credentials", "true");
  res.setHeader("access-control-allow-headers", "authorization,apikey,content-type,x-client-info,x-supabase-api-version,prefer,accept,accept-profile,content-profile,x-upsert,cache-control,x-metadata,range");
  res.setHeader("access-control-allow-methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
  if (req.method === "OPTIONS") { res.writeHead(204).end(); return; }
  const chunks = [];
  req.on("data", (d) => chunks.push(d));
  req.on("end", () => {
    const buf = Buffer.concat(chunks), raw = buf.toString("utf8");
    const url = new URL(req.url, "http://x");
    let body = {};
    try { body = raw ? JSON.parse(raw) : {}; } catch { /* not JSON */ }
    const send = (code, o) => { res.writeHead(code, { "content-type": "application/json" }); res.end(o === undefined ? "" : JSON.stringify(o)); };
    if (url.pathname === "/__log") return send(200, log);
    if (url.pathname === "/__reset") { log.length = 0; failWrites = 0; failShares = 0; failStorage = 0; pings = 0; deletedUsers = []; objects.clear(); seed(); return send(200, {}); }
    if (url.pathname === "/__seed_characters") { db.characters.push(...(body.rows ?? [])); return send(200, {}); }
    if (url.pathname === "/__edit_character") { const r = db.characters.find((x) => x.id === body.id); r.name = body.name; r.data = { ...r.data, name: body.name, updated: body.updated }; r.client_updated = body.updated; return send(200, {}); }
    if (url.pathname === "/__fail_characters") { failWrites = Number(body.n ?? 0); return send(200, {}); }
    if (url.pathname === "/__seed_shares") { db.shares.push(...(body.rows ?? [])); return send(200, {}); }
    if (url.pathname === "/__fail_shares") { failShares = Number(body.n ?? 0); return send(200, {}); }
    if (url.pathname === "/__seed_object") { objects.set(body.path, { type: "image/webp", bytes: Buffer.from("webp") }); return send(200, {}); }
    if (url.pathname === "/__fail_storage") { failStorage = Number(body.n ?? 0); return send(200, {}); }
    if (url.pathname === "/__objects") return send(200, [...objects].map(([path, o]) => ({ path, type: o.type, size: o.bytes.length })));
    if (url.pathname === "/__db") return send(200, { ...db, pings, deletedUsers });
    if (url.pathname.startsWith("/storage/v1/")) return storage(req, res, url, buf, body, send);
    log.push({ method: req.method, path: url.pathname, body: { ...body, code_challenge: undefined } });
    if (url.pathname.startsWith("/rest/v1/")) {
      const me = isSecret(req) ? null : userOf(req);
      const parts = url.pathname.split("/");
      const [code, out] = parts[3] === "rpc" ? rpc(parts[4], body, me, req) : table(req, url, body, me);
      const single = (req.headers.accept || "").includes("pgrst.object");
      if (single && Array.isArray(out)) return out.length ? send(code, out[0]) : send(406, { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned" });
      return send(code, out);
    }
    if (url.pathname === "/auth/v1/otp") {
      if (String(body.email).startsWith("ratelimit@")) return send(429, { code: "over_email_send_rate_limit", error_code: "over_email_send_rate_limit", msg: "email rate limit exceeded" });
      return send(200, {});
    }
    if (url.pathname === "/auth/v1/verify") {
      if (body.token === "123456" || body.token_hash === "goodhash") return send(200, session(USERS.find((u) => u.email === String(body.email).toLowerCase()) ?? USER));
      return send(403, { code: 403, error_code: "otp_expired", msg: "Token has expired or is invalid" });
    }
    if (url.pathname === "/auth/v1/user") return send(200, userOf(req) ?? USER);
    if (url.pathname === "/auth/v1/token") return send(200, session(USERS.find((u) => `mock-refresh-${u.id}` === body.refresh_token) ?? USER));
    const adminUser = /^\/auth\/v1\/admin\/users\/([0-9a-f-]{36})$/.exec(url.pathname);
    if (adminUser && req.method === "GET") { // auth.admin.getUserById (deleteUser reads the user first)
      if (!isSecret(req)) return send(401, { code: 401, msg: "mock: admin needs the secret key" });
      const u = USERS.find((x) => x.id === adminUser[1]);
      return u ? send(200, u) : send(404, { code: 404, error_code: "user_not_found", msg: "User not found" });
    }
    if (adminUser && req.method === "DELETE") { // auth.admin.deleteUser: the secret key only; the user's rows cascade
      if (!isSecret(req)) return send(401, { code: 401, msg: "mock: admin needs the secret key" });
      const uid = adminUser[1];
      db.characters = db.characters.filter((c) => c.user_id !== uid); db.shares = db.shares.filter((x) => x.user_id !== uid);
      deletedUsers.push(uid); return send(200, {});
    }
    if (url.pathname === "/auth/v1/logout") return send(204);
    return send(404, { msg: "mock: not found" });
  });
}).listen(port, "127.0.0.1", () => console.log(`mock supabase on ${port}`));
