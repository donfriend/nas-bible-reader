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
  // Anything else under /v1 is a static content file; the assets layer answers it before this
  // Worker runs, so reaching here means it doesn't exist.
  fail(404, "not_found", "There's nothing at that address. See /v1 for what's available.");
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try { return await route(request, env, url); } catch (e) { return errorResponse(e); }
  },
};
