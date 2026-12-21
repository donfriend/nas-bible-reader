// Devotional Studio online, and the tools Friend Family Ministries administrators use to run the
// app: write and publish devotionals, look after people's accounts, choose moderators, and see
// a log of everything administrators have looked at or changed.
//
// Who is an administrator: the roles table (by sign-in email). The first time it's needed it is
// filled from the ADMIN_EMAILS setting, so the people listed there stay administrators; after that
// the table decides, and moderators can be added and removed from the Studio.
//
// Published devotionals are served at /v1/devotionals/index.json and /v1/devotionals/<id>.json,
// in exactly the shape of the website's static files, so the website and desktop app can read them
// from here first and see a publish straight away, without a new deploy.

import { fail, int } from "./http.js";

const now = () => new Date().toISOString();
const ID = /^[a-z0-9-]{2,60}$/;
const USER_ID = /^[A-Za-z0-9_.:-]{1,80}$/;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const MAX_DEVOTIONAL = 1024 * 1024;
export const SITE = "https://nas-bible-reader.pages.dev";

// ---------------------------------------------------------------- who is an administrator

let seeded = false;
async function seedRoles(env) {
  if (seeded) return;
  const n = await env.DB.prepare("SELECT count(*) AS n FROM roles").first();
  if (!n.n) {
    const emails = String(env.ADMIN_EMAILS || "").toLowerCase().split(/[\s,]+/).filter(Boolean);
    const t = now();
    if (emails.length) await env.DB.batch(emails.map((e) =>
      env.DB.prepare("INSERT OR IGNORE INTO roles (email, role, granted_by, granted_at) VALUES (?1, 'admin', 'setup', ?2)").bind(e, t)));
  }
  seeded = true;
}

export async function isAdmin(env, user) {
  if (!user || !user.email) return false;
  await seedRoles(env);
  return !!(await env.DB.prepare("SELECT 1 FROM roles WHERE email = ?1 AND role = 'admin'").bind(String(user.email).toLowerCase()).first());
}

export async function requireAdmin(env, user) {
  if (!(await isAdmin(env, user))) fail(403, "not_admin", "This is only for Friend Family Ministries administrators.");
  return user;
}

export async function isBanned(env, userId) {
  const r = await env.DB.prepare("SELECT banned FROM user_flags WHERE user_id = ?1").bind(userId).first();
  return !!(r && r.banned);
}

async function log(env, admin, action, target = "", detail = "") {
  await env.DB.prepare("INSERT INTO audit (at, actor, action, target, detail) VALUES (?1, ?2, ?3, ?4, ?5)")
    .bind(now(), String(admin.email || admin.id), action, String(target).slice(0, 200), String(detail).slice(0, 1000)).run();
}

// ---------------------------------------------------------------- devotional shape
// Mirrors Devotional Studio: known keys in a fixed order, empty optional fields left out,
// anything else (audio, introduction, parts, type, year…) kept as it was.

const TOP_ORDER = ["id", "title", "subtitle", "tagline", "lede", "source", "author", "category", "tags"];
const TOP_OPTIONAL = new Set(["subtitle", "tagline", "lede", "source", "category", "tags"]);
export const CATEGORIES = ["Topics", "Seasons", "Bible journeys", "Classics"];
const DAY_ORDER = ["day", "chapter", "title", "theme", "reading", "keyVerse", "jesus", "openingPrayer",
  "reflection", "question", "turn", "todo", "prayer"];
const DAY_OPTIONAL = new Set(["theme", "openingPrayer", "question", "turn", "todo"]);
const SUMMARY_KEYS = ["title", "subtitle", "tagline", "lede", "category", "author", "year", "type", "tags"];
const DEFAULT_AUTHOR = "Friend Family Ministries";

const clean = (v) => (typeof v === "string" ? v.trim() : v);
export function cleanTags(v) {
  const items = typeof v === "string" ? v.split(",") : Array.isArray(v) ? v : [];
  const out = [];
  for (const t of items) {
    const s = String(t).replace(/\s+/g, " ").trim().toLowerCase();
    if (s && !out.includes(s)) out.push(s);
  }
  return out;
}

const empty = (v) => v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length);

export function normalize(dev) {
  if (!dev || typeof dev !== "object" || Array.isArray(dev)) fail(400, "bad_devotional", "That isn't a devotional.");
  const out = {};
  for (const k of TOP_ORDER) {
    let v = k === "tags" ? cleanTags(dev[k]) : clean(dev[k]);
    if (k === "category" && !CATEGORIES.includes(v)) v = null;
    if (TOP_OPTIONAL.has(k) && empty(v)) continue;
    out[k] = v ?? "";
  }
  if (!out.author) out.author = DEFAULT_AUTHOR;
  for (const [k, v] of Object.entries(dev)) if (!(k in out) && !TOP_ORDER.includes(k) && k !== "days") out[k] = v;
  if (dev.type === "daily") { if (dev.days) out.days = dev.days; return out; }
  const days = [];
  (Array.isArray(dev.days) ? dev.days : []).forEach((d0, i) => {
    const d = { ...(d0 || {}), day: i + 1 };
    if (typeof d.reflection === "string") d.reflection = d.reflection.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
    const nd = {};
    for (const k of DAY_ORDER) {
      if (!(k in d)) continue;
      let v = clean(d[k]);
      if (DAY_OPTIONAL.has(k) && empty(v)) continue;
      if (k === "reading" && !v) continue;
      if (k === "keyVerse" || k === "jesus") v = { ref: clean((v || {}).ref || ""), text: clean((v || {}).text || "") };
      nd[k] = v;
    }
    for (const [k, v] of Object.entries(d)) if (!(k in nd) && !DAY_ORDER.includes(k)) nd[k] = v;
    days.push(nd);
  });
  out.days = days;
  return out;
}

export function summary(dev) {
  const m = {};
  for (const k of SUMMARY_KEYS) if (!empty(dev[k])) m[k] = dev[k];
  if (dev.type !== "daily") {
    m.days = (dev.days || []).length;
    m.terms = (dev.days || []).map((d) => `${d.title || ""} ${d.theme || ""}`).join(" ");
  }
  return m;
}

// What must be filled in before a devotional can go on the website.
export function problems(dev) {
  const out = [];
  if (!String(dev.title || "").trim()) out.push("The devotional needs a title.");
  if (dev.type === "daily") return out;
  if (!(dev.days || []).length) out.push("Add at least one day.");
  for (const d of dev.days || []) {
    const need = [];
    if (!String(d.title || "").trim()) need.push("a title");
    if (!d.reading && !d.chapter) need.push("a reading");
    if (!String((d.keyVerse || {}).text || "").trim()) need.push("today's verse");
    if (!String((d.jesus || {}).text || "").trim()) need.push("the words of Jesus");
    if (!(d.reflection || []).length) need.push("a reflection");
    if (!String(d.prayer || "").trim()) need.push("a closing prayer");
    if (need.length) out.push(`Day ${d.day} needs ` + (need.length > 1 ? need.slice(0, -1).join(", ") + " and " + need.at(-1) : need[0]) + ".");
  }
  return out;
}

function readDevotional(body, id) {
  const dev = normalize(body && body.devotional);
  dev.id = id;
  const text = JSON.stringify(dev);
  if (text.length > MAX_DEVOTIONAL) fail(413, "too_large", "That devotional is too large.");
  return dev;
}

const parse = (s) => (s ? JSON.parse(s) : null);
const pretty = (dev) => JSON.stringify(dev, null, 1) + "\n";

// ---------------------------------------------------------------- public: published devotionals

const PUBLIC = { "Cache-Control": "public, max-age=30, s-maxage=30" };

const siteOf = (env) => String(env.DEVOTIONALS_SITE || SITE).replace(/\/+$/, "");

// The website's copy of a devotional file (/v1/devotionals/x → <site>/data/devotionals/x), for
// anything the Studio doesn't have: the month files of the classics, or before the first import.
async function staticFile(env, request, path, fetcher = fetch) {
  const rest = path.slice("/v1/devotionals/".length);
  if (!/^[a-z0-9-]{2,60}(\/[0-9]{2})?\.json$|^index\.json$/.test(rest)) return null;
  if (env.ASSETS) {
    const u = new URL(request.url); u.pathname = path; u.search = "";
    const r = await env.ASSETS.fetch(new Request(u.toString(), { method: "GET" }));
    if (r.ok) return r;
  }
  try {
    const r = await fetcher(`${siteOf(env)}/data/devotionals/${rest}`, { cf: { cacheTtl: 60 } });
    if (!r.ok) return null;
    return new Response(r.body, { status: 200, headers: { "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=60, s-maxage=60" } });
  } catch { return null; }
}

// The Studio's published devotionals, in Studio order, then any devotional from the static files
// that the Studio doesn't know about yet (so publishing one before importing hides nothing).
export async function publicIndex(env, request) {
  const { results } = await env.DB.prepare("SELECT id, published FROM devotionals ORDER BY position, id").all();
  const known = new Set(results.map((r) => r.id));
  const out = { devotionals: [], meta: {} };
  for (const r of results) if (r.published) { out.devotionals.push(r.id); out.meta[r.id] = summary(JSON.parse(r.published)); }
  if (!results.length) return null;
  const s = request && (await staticFile(env, request, "/v1/devotionals/index.json"));
  if (s) {
    try {
      const idx = await s.json();
      for (const id of idx.devotionals || []) if (!known.has(id)) { out.devotionals.push(id); if (idx.meta && idx.meta[id]) out.meta[id] = idx.meta[id]; }
    } catch {}
  }
  return out;
}

// GET /v1/devotionals/index.json and /v1/devotionals/<id>.json. Falls back to the static copy
// that ships with the API (and the website) for anything the Studio doesn't have.
export async function publicDevotional(env, request, path) {
  const name = path.slice("/v1/devotionals/".length);
  if (name === "index.json") {
    const idx = await publicIndex(env, request);
    if (idx) return { body: idx, headers: PUBLIC };
  } else {
    const m = /^([a-z0-9-]{2,60})\.json$/.exec(name);
    if (m) {
      const r = await env.DB.prepare("SELECT published FROM devotionals WHERE id = ?1").bind(m[1]).first();
      if (r && r.published) return { body: JSON.parse(r.published), headers: PUBLIC };
      if (r) fail(404, "not_found", "That devotional isn't published.");
    }
  }
  const s = await staticFile(env, request, path);   // month files of the classics, or not in the Studio yet
  if (s) return { response: s };
  fail(404, "not_found", "There's no devotional there.");
}

// ---------------------------------------------------------------- Studio: devotionals

function listRow(r) {
  const draft = JSON.parse(r.draft), pub = parse(r.published);
  return {
    id: r.id, title: r.title, category: r.category, type: draft.type || "guided", position: r.position,
    days: draft.type === "daily" ? null : (draft.days || []).length,
    published: !!pub, changed: !!pub && JSON.stringify(pub) !== JSON.stringify(draft),
    updated_at: r.updated_at, updated_by: r.updated_by, published_at: r.published_at,
  };
}

export async function listDevotionals(env) {
  const { results } = await env.DB.prepare("SELECT * FROM devotionals ORDER BY position, id").all();
  return { devotionals: results.map(listRow), categories: CATEGORIES };
}

async function getRow(env, id) {
  if (!ID.test(id)) fail(400, "bad_id", "That isn't a devotional id.");
  return env.DB.prepare("SELECT * FROM devotionals WHERE id = ?1").bind(id).first();
}

export async function getDevotional(env, id) {
  const r = await getRow(env, id);
  if (!r) fail(404, "not_found", "There's no devotional with that id.");
  const { results } = await env.DB.prepare(
    "SELECT id, published_at, published_by FROM devotional_versions WHERE devotional_id = ?1 ORDER BY id DESC LIMIT 50").bind(id).all();
  const draft = JSON.parse(r.draft);
  return { ...listRow(r), draft, published_json: parse(r.published), versions: results, problems: problems(draft) };
}

export async function saveDevotional(env, admin, id, body) {
  const dev = readDevotional(body, id);
  const t = now();
  const r = await getRow(env, id);
  if (r) {
    if (body.updated_at && body.updated_at !== r.updated_at)
      fail(409, "changed", "Someone else saved this devotional since you opened it. Reload to see their changes.");
    await env.DB.prepare("UPDATE devotionals SET draft = ?2, title = ?3, category = ?4, updated_at = ?5, updated_by = ?6 WHERE id = ?1")
      .bind(id, JSON.stringify(dev), dev.title || "", dev.category || null, t, admin.email).run();
  } else {
    const max = await env.DB.prepare("SELECT max(position) AS p FROM devotionals").first();
    await env.DB.prepare(
      "INSERT INTO devotionals (id, title, category, draft, position, updated_at, updated_by) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)")
      .bind(id, dev.title || "", dev.category || null, JSON.stringify(dev), (max.p || 0) + 1, t, admin.email).run();
    await log(env, admin, "create_devotional", id, dev.title);
  }
  return { saved: true, updated_at: t, problems: problems(dev) };
}

export async function publishDevotional(env, admin, id) {
  const r = await getRow(env, id);
  if (!r) fail(404, "not_found", "There's no devotional with that id.");
  const dev = JSON.parse(r.draft);
  const todo = problems(dev);
  if (todo.length) fail(400, "not_ready", todo.join(" "));
  const t = now(), text = JSON.stringify(dev);
  await env.DB.batch([
    env.DB.prepare("UPDATE devotionals SET published = ?2, published_at = ?3, published_by = ?4 WHERE id = ?1").bind(id, text, t, admin.email),
    env.DB.prepare("INSERT INTO devotional_versions (devotional_id, json, published_at, published_by) VALUES (?1, ?2, ?3, ?4)").bind(id, text, t, admin.email),
  ]);
  await log(env, admin, "publish", id, dev.title);
  return { published: true, url: `${SITE}/devotionals/${id}` };
}

export async function unpublishDevotional(env, admin, id) {
  const r = await getRow(env, id);
  if (!r) fail(404, "not_found", "There's no devotional with that id.");
  await env.DB.prepare("UPDATE devotionals SET published = NULL WHERE id = ?1").bind(id).run();
  await log(env, admin, "unpublish", id, r.title);
  return { published: false };
}

export async function deleteDevotional(env, admin, id) {
  const r = await getRow(env, id);
  if (!r) fail(404, "not_found", "There's no devotional with that id.");
  if (r.published) fail(400, "published", "Take it off the website first, then delete it.");
  await env.DB.batch([
    env.DB.prepare("DELETE FROM devotionals WHERE id = ?1").bind(id),
    env.DB.prepare("DELETE FROM devotional_versions WHERE devotional_id = ?1").bind(id),
  ]);
  await log(env, admin, "delete_devotional", id, r.title);
  return { deleted: true };
}

export async function getVersion(env, id, vid) {
  const v = await env.DB.prepare("SELECT * FROM devotional_versions WHERE devotional_id = ?1 AND id = ?2").bind(id, vid).first();
  if (!v) fail(404, "not_found", "That version isn't there.");
  return { id: v.id, published_at: v.published_at, published_by: v.published_by, devotional: JSON.parse(v.json) };
}

// Bring an older published version back as the draft (publish it again to make it live).
export async function restoreVersion(env, admin, id, body) {
  const vid = int(body.version, { min: 1 });
  if (!vid || Number.isNaN(vid)) fail(400, "bad_version", "Choose a version.");
  const v = await getVersion(env, id, vid);
  const t = now();
  await env.DB.prepare("UPDATE devotionals SET draft = ?2, title = ?3, category = ?4, updated_at = ?5, updated_by = ?6 WHERE id = ?1")
    .bind(id, JSON.stringify(v.devotional), v.devotional.title || "", v.devotional.category || null, t, admin.email).run();
  await log(env, admin, "restore_version", id, `version ${vid}`);
  return { restored: true, updated_at: t };
}

export async function reorder(env, admin, body) {
  const ids = Array.isArray(body.ids) ? body.ids.filter((x) => typeof x === "string" && ID.test(x)) : [];
  if (!ids.length) fail(400, "bad_order", "Send the devotional ids in order.");
  await env.DB.batch(ids.map((id, i) => env.DB.prepare("UPDATE devotionals SET position = ?2 WHERE id = ?1").bind(id, i + 1)));
  await log(env, admin, "reorder", "", ids.join(","));
  return { ok: true };
}

// Copy the devotionals that are live on the website (DEVOTIONALS_SITE, normally the public site)
// into the Studio (never overwrites one that's
// already here unless force is set). Readers see no change: they become the published versions.
export async function importFromSite(env, admin, body, fetcher = fetch) {
  const site = siteOf(env);
  const get = async (p) => { const r = await fetcher(site + p, { cf: { cacheTtl: 0 } }); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.json(); };
  const index = await get("/data/devotionals/index.json");
  const ids = (Array.isArray(index) ? index : index.order || index.devotionals || []).map((x) => (typeof x === "object" ? x.id : x)).filter((x) => ID.test(x || ""));
  const done = [], skipped = [], failed = [];
  const t = now();
  let pos = 0;
  for (const id of ids) {
    pos += 1;
    const have = await getRow(env, id);
    if (have && !body.force) { skipped.push(id); continue; }
    let dev;
    try { dev = normalize(await get(`/data/devotionals/${id}.json`)); dev.id = id; } catch (e) { failed.push(id); continue; }
    const text = JSON.stringify(dev);
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO devotionals (id, title, category, draft, published, position, updated_at, updated_by, published_at, published_by) " +
        "VALUES (?1, ?2, ?3, ?4, ?4, ?5, ?6, ?7, ?6, ?7) ON CONFLICT (id) DO UPDATE SET title = ?2, category = ?3, draft = ?4, published = ?4, " +
        "position = ?5, updated_at = ?6, updated_by = ?7, published_at = ?6, published_by = ?7"
      ).bind(id, dev.title || "", dev.category || null, text, pos, t, admin.email),
      env.DB.prepare("INSERT INTO devotional_versions (devotional_id, json, published_at, published_by) VALUES (?1, ?2, ?3, ?4)").bind(id, text, t, admin.email),
    ]);
    done.push(id);
  }
  await log(env, admin, "import_devotionals", site, `imported ${done.length}, skipped ${skipped.length}, failed ${failed.length}`);
  return { imported: done, skipped, failed };
}

// ---------------------------------------------------------------- people

const COLLS = ["bookmarks", "highlights", "notes", "plans", "prayer", "reading_days", "settings", "devotionals"];

function serviceKey(env) { return env.SUPABASE_SERVICE_ROLE_KEY || ""; }

async function supabaseUsers(env, fetcher) {
  if (!serviceKey(env) || !env.SUPABASE_URL) return null;
  const out = [];
  for (let page = 1; page <= 20; page++) {
    const r = await fetcher(`${env.SUPABASE_URL.replace(/\/+$/, "")}/auth/v1/admin/users?page=${page}&per_page=500`, {
      headers: { apikey: serviceKey(env), Authorization: `Bearer ${serviceKey(env)}` },
    });
    if (!r.ok) fail(502, "supabase", "Couldn't read the sign-in list from Supabase.");
    const j = await r.json();
    const users = j.users || [];
    out.push(...users);
    if (users.length < 500) break;
  }
  return out;
}

const providerOf = (u) => (u.app_metadata && (u.app_metadata.provider || (u.app_metadata.providers || [])[0])) || "email";

export async function listUsers(env, admin, url, fetcher = fetch) {
  const q = String(url.searchParams.get("q") || "").trim().toLowerCase();
  const { results: rows } = await env.DB.prepare(
    `SELECT u.id, u.email, u.name, u.created_at, u.seen_at, p.handle, p.name AS display_name, coalesce(f.banned, 0) AS banned
     FROM users u LEFT JOIN profiles p ON p.user_id = u.id LEFT JOIN user_flags f ON f.user_id = u.id`).all();
  const { results: counts } = await env.DB.prepare(
    "SELECT user_id, collection, count(*) AS n FROM records WHERE deleted = 0 GROUP BY user_id, collection").all();
  const { results: posts } = await env.DB.prepare("SELECT user_id, count(*) AS n FROM posts GROUP BY user_id").all();
  const { results: roles } = await env.DB.prepare("SELECT email FROM roles WHERE role = 'admin'").all();
  const admins = new Set(roles.map((r) => String(r.email).toLowerCase()));
  const byId = new Map();
  for (const r of rows) byId.set(r.id, {
    id: r.id, email: r.email, name: r.name, handle: r.handle || null, display_name: r.display_name || null,
    created_at: r.created_at, seen_at: r.seen_at, banned: !!r.banned, provider: null, confirmed: null, last_sign_in: null,
    counts: Object.fromEntries(COLLS.map((c) => [c, 0])), posts: 0, synced: true,
  });
  for (const c of counts) { const u = byId.get(c.user_id); if (u && c.collection in u.counts) u.counts[c.collection] = c.n; }
  for (const p of posts) { const u = byId.get(p.user_id); if (u) u.posts = p.n; }
  const auth = await supabaseUsers(env, fetcher);
  if (auth) for (const a of auth) {
    let u = byId.get(a.id);
    if (!u) {
      u = { id: a.id, email: a.email, name: (a.user_metadata || {}).name || (a.user_metadata || {}).full_name || null, handle: null, display_name: null,
        created_at: a.created_at, seen_at: null, banned: false, counts: Object.fromEntries(COLLS.map((c) => [c, 0])), posts: 0, synced: false };
      byId.set(a.id, u);
    }
    u.provider = providerOf(a); u.confirmed = !!(a.email_confirmed_at || a.confirmed_at); u.last_sign_in = a.last_sign_in_at || null;
    if (!u.email) u.email = a.email;
  }
  let users = [...byId.values()].map((u) => ({ ...u, admin: !!u.email && admins.has(String(u.email).toLowerCase()) }));
  if (q) users = users.filter((u) => [u.email, u.name, u.handle, u.display_name, u.id].some((x) => x && String(x).toLowerCase().includes(q)));
  users.sort((a, b) => String(b.seen_at || b.last_sign_in || b.created_at || "").localeCompare(String(a.seen_at || a.last_sign_in || a.created_at || "")));
  await log(env, admin, "list_users", "", q ? `search: ${q}` : "");
  return { users, total: users.length, supabase: !!auth };
}

export async function getUser(env, admin, id) {
  if (!USER_ID.test(id)) fail(400, "bad_id", "That isn't a user id.");
  const u = await env.DB.prepare(
    `SELECT u.*, p.handle, p.name AS display_name, p.created_at AS profile_created, f.banned, f.note
     FROM users u LEFT JOIN profiles p ON p.user_id = u.id LEFT JOIN user_flags f ON f.user_id = u.id WHERE u.id = ?1`).bind(id).first();
  const { results: recs } = await env.DB.prepare(
    "SELECT collection, id, updated_at, deleted, data FROM records WHERE user_id = ?1 ORDER BY collection, updated_at DESC").bind(id).all();
  const data = Object.fromEntries(COLLS.map((c) => [c, []]));
  for (const r of recs) if (!r.deleted) (data[r.collection] ||= []).push(JSON.parse(r.data));
  const { results: posts } = await env.DB.prepare(
    `SELECT p.id, p.kind, p.visibility, p.body, p.data, p.hidden, p.created_at,
       (SELECT count(*) FROM reports r WHERE r.post_id = p.id) AS reports
     FROM posts p WHERE p.user_id = ?1 ORDER BY p.id DESC LIMIT 500`).bind(id).all();
  const { results: fr } = await env.DB.prepare(
    `SELECT f.status, f.requester, p.handle, p.name FROM friendships f
     JOIN profiles p ON p.user_id = CASE WHEN f.requester = ?1 THEN f.addressee ELSE f.requester END
     WHERE f.requester = ?1 OR f.addressee = ?1`).bind(id).all();
  const { results: bl } = await env.DB.prepare(
    "SELECT p.handle, p.name, b.created_at FROM blocks b JOIN profiles p ON p.user_id = b.blocked WHERE b.blocker = ?1").bind(id).all();
  let comments = [];
  try {   // comments arrive with the Community update; the table may not exist yet
    comments = (await env.DB.prepare("SELECT id, post_id, body, created_at, deleted FROM comments WHERE user_id = ?1 ORDER BY id DESC LIMIT 500").bind(id).all()).results;
  } catch { comments = []; }
  let auth = null;
  if (serviceKey(env) && env.SUPABASE_URL) {
    const r = await fetch(`${env.SUPABASE_URL.replace(/\/+$/, "")}/auth/v1/admin/users/${encodeURIComponent(id)}`, {
      headers: { apikey: serviceKey(env), Authorization: `Bearer ${serviceKey(env)}` } });
    if (r.ok) { const a = await r.json(); auth = { provider: providerOf(a), confirmed: !!(a.email_confirmed_at || a.confirmed_at), created_at: a.created_at, last_sign_in: a.last_sign_in_at, email: a.email }; }
  }
  if (!u && !auth) fail(404, "not_found", "There's nobody with that id.");
  await log(env, admin, "view_user", id, (u && u.email) || (auth && auth.email) || "");
  return {
    user: {
      id, email: (u && u.email) || (auth && auth.email) || null, name: u && u.name, created_at: (u && u.created_at) || (auth && auth.created_at),
      seen_at: u && u.seen_at, handle: u && u.handle, display_name: u && u.display_name, banned: !!(u && u.banned), note: (u && u.note) || "",
      admin: !!(u && u.email) && (await isAdmin(env, { email: u.email })), auth,
    },
    data,
    community: {
      posts: posts.map((p) => ({ ...p, data: JSON.parse(p.data || "{}"), hidden: !!p.hidden })),
      comments,
      friends: fr.filter((f) => f.status === "accepted").map((f) => ({ handle: f.handle, name: f.name })),
      requests_in: fr.filter((f) => f.status === "pending" && f.requester !== id).map((f) => ({ handle: f.handle, name: f.name })),
      requests_out: fr.filter((f) => f.status === "pending" && f.requester === id).map((f) => ({ handle: f.handle, name: f.name })),
      blocked: bl,
    },
  };
}

export async function banUser(env, admin, id, body, on) {
  if (!USER_ID.test(id)) fail(400, "bad_id", "That isn't a user id.");
  await env.DB.prepare(
    "INSERT INTO user_flags (user_id, banned, note, updated_at, updated_by) VALUES (?1, ?2, ?3, ?4, ?5) " +
    "ON CONFLICT (user_id) DO UPDATE SET banned = ?2, note = ?3, updated_at = ?4, updated_by = ?5"
  ).bind(id, on ? 1 : 0, String((body && body.note) || "").slice(0, 500), now(), admin.email).run();
  await log(env, admin, on ? "ban" : "unban", id, (body && body.note) || "");
  return { banned: !!on };
}

export async function deletePostAsAdmin(env, admin, id) {
  const pid = int(id, { min: 1 });
  if (!pid || Number.isNaN(pid)) fail(400, "bad_id", "Unknown post.");
  const post = await env.DB.prepare("SELECT user_id, body FROM posts WHERE id = ?1").bind(pid).first();
  if (!post) fail(404, "not_found", "That post is gone.");
  const stmts = [
    env.DB.prepare("DELETE FROM posts WHERE id = ?1").bind(pid),
    env.DB.prepare("DELETE FROM reactions WHERE post_id = ?1").bind(pid),
    env.DB.prepare("DELETE FROM reports WHERE post_id = ?1").bind(pid),
  ];
  await env.DB.batch(stmts);
  try { await env.DB.prepare("DELETE FROM comments WHERE post_id = ?1").bind(pid).run(); } catch {}
  try { await env.DB.prepare("DELETE FROM mentions WHERE post_id = ?1").bind(pid).run(); } catch {}
  await log(env, admin, "delete_post", `${post.user_id} post ${pid}`, String(post.body || "").slice(0, 200));
  return { deleted: true };
}

// Delete everything an account has saved here, and (with the Supabase key set) the sign-in too.
export async function deleteUser(env, admin, id, body, fetcher = fetch) {
  if (!USER_ID.test(id)) fail(400, "bad_id", "That isn't a user id.");
  const u = await env.DB.prepare("SELECT email FROM users WHERE id = ?1").bind(id).first();
  if (u && u.email && u.email.toLowerCase() === String(admin.email || "").toLowerCase()) fail(400, "self", "You can't delete your own account here.");
  const db = env.DB;
  await db.batch([
    db.prepare("DELETE FROM records WHERE user_id = ?1").bind(id),
    db.prepare("DELETE FROM reactions WHERE user_id = ?1 OR post_id IN (SELECT id FROM posts WHERE user_id = ?1)").bind(id),
    db.prepare("DELETE FROM reports WHERE user_id = ?1 OR post_id IN (SELECT id FROM posts WHERE user_id = ?1)").bind(id),
    db.prepare("DELETE FROM posts WHERE user_id = ?1").bind(id),
    db.prepare("DELETE FROM friendships WHERE requester = ?1 OR addressee = ?1").bind(id),
    db.prepare("DELETE FROM blocks WHERE blocker = ?1 OR blocked = ?1").bind(id),
    db.prepare("DELETE FROM profiles WHERE user_id = ?1").bind(id),
    db.prepare("DELETE FROM user_flags WHERE user_id = ?1").bind(id),
    db.prepare("DELETE FROM users WHERE id = ?1").bind(id),
  ]);
  for (const q of ["DELETE FROM comments WHERE user_id = ?1 OR post_id NOT IN (SELECT id FROM posts)", "DELETE FROM notif_seen WHERE user_id = ?1", "DELETE FROM church_members WHERE user_id = ?1", "DELETE FROM mentions WHERE user_id = ?1 OR by_user = ?1 OR post_id NOT IN (SELECT id FROM posts)"])
    try { await db.prepare(q).bind(id).run(); } catch {}   // tables from the Community update
  let signIn = "kept";
  if (body && body.sign_in && serviceKey(env) && env.SUPABASE_URL) {
    const r = await fetcher(`${env.SUPABASE_URL.replace(/\/+$/, "")}/auth/v1/admin/users/${encodeURIComponent(id)}`, {
      method: "DELETE", headers: { apikey: serviceKey(env), Authorization: `Bearer ${serviceKey(env)}` } });
    signIn = r.ok ? "deleted" : "failed";
  }
  await log(env, admin, "delete_user", id, `${(u && u.email) || ""}; sign-in ${signIn}`);
  return { deleted: true, sign_in: signIn };
}

// ---------------------------------------------------------------- moderators and the log

export async function moderators(env) {
  await seedRoles(env);
  const { results } = await env.DB.prepare("SELECT email, role, granted_by, granted_at FROM roles ORDER BY granted_at").all();
  return { moderators: results };
}

export async function grant(env, admin, body) {
  const email = String(body.email || "").trim().toLowerCase();
  if (!EMAIL.test(email)) fail(400, "bad_email", "Enter the email address they sign in with.");
  await seedRoles(env);
  await env.DB.prepare("INSERT OR IGNORE INTO roles (email, role, granted_by, granted_at) VALUES (?1, 'admin', ?2, ?3)").bind(email, admin.email, now()).run();
  await log(env, admin, "grant", email);
  return moderators(env);
}

export async function revoke(env, admin, email) {
  email = String(email || "").trim().toLowerCase();
  await seedRoles(env);
  const n = await env.DB.prepare("SELECT count(*) AS n FROM roles WHERE role = 'admin'").first();
  const has = await env.DB.prepare("SELECT 1 FROM roles WHERE email = ?1").bind(email).first();
  if (!has) fail(404, "not_found", "That address isn't a moderator.");
  if (n.n <= 1) fail(400, "last_admin", "There has to be at least one administrator.");
  await env.DB.prepare("DELETE FROM roles WHERE email = ?1").bind(email).run();
  await log(env, admin, "revoke", email);
  return moderators(env);
}

export async function auditLog(env, url) {
  const before = int(url.searchParams.get("before"), { min: 1, fallback: 2 ** 53 - 1 });
  if (Number.isNaN(before)) fail(400, "bad_cursor", "Bad page.");
  const { results } = await env.DB.prepare("SELECT * FROM audit WHERE id < ?1 ORDER BY id DESC LIMIT 101").bind(before).all();
  const more = results.length > 100;
  const entries = results.slice(0, 100);
  return { entries, next: more ? entries[entries.length - 1].id : null };
}

export function setupState(env) {
  return { supabase_key: !!serviceKey(env) };
}

export const _test = { reset() { seeded = false; } };
