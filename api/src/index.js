// NAS Bible Reader API, from Friend Family Ministries. Free and open.
//
// Bible content (text, cross-references, history notes, original words, topics, devotionals)
// is served as static JSON under /v1/... straight from Cloudflare's edge. This Worker adds the
// endpoints that need code: search, passage lookup, and accounts with sync.

import { json, errorResponse, fail, readJson, CORS } from "./http.js";
import { passage } from "./content.js";
import { search } from "./search.js";
import { requireUser } from "./auth.js";
import { sync, summary, deleteAll, COLLECTIONS } from "./sync.js";
import * as community from "./community.js";
import * as churches from "./churches.js";
import * as admin from "./admin.js";

const VERSION = "1.0.0";

const PUBLIC_CACHE = { "Cache-Control": "public, max-age=300, s-maxage=86400" };

function index(url) {
  const base = url.origin + "/v1";
  return {
    name: "NAS Bible Reader API", version: VERSION, from: "Friend Family Ministries",
    docs: "https://github.com/nfrienddeveloper/nas-bible-reader-releases/blob/main/API.md",
    content: {
      meta: `${base}/meta.json`,
      chapter: `${base}/text/{translation}/{book}/{chapter}.json`,
      whole_translation: `${base}/text/{translation}/all.json`,
      cross_references: `${base}/xrefs/{book}/{chapter}.json`,
      history: `${base}/history/{book}.json`,
      original_words: `${base}/words/{book}/{chapter}.json`,
      lexicon: `${base}/lex/{G|H}{bucket}.json`,
      topics: `${base}/topics/index.json`,
      doctrines: `${base}/topics/doctrines.json`,
      devotional: `${base}/devo/{month}.json`,
      verse_of_the_day: `${base}/votd.json`,
      audio: "https://nas-bible-audio.pages.dev/kjv/{book}/{chapter}.mp3 (+ .json verse timings)",
    },
    endpoints: {
      "GET /v1/search?q=&t=kjv&mode=all|any|phrase|prefix&book=&scope=ot|nt&limit=&offset=": "Search the Bible",
      "GET /v1/passage?ref=John 3:16-18&t=kjv": "Look up a passage by reference",
      "GET /v1/me": "Your account and how many items you have (sign-in required)",
      "POST /v1/sync": "Send changes made on this device and get changes from your other devices (sign-in required)",
      "DELETE /v1/me": "Delete everything you've saved (sign-in required)",
      "GET|POST /v1/profile": "Your name and @handle",
      "GET /v1/users?q=": "Find people by @handle or name",
      "GET /v1/friends, POST /v1/friends/request|respond, DELETE /v1/friends/{handle}": "Friends",
      "POST|DELETE /v1/blocks": "Block or unblock someone",
      "GET /v1/feed?scope=friends|public|mine|church&church=&before=": "Posts",
      "GET|POST /v1/churches, GET /v1/churches/lookup?code=, POST /v1/churches/join, POST /v1/churches/{id}/leave|settings, GET|POST /v1/churches/{id}/members": "Church spaces",
      "POST /v1/posts, DELETE /v1/posts/{id}, POST /v1/posts/{id}/react|report": "Write, delete, react to or report a post",
      "POST /v1/posts/{id}/react {kind: amen|love|praise|encouraged|prayed, on}": "React: one of 🙏 ❤️ 🙌 💪 per person (another switches it), and \"I prayed\" separately",
      "GET|POST /v1/posts/{id}/comments?last=&after=, DELETE /v1/comments/{id}": "Comments on a post",
      "GET /v1/notifications, POST /v1/notifications/seen": "Friend requests, @mentions, and comments and reactions on your posts",
      "GET /v1/devotionals/index.json, /v1/devotionals/{id}.json": "Published devotionals",
      "/v1/admin/...": "Devotional Studio and account administration (Friend Family Ministries administrators only)",
    },
    collections: COLLECTIONS,
  };
}

async function route(request, env, url) {
  const p = url.pathname.replace(/\/+$/, "") || "/";
  const m = request.method;
  if (m === "OPTIONS") return new Response(null, { status: 204, headers: CORS });

  if (p === "/" || p === "/v1") {
    if (m !== "GET") fail(405, "method", "Use GET.");
    return json(index(url), 200, PUBLIC_CACHE);
  }
  if (p === "/v1/health") return json({ ok: true, version: VERSION, accounts: !!env.SUPABASE_URL }, 200, { "Cache-Control": "no-store" });
  if (p === "/v1/search") {
    if (m !== "GET") fail(405, "method", "Use GET.");
    return json(await search(env, url), 200, PUBLIC_CACHE);
  }
  if (p === "/v1/passage") {
    if (m !== "GET") fail(405, "method", "Use GET.");
    return json(await passage(env, url), 200, PUBLIC_CACHE);
  }
  if (p === "/v1/me") {
    const user = await requireUser(env, request);
    if (m === "GET") return json(await summary(env, user), 200, { "Cache-Control": "no-store" });
    if (m === "DELETE") return json(await deleteAll(env, user), 200, { "Cache-Control": "no-store" });
    fail(405, "method", "Use GET or DELETE.");
  }
  if (p === "/v1/sync") {
    if (m !== "POST") fail(405, "method", "Use POST.");
    const user = await requireUser(env, request);
    const body = await readJson(request, 4 * 1024 * 1024);
    return json(await sync(env, user, body), 200, { "Cache-Control": "no-store" });
  }
  // ---------- friends and the feed ----------
  const NO_STORE = { "Cache-Control": "no-store" };
  if (p === "/v1/profile") {
    const user = await requireUser(env, request);
    if (m === "GET") return json(await community.getProfile(env, user), 200, NO_STORE);
    if (m === "POST") return json(await community.putProfile(env, user, await readJson(request, 8192)), 200, NO_STORE);
    fail(405, "method", "Use GET or POST.");
  }
  if (p === "/v1/users" && m === "GET") return json(await community.searchUsers(env, await requireUser(env, request), url), 200, NO_STORE);
  if (p === "/v1/friends" && m === "GET") return json(await community.friends(env, await requireUser(env, request)), 200, NO_STORE);
  if (p === "/v1/friends/request" && m === "POST") { const u = await requireUser(env, request); return json(await community.requestFriend(env, u, await readJson(request, 4096)), 200, NO_STORE); }
  if (p === "/v1/friends/respond" && m === "POST") { const u = await requireUser(env, request); return json(await community.respondFriend(env, u, await readJson(request, 4096)), 200, NO_STORE); }
  let mm = /^\/v1\/friends\/@?([A-Za-z0-9_]{3,20})$/.exec(p);
  if (mm && m === "DELETE") return json(await community.removeFriend(env, await requireUser(env, request), mm[1]), 200, NO_STORE);
  if (p === "/v1/blocks" && (m === "POST" || m === "DELETE")) { const u = await requireUser(env, request); return json(await community.block(env, u, await readJson(request, 4096), m === "POST"), 200, NO_STORE); }
  if (p === "/v1/churches" && m === "GET") return json(await churches.mine(env, await requireUser(env, request)), 200, NO_STORE);
  if (p === "/v1/churches" && m === "POST") { const u = await requireUser(env, request); return json(await churches.create(env, u, await readJson(request, 4096)), 201, NO_STORE); }
  if (p === "/v1/churches/all" && m === "GET") return json(await churches.all(env, await requireUser(env, request)), 200, NO_STORE);
  if (p === "/v1/churches/lookup" && m === "GET") return json(await churches.lookup(env, await requireUser(env, request), url), 200, NO_STORE);
  if (p === "/v1/churches/join" && m === "POST") { const u = await requireUser(env, request); return json(await churches.join(env, u, await readJson(request, 1024)), 200, NO_STORE); }
  {
    const cm = p.match(/^\/v1\/churches\/(\d+)(?:\/(leave|members|settings))?$/);
    if (cm) {
      const u = await requireUser(env, request);
      if (cm[2] === "leave" && m === "POST") return json(await churches.leave(env, u, cm[1]), 200, NO_STORE);
      if (cm[2] === "members" && m === "GET") return json(await churches.members(env, u, cm[1]), 200, NO_STORE);
      if (cm[2] === "members" && m === "POST") return json(await churches.manage(env, u, cm[1], await readJson(request, 1024)), 200, NO_STORE);
      if (cm[2] === "settings" && m === "POST") return json(await churches.settings(env, u, cm[1], await readJson(request, 4096)), 200, NO_STORE);
    }
  }
  if (p === "/v1/feed" && m === "GET") return json(await community.feed(env, await requireUser(env, request), url), 200, NO_STORE);
  if (p === "/v1/posts" && m === "POST") { const u = await requireUser(env, request); return json(await community.createPost(env, u, await readJson(request, 16384)), 201, NO_STORE); }
  if (p === "/v1/notifications" && m === "GET") return json(await community.notifications(env, await requireUser(env, request)), 200, NO_STORE);
  if (p === "/v1/notifications/seen" && m === "POST") return json(await community.markNotificationsSeen(env, await requireUser(env, request)), 200, NO_STORE);
  mm = /^\/v1\/posts\/(\d+)\/comments$/.exec(p);
  if (mm) {
    const u = await requireUser(env, request);
    if (m === "GET") return json(await community.listComments(env, u, mm[1], url), 200, NO_STORE);
    if (m === "POST") return json(await community.addComment(env, u, mm[1], await readJson(request, 8192)), 201, NO_STORE);
    fail(405, "method", "Use GET or POST.");
  }
  mm = /^\/v1\/comments\/(\d+)$/.exec(p);
  if (mm) {
    if (m !== "DELETE") fail(405, "method", "Use DELETE.");
    return json(await community.deleteComment(env, await requireUser(env, request), mm[1]), 200, NO_STORE);
  }
  mm = /^\/v1\/posts\/(\d+)(?:\/(react|report))?$/.exec(p);
  if (mm) {
    const u = await requireUser(env, request);
    if (!mm[2] && m === "DELETE") return json(await community.deletePost(env, u, mm[1]), 200, NO_STORE);
    if (mm[2] === "react" && m === "POST") return json(await community.react(env, u, mm[1], await readJson(request, 1024)), 200, NO_STORE);
    if (mm[2] === "report" && m === "POST") return json(await community.report(env, u, mm[1], await readJson(request, 2048)), 200, NO_STORE);
    fail(405, "method", "That isn't allowed here.");
  }

  // ---------- published devotionals ----------
  if (p.startsWith("/v1/devotionals/")) {
    if (m !== "GET" && m !== "HEAD") fail(405, "method", "Use GET.");
    const r = await admin.publicDevotional(env, request, p);
    if (r.response) return r.response;
    return json(r.body, 200, r.headers);
  }

  // ---------- Devotional Studio and administration ----------
  if (p === "/v1/admin" || p.startsWith("/v1/admin/")) return json(await adminRoute(request, env, url, p, m), 200, NO_STORE);

  // Anything else under /v1 is a static content file; the assets layer answers it before this
  // Worker runs, so reaching here means it doesn't exist.
  fail(404, "not_found", "There's nothing at that address. See /v1 for what's available.");
}

async function adminRoute(request, env, url, p, m) {
  const user = await requireUser(env, request);
  const sub = p.slice("/v1/admin".length) || "/";
  if (sub === "/me" && m === "GET") return { admin: await admin.isAdmin(env, user), email: user.email, setup: admin.setupState(env) };
  const me = await admin.requireAdmin(env, user);
  const body = () => readJson(request, 2 * 1024 * 1024);
  let mm;
  if (sub === "/devotionals" && m === "GET") return admin.listDevotionals(env);
  if (sub === "/devotionals/import" && m === "POST") return admin.importFromSite(env, me, await body());
  if (sub === "/devotionals/order" && m === "POST") return admin.reorder(env, me, await body());
  if ((mm = /^\/devotionals\/([a-z0-9-]{2,60})$/.exec(sub))) {
    if (m === "GET") return admin.getDevotional(env, mm[1]);
    if (m === "POST") return admin.saveDevotional(env, me, mm[1], await body());
    if (m === "DELETE") return admin.deleteDevotional(env, me, mm[1]);
  }
  if ((mm = /^\/devotionals\/([a-z0-9-]{2,60})\/(publish|unpublish|restore)$/.exec(sub)) && m === "POST") {
    if (mm[2] === "publish") return admin.publishDevotional(env, me, mm[1]);
    if (mm[2] === "unpublish") return admin.unpublishDevotional(env, me, mm[1]);
    return admin.restoreVersion(env, me, mm[1], await body());
  }
  if ((mm = /^\/devotionals\/([a-z0-9-]{2,60})\/versions\/(\d+)$/.exec(sub)) && m === "GET") return admin.getVersion(env, mm[1], +mm[2]);
  if (sub === "/users" && m === "GET") return admin.listUsers(env, me, url);
  if ((mm = /^\/users\/([^/]+)$/.exec(sub))) {
    const id = decodeURIComponent(mm[1]);
    if (m === "GET") return admin.getUser(env, me, id);
    if (m === "DELETE") return admin.deleteUser(env, me, id, Object.fromEntries(url.searchParams));
  }
  if ((mm = /^\/users\/([^/]+)\/(ban|unban)$/.exec(sub)) && m === "POST")
    return admin.banUser(env, me, decodeURIComponent(mm[1]), await body(), mm[2] === "ban");
  if ((mm = /^\/posts\/(\d+)$/.exec(sub)) && m === "DELETE") return admin.deletePostAsAdmin(env, me, mm[1]);
  if (sub === "/moderators" && m === "GET") return admin.moderators(env);
  if (sub === "/moderators" && m === "POST") return admin.grant(env, me, await body());
  if ((mm = /^\/moderators\/([^/]+)$/.exec(sub)) && m === "DELETE") return admin.revoke(env, me, decodeURIComponent(mm[1]));
  if (sub === "/audit" && m === "GET") return admin.auditLog(env, url);
  fail(404, "not_found", "There's nothing at that address.");
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try { return await route(request, env, url); } catch (e) { return errorResponse(e); }
  },
};
