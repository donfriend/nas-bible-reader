// End-to-end tests: runs the real Worker locally (wrangler dev) against a local D1 with the
// Bible loaded, and a stand-in for Supabase's public sign-in keys.
//   npm run build && node scripts/bible-sql.mjs && (load it, see README) && npm test
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { generateKeyPairSync, sign, randomUUID } from "node:crypto";

const PORT = 8799, KEYS_PORT = 8798, ISS = `http://127.0.0.1:${KEYS_PORT}/auth/v1`;
const API = `http://127.0.0.1:${PORT}`;
const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "test-key", alg: "ES256", use: "sig" };
const other = generateKeyPairSync("ec", { namedCurve: "P-256" });

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
function token(sub, extra = {}, key = privateKey) {
  const h = b64({ alg: "ES256", kid: "test-key", typ: "JWT" });
  const now = Math.floor(Date.now() / 1000);
  const p = b64({ sub, aud: "authenticated", iss: ISS, exp: now + 600, iat: now, email: `${sub}@example.org`, ...extra });
  const sig = sign("sha256", Buffer.from(`${h}.${p}`), { key, dsaEncoding: "ieee-p1363" }).toString("base64url");
  return `${h}.${p}.${sig}`;
}

// A stand-in for the website's devotional files (the static copy the API falls back to).
const SITE_FILES = {
  "/data/devotionals/index.json": { devotionals: ["the-turn", "daily-light"], meta: { "the-turn": { title: "The Turn", days: 1 }, "daily-light": { title: "Daily Light", type: "daily" } } },
  "/data/devotionals/the-turn.json": { id: "the-turn", title: "The Turn", author: "Nathan", days: [{ day: 1, title: "Turn", reading: { label: "Luke 15", book: 42, chapter: 15 },
    keyVerse: { ref: "Luke 15:20", text: "And he arose" }, jesus: { ref: "Luke 15:7", text: "joy shall be in heaven" }, reflection: ["One."], prayer: "Amen." }] },
  "/data/devotionals/daily-light.json": { id: "daily-light", title: "Daily Light", type: "daily", year: 1875 },
  "/data/devotionals/daily-light/01.json": { month: 1, days: [] },
};

let dev, keys;
before(async () => {
  keys = createServer((req, res) => {
    if (req.url === "/auth/v1/.well-known/jwks.json") { res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify({ keys: [jwk] })); }
    else if (SITE_FILES[req.url]) { res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(SITE_FILES[req.url])); }
    else { res.statusCode = 404; res.end(); }
  }).listen(KEYS_PORT);
  if (process.env.API_RUNNING) { for (let i = 0; i < 60; i++) { try { if ((await fetch(API + "/v1/health")).ok) return; } catch {} await new Promise((r) => setTimeout(r, 500)); } throw new Error("no API"); }
  dev = spawn("npx", ["wrangler", "dev", "--local", "--port", String(PORT), "--var", `SUPABASE_URL:http://127.0.0.1:${KEYS_PORT}`,
    "--var", `DEVOTIONALS_SITE:http://127.0.0.1:${KEYS_PORT}`],
    { cwd: new URL("..", import.meta.url).pathname, env: { ...process.env, WRANGLER_SEND_METRICS: "false" }, stdio: ["ignore", "pipe", "pipe"], detached: true });
  let log = "";
  dev.stdout.on("data", (d) => (log += d)); dev.stderr.on("data", (d) => (log += d));
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(API + "/v1/health")).ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("wrangler dev didn't start:\n" + log);
});
after(() => {
  if (dev) { try { process.kill(-dev.pid, "SIGTERM"); } catch {} }
  if (keys) { keys.closeAllConnections(); keys.close(); }
});

const get = async (path, init) => { const r = await fetch(API + path, init); return [r.status, await r.json(), r]; };
const post = (path, body, tok) => get(path, { method: "POST", headers: { "Content-Type": "application/json", ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: JSON.stringify(body) });

test("index lists the endpoints", async () => {
  const [s, j] = await get("/v1");
  assert.equal(s, 200);
  assert.equal(j.name, "NAS Bible Reader API");
  assert.ok(j.endpoints["POST /v1/sync"]);
});

test("static content is served with CORS", async () => {
  const r = await fetch(API + "/v1/text/kjv/43/3.json");
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("access-control-allow-origin"), "*");
  const ch = await r.json();
  assert.match(ch[15][1], /For God so loved the world/);
  assert.equal((await fetch(API + "/v1/meta.json")).status, 200);
});

test("unknown paths are a JSON 404", async () => {
  const [s, j] = await get("/v1/nothing-here");
  assert.equal(s, 404);
  assert.equal(j.error.code, "not_found");
});

test("passage lookup", async () => {
  let [s, j] = await get("/v1/passage?ref=" + encodeURIComponent("John 3:16-17"));
  assert.equal(s, 200);
  assert.equal(j.reference, "John 3:16–17");
  assert.equal(j.verses.length, 2);
  [s, j] = await get("/v1/passage?ref=ps23&t=web");
  assert.equal(s, 200);
  assert.equal(j.book_name, "Psalms");
  assert.equal(j.verses.length, 6);
  [s, j] = await get("/v1/passage?ref=Hezekiah 4");
  assert.equal(s, 400);
  assert.equal(j.error.code, "bad_reference");
});

test("search finds every form of a word", async () => {
  const [s, j] = await get("/v1/search?q=divorce");
  assert.equal(s, 200);
  assert.ok(j.total >= 10, `divorce: ${j.total}`);   // divorce, divorced, divorcement
  const [, go] = await get("/v1/search?q=went&limit=1");
  const [, went] = await get("/v1/search?q=go&limit=1");
  assert.ok(went.total > 1000 && go.total > 1000);
  const [, love] = await get("/v1/search?q=love&book=62");
  assert.ok(love.results.every((r) => r.book === 62) && love.total > 20);
  assert.equal(Object.keys(love.books).join(), "62");
});

test("search phrases, any, scope and prefix fallback", async () => {
  let [, j] = await get("/v1/search?q=" + encodeURIComponent('"in the beginning"'));
  assert.equal(j.mode, "phrase");
  assert.ok(j.results.some((r) => r.book === 1 && r.chapter === 1 && r.verse === 1));
  assert.ok(j.results.some((r) => r.book === 43 && r.chapter === 1 && r.verse === 1));
  [, j] = await get("/v1/search?q=grace&scope=ot");
  assert.ok(j.results.every((r) => r.book <= 39));
  [, j] = await get("/v1/search?q=nebuchad");
  assert.equal(j.mode, "prefix");
  assert.ok(j.total > 50 && j.note);
  const [s, e] = await get("/v1/search?q=love&mode=bogus");
  assert.equal(s, 400);
  assert.equal(e.error.code, "bad_mode");
  [, j] = await get("/v1/search?q=" + encodeURIComponent('love" OR NEAR(x'));
  assert.ok(j.total >= 0);   // stray quotes and FTS keywords can't break the query
});

test("accounts need a valid sign-in", async () => {
  let [s, j] = await get("/v1/me");
  assert.equal(s, 401);
  [s, j] = await get("/v1/me", { headers: { Authorization: `Bearer ${token("u-bad", {}, other.privateKey)}` } });
  assert.equal(s, 401);
  [s, j] = await get("/v1/me", { headers: { Authorization: `Bearer ${token("u-old", { exp: 1000 })}` } });
  assert.equal(s, 401);
  assert.equal(j.error.code, "token_expired");
  [s, j] = await get("/v1/me", { headers: { Authorization: `Bearer ${token("u-iss", { iss: "https://evil.example/auth/v1" })}` } });
  assert.equal(s, 401);
});

test("sync between two devices, newest change wins, deletes sync, users are separate", async () => {
  const me = token("user-" + randomUUID()), you = token("user-" + randomUUID());
  const id = randomUUID(), t1 = new Date(Date.now() - 60000).toISOString(), t2 = new Date(Date.now() - 30000).toISOString();

  // Device A, offline for a while, sends a note.
  let [s, a] = await post("/v1/sync", { since: 0, changes: { notes: [{ id, updated_at: t1, deleted: false, book_id: 43, chapter: 3, verse: 16, text: "first" }] } }, me);
  assert.equal(s, 200, JSON.stringify(a));
  assert.equal(a.changes.notes[0].text, "first");

  // Device B edits it later; device A then sends an older edit, which loses.
  [, a] = await post("/v1/sync", { since: a.cursor, changes: { notes: [{ id, updated_at: t2, text: "second", book_id: 43, chapter: 3, verse: 16 }] } }, me);
  await post("/v1/sync", { since: 0, changes: { notes: [{ id, updated_at: t1, text: "stale", book_id: 43, chapter: 3, verse: 16 }] } }, me);
  let [, b] = await post("/v1/sync", { since: 0 }, me);
  assert.equal(b.changes.notes.length, 1);
  assert.equal(b.changes.notes[0].text, "second");

  // Nothing new since the cursor.
  const [, c] = await post("/v1/sync", { since: b.cursor }, me);
  assert.deepEqual(c.changes, {});

  // Delete syncs as a record.
  await post("/v1/sync", { since: b.cursor, changes: { notes: [{ id, updated_at: new Date().toISOString(), deleted: true }] } }, me);
  [, b] = await post("/v1/sync", { since: b.cursor }, me);
  assert.equal(b.changes.notes[0].deleted, true);
  let [, m] = await get("/v1/me", { headers: { Authorization: `Bearer ${me}` } });
  assert.equal(m.counts.notes, 0);

  // Another person sees none of it.
  const [, y] = await post("/v1/sync", { since: 0 }, you);
  assert.deepEqual(y.changes, {});

  // Devotional progress (website and desktop share ids like dv-the-turn-5).
  [s, a] = await post("/v1/sync", { since: b.cursor, changes: { devotionals: [{ id: "dv-the-turn-5", updated_at: new Date().toISOString(), devotional: "the-turn", day: 5, done: true, journal: "Lord, teach me." }] } }, me);
  assert.equal(s, 200);
  [, b] = await post("/v1/sync", { since: 0 }, me);
  assert.equal(b.changes.devotionals[0].id, "dv-the-turn-5");
  assert.equal(b.changes.devotionals[0].journal, "Lord, teach me.");

  // Bad input is refused.
  [s] = await post("/v1/sync", { changes: { passwords: [] } }, me);
  assert.equal(s, 400);
  [s] = await post("/v1/sync", { changes: { notes: [{ id: "x", updated_at: "2999-01-01T00:00:00Z" }] } }, me);
  assert.equal(s, 400);
  [s] = await post("/v1/sync", { changes: { notes: [{ id: "../../etc", updated_at: t1 }] } }, me);
  assert.equal(s, 400);

  // Delete everything.
  [s] = await get("/v1/me", { method: "DELETE", headers: { Authorization: `Bearer ${me}` } });
  assert.equal(s, 200);
  [, b] = await post("/v1/sync", { since: 0 }, me);
  assert.deepEqual(b.changes, {});
});

test("friends and the post feed", async () => {
  const id = () => "user-" + randomUUID();
  const a = token(id(), { email: "ann@example.org" }), b = token(id(), { email: "ben@example.org" }), c = token(id(), { email: "cal@example.org" });
  const H = (t) => ({ Authorization: `Bearer ${t}` });
  const call = (t, method, path, body) => get(path, { method, headers: { ...H(t), "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const tag = randomUUID().slice(0, 6);

  // Profiles first.
  let [s, j] = await call(a, "GET", "/v1/feed");
  assert.equal(s, 409); assert.equal(j.error.code, "profile_required");
  [s] = await call(a, "POST", "/v1/profile", { handle: "x", name: "Ann" });
  assert.equal(s, 400);
  assert.equal((await call(a, "POST", "/v1/profile", { handle: "ann_" + tag, name: "Ann" }))[0], 200);
  assert.equal((await call(b, "POST", "/v1/profile", { handle: "ben_" + tag, name: "Ben" }))[0], 200);
  assert.equal((await call(c, "POST", "/v1/profile", { handle: "cal_" + tag, name: "Cal" }))[0], 200);
  [s, j] = await call(c, "POST", "/v1/profile", { handle: "ann_" + tag, name: "Copy" });
  assert.equal(s, 409);

  // Find and add a friend.
  [, j] = await call(a, "GET", "/v1/users?q=ben_" + tag);
  assert.equal(j.users[0].handle, "ben_" + tag);
  [, j] = await call(a, "POST", "/v1/friends/request", { handle: "ben_" + tag });
  assert.equal(j.status, "requested");
  [, j] = await call(b, "GET", "/v1/friends");
  assert.equal(j.incoming[0].handle, "ann_" + tag);
  [, j] = await call(b, "POST", "/v1/friends/respond", { handle: "ann_" + tag, accept: true });
  assert.equal(j.status, "friends");

  // Posts: friends-only reaches friends, not strangers; public reaches everyone.
  [s, j] = await call(a, "POST", "/v1/posts", { kind: "verse", body: "Love this", data: { book: 43, chapter: 3, verse: 16, text: "For God so loved the world", ref: "John 3:16" } });
  assert.equal(s, 201);
  const friendPost = j.id;
  [, j] = await call(a, "POST", "/v1/posts", { kind: "prayer", body: "Pray for my mum", visibility: "public" });
  const publicPost = j.id;
  [, j] = await call(b, "GET", "/v1/feed");
  assert.deepEqual(j.posts.map((p) => p.id).filter((x) => x === friendPost || x === publicPost).sort(), [friendPost, publicPost].sort());
  [, j] = await call(c, "GET", "/v1/feed");
  assert.ok(!j.posts.some((p) => p.id === friendPost));
  [, j] = await call(c, "GET", "/v1/feed?scope=public");
  assert.ok(j.posts.some((p) => p.id === publicPost) && !j.posts.some((p) => p.id === friendPost));
  [s] = await call(c, "POST", `/v1/posts/${friendPost}/react`, { kind: "amen" });
  assert.equal(s, 404);                                   // can't react to what you can't see

  // Reactions.
  [, j] = await call(b, "POST", `/v1/posts/${publicPost}/react`, { kind: "prayed" });
  assert.equal(j.count, 1);
  [, j] = await call(a, "GET", "/v1/feed?scope=mine");
  assert.equal(j.posts.find((p) => p.id === publicPost).prayed, 1);

  // Only the author deletes; blocking hides both ways and ends the friendship.
  [s] = await call(b, "DELETE", `/v1/posts/${friendPost}`);
  assert.equal(s, 403);
  await call(b, "POST", "/v1/blocks", { handle: "ann_" + tag });
  [, j] = await call(b, "GET", "/v1/feed?scope=public");
  assert.ok(!j.posts.some((p) => p.id === publicPost));
  [, j] = await call(a, "GET", "/v1/friends");
  assert.equal(j.friends.length, 0);
  [s] = await call(a, "POST", "/v1/friends/request", { handle: "ben_" + tag });
  assert.equal(s, 404);

  // Reports hide a public post after three people report it.
  const d = token(id()), e = token(id());
  await call(d, "POST", "/v1/profile", { handle: "dee_" + tag, name: "Dee" });
  await call(e, "POST", "/v1/profile", { handle: "eve_" + tag, name: "Eve" });
  for (const t of [c, d, e]) await call(t, "POST", `/v1/posts/${publicPost}/report`, { reason: "spam" });
  [, j] = await call(c, "GET", "/v1/feed?scope=public");
  assert.ok(!j.posts.some((p) => p.id === publicPost));

  // Author removes their own post.
  [s] = await call(a, "DELETE", `/v1/posts/${friendPost}`);
  assert.equal(s, 200);
});

test("reactions: one per person, switching, and older apps' amen", async () => {
  const id = () => "user-" + randomUUID();
  const a = token(id()), b = token(id());
  const call = (t, method, path, body) => get(path, { method, headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const tag = randomUUID().slice(0, 6);
  await call(a, "POST", "/v1/profile", { handle: "ra_" + tag, name: "Ra" });
  await call(b, "POST", "/v1/profile", { handle: "rb_" + tag, name: "Rb" });
  let [, j] = await call(a, "POST", "/v1/posts", { kind: "text", body: "Thank you, Lord", visibility: "public" });
  const pid = j.id;
  [, j] = await call(b, "POST", `/v1/posts/${pid}/react`, { kind: "amen" });          // an older app
  assert.equal(j.counts.amen, 1); assert.equal(j.reaction, "amen");
  [, j] = await call(b, "POST", `/v1/posts/${pid}/react`, { kind: "love" });          // switches
  assert.equal(j.counts.amen, 0); assert.equal(j.counts.love, 1); assert.equal(j.reaction, "love");
  [, j] = await call(b, "POST", `/v1/posts/${pid}/react`, { kind: "prayed" });        // separate
  assert.equal(j.counts.prayed, 1); assert.equal(j.reaction, "love");
  [, j] = await call(a, "POST", `/v1/posts/${pid}/react`, { kind: "praise" });
  [, j] = await call(b, "GET", "/v1/feed?scope=public");
  const p = j.posts.find((x) => x.id === pid);
  assert.deepEqual(p.counts, { amen: 0, love: 1, praise: 1, encouraged: 0, prayed: 1 });
  assert.equal(p.reaction, "love"); assert.equal(p.amens, 0); assert.equal(p.comments, 0);
  [, j] = await call(b, "POST", `/v1/posts/${pid}/react`, { kind: "love", on: false });
  assert.equal(j.counts.love, 0); assert.equal(j.reaction, null);
  [, j] = await call(b, "POST", `/v1/posts/${pid}/react`, { kind: "nonsense" });      // unknown kinds count as Amen
  assert.equal(j.kind, "amen");
});

test("comments follow the post's visibility, blocks and ownership", async () => {
  const id = () => "user-" + randomUUID();
  const a = token(id()), b = token(id()), c = token(id());
  const call = (t, method, path, body) => get(path, { method, headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const tag = randomUUID().slice(0, 6);
  for (const [t, h] of [[a, "ca_"], [b, "cb_"], [c, "cc_"]]) await call(t, "POST", "/v1/profile", { handle: h + tag, name: h });
  await call(a, "POST", "/v1/friends/request", { handle: "cb_" + tag });
  await call(b, "POST", "/v1/friends/respond", { handle: "ca_" + tag, accept: true });
  let [s, j] = await call(a, "POST", "/v1/posts", { kind: "text", body: "Friends only" });
  const friendsPost = j.id;
  [, j] = await call(a, "POST", "/v1/posts", { kind: "text", body: "For everyone", visibility: "public" });
  const publicPost = j.id;

  // Friends can comment on friends-only posts; strangers can't see or comment.
  [s, j] = await call(b, "POST", `/v1/posts/${friendsPost}/comments`, { body: "Amen to this" });
  assert.equal(s, 201); const bc = j.comment.id;
  [s] = await call(c, "POST", `/v1/posts/${friendsPost}/comments`, { body: "hi" });
  assert.equal(s, 404);
  [s] = await call(c, "GET", `/v1/posts/${friendsPost}/comments`);
  assert.equal(s, 404);
  [s] = await call(b, "POST", `/v1/posts/${friendsPost}/comments`, { body: "   " });
  assert.equal(s, 400);
  [s] = await call(b, "POST", `/v1/posts/${friendsPost}/comments`, { body: "x".repeat(1001) });
  assert.equal(s, 400);

  // Anyone can comment on a public post; listing is oldest first, with the newest few on request.
  for (const [t, words] of [[c, "one"], [b, "two"], [a, "three"], [c, "four"]]) await call(t, "POST", `/v1/posts/${publicPost}/comments`, { body: words });
  [, j] = await call(a, "GET", `/v1/posts/${publicPost}/comments`);
  assert.deepEqual(j.comments.map((x) => x.body), ["one", "two", "three", "four"]);
  assert.equal(j.total, 4);
  [, j] = await call(a, "GET", `/v1/posts/${publicPost}/comments?last=2`);
  assert.deepEqual(j.comments.map((x) => x.body), ["three", "four"]);
  // Delete is only for your own comment; the post's author gets "remove" on others'.
  assert.deepEqual(j.comments.map((x) => [x.can_delete, x.can_moderate]), [[true, false], [false, true]]);
  [, j] = await call(b, "GET", `/v1/posts/${publicPost}/comments`);
  assert.ok(j.comments.every((x) => x.can_delete === x.mine && !x.can_moderate));
  // A moderator never sees can_delete on someone else's post or comment, only can_moderate.
  const mod = token(id(), { email: "nfriend.developer@gmail.com" });
  await call(mod, "POST", "/v1/profile", { handle: "md_" + tag, name: "Mod" });
  [, j] = await call(mod, "GET", "/v1/feed?scope=public");
  const seen = j.posts.find((x) => x.id === publicPost);
  assert.equal(seen.can_delete, false); assert.equal(seen.can_moderate, true);
  [, j] = await call(mod, "GET", `/v1/posts/${publicPost}/comments`);
  assert.ok(j.comments.every((x) => x.can_delete === false && x.can_moderate === true));
  [, j] = await call(a, "GET", "/v1/feed?scope=public");
  assert.equal(j.posts.find((x) => x.id === publicPost).can_moderate, false);   // your own post: Delete, not remove
  [, j] = await call(b, "GET", "/v1/feed?scope=public");
  assert.equal(j.posts.find((x) => x.id === publicPost).comments, 4);

  // Writers delete their own; the post's author can delete any on their post; others can't.
  [, j] = await call(b, "GET", `/v1/posts/${publicPost}/comments`);
  const cOne = j.comments.find((x) => x.body === "one").id, cTwo = j.comments.find((x) => x.body === "two").id;
  [s] = await call(b, "DELETE", `/v1/comments/${cOne}`);
  assert.equal(s, 403);
  [s] = await call(b, "DELETE", `/v1/comments/${cTwo}`);
  assert.equal(s, 200);
  [s] = await call(a, "DELETE", `/v1/comments/${cOne}`);
  assert.equal(s, 200);
  [, j] = await call(a, "GET", `/v1/posts/${publicPost}/comments`);
  assert.deepEqual(j.comments.map((x) => x.body), ["three", "four"]);

  // Blocking hides the blocked person's comments, and they can't comment on the blocker's posts.
  await call(a, "POST", "/v1/blocks", { handle: "cc_" + tag });
  [, j] = await call(a, "GET", `/v1/posts/${publicPost}/comments`);
  assert.deepEqual(j.comments.map((x) => x.body), ["three"]);
  [s] = await call(c, "POST", `/v1/posts/${publicPost}/comments`, { body: "again" });
  assert.equal(s, 404);

  // Deleting a post removes its comments.
  [s] = await call(a, "DELETE", `/v1/posts/${friendsPost}`);
  assert.equal(s, 200);
  [s] = await call(b, "DELETE", `/v1/comments/${bc}`);
  assert.equal(s, 404);
});

test("notifications: friend requests, acceptances, comments and reactions", async () => {
  const id = () => "user-" + randomUUID();
  const a = token(id()), b = token(id()), c = token(id());
  const call = (t, method, path, body) => get(path, { method, headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const tag = randomUUID().slice(0, 6);
  for (const [t, h] of [[a, "na_"], [b, "nb_"], [c, "nc_"]]) await call(t, "POST", "/v1/profile", { handle: h + tag, name: h });
  let [, j] = await call(a, "GET", "/v1/notifications");
  assert.equal(j.unread, 0); assert.deepEqual(j.items, []);

  await call(b, "POST", "/v1/friends/request", { handle: "na_" + tag });
  [, j] = await call(a, "GET", "/v1/notifications");
  assert.equal(j.requests, 1); assert.equal(j.items[0].type, "friend_request"); assert.equal(j.items[0].from.handle, "nb_" + tag);
  await call(a, "POST", "/v1/notifications/seen");
  [, j] = await call(a, "GET", "/v1/notifications");
  assert.equal(j.unread, 1);                                   // an unanswered request stays until answered
  await call(a, "POST", "/v1/friends/respond", { handle: "nb_" + tag, accept: true });
  [, j] = await call(b, "GET", "/v1/notifications");
  assert.equal(j.items[0].type, "friend_accepted");

  [, j] = await call(a, "POST", "/v1/posts", { kind: "text", body: "Thankful today", visibility: "public" });
  const pid = j.id;
  await call(b, "POST", `/v1/posts/${pid}/comments`, { body: "Me too!" });
  await call(b, "POST", `/v1/posts/${pid}/react`, { kind: "praise" });
  await call(c, "POST", `/v1/posts/${pid}/react`, { kind: "praise" });
  await call(a, "POST", `/v1/posts/${pid}/comments`, { body: "my own comment" });   // not a notification
  [, j] = await call(a, "GET", "/v1/notifications");
  const types = j.items.map((x) => x.type);
  assert.ok(types.includes("comment") && types.includes("reaction") && !types.includes("friend_request"));
  assert.equal(j.items.find((x) => x.type === "reaction").count, 2);
  assert.equal(j.items.filter((x) => x.type === "comment").length, 1);
  assert.equal(j.unread, 2);
  await call(a, "POST", "/v1/notifications/seen");
  [, j] = await call(a, "GET", "/v1/notifications");
  assert.equal(j.unread, 0); assert.ok(j.items.length >= 2);
  // Blocked people don't show up.
  await call(a, "POST", "/v1/blocks", { handle: "nc_" + tag });
  [, j] = await call(a, "GET", "/v1/notifications");
  assert.equal(j.items.find((x) => x.type === "reaction").count, 1);
});

// ---------- Devotional Studio and administration ----------
const ADMIN = () => token("admin-1", { email: "nfriend.developer@gmail.com" });
const auth = (tok) => ({ headers: { Authorization: `Bearer ${tok}` } });
const del = (path, tok) => get(path, { method: "DELETE", ...auth(tok) });
const sampleDev = (title = "Test Week") => ({
  title, category: "Topics", tags: "Hope, hope, Peace",
  days: [{ title: "Day one", reading: { label: "John 3", book: 43, chapter: 3 }, keyVerse: { ref: "John 3:16", text: "For God so loved the world" },
    jesus: { ref: "John 14:27", text: "Peace I leave with you" }, reflection: "First.\n\nSecond.", prayer: "Amen." }],
});

test("devotionals come from the static files until the Studio publishes", async () => {
  let r = await fetch(API + "/v1/devotionals/index.json");
  assert.equal(r.status, 200);
  const idx = await r.json();
  assert.ok(idx.devotionals.includes("the-turn")); assert.ok(idx.meta["the-turn"].title);
  r = await fetch(API + "/v1/devotionals/the-turn.json");
  assert.equal(r.status, 200);
  r = await fetch(API + "/v1/devotionals/daily-light/01.json");
  assert.equal(r.status, 200);
  assert.equal((await fetch(API + "/v1/devotionals/nope.json")).status, 404);
});

test("admin endpoints are only for administrators", async () => {
  let [s, j] = await get("/v1/admin/me", auth(token("plain-1")));
  assert.equal(s, 200); assert.equal(j.admin, false);
  [s, j] = await get("/v1/admin/devotionals", auth(token("plain-1")));
  assert.equal(s, 403); assert.equal(j.error.code, "not_admin");
  [s] = await get("/v1/admin/users");
  assert.equal(s, 401);
  [s, j] = await get("/v1/admin/me", auth(ADMIN()));
  assert.equal(j.admin, true); assert.equal(j.setup.supabase_key, false);
});

test("devotionals: draft, publish, public JSON, versions, unpublish", async () => {
  const tok = ADMIN();
  let [s, j] = await post("/v1/admin/devotionals/test-week", { devotional: sampleDev() }, tok);
  assert.equal(s, 200); assert.deepEqual(j.problems, []);
  [s, j] = await get("/v1/admin/devotionals/test-week", auth(tok));
  assert.equal(j.published, false);
  assert.deepEqual(j.draft.tags, ["hope", "peace"]);
  assert.deepEqual(j.draft.days[0].reflection, ["First.", "Second."]);
  assert.equal(j.draft.author, "Friend Family Ministries");
  // not public until published
  [s] = await get("/v1/devotionals/test-week.json");
  assert.equal(s, 404);
  [s, j] = await post("/v1/admin/devotionals/test-week/publish", {}, tok);
  assert.equal(s, 200);
  [s, j] = await get("/v1/devotionals/test-week.json");
  assert.equal(s, 200); assert.equal(j.title, "Test Week");
  [s, j] = await get("/v1/devotionals/index.json");
  assert.ok(j.devotionals.includes("test-week"));
  assert.ok(j.devotionals.includes("the-turn"), "static devotionals stay listed before an import");
  assert.equal(j.meta["test-week"].days, 1); assert.match(j.meta["test-week"].terms, /Day one/);
  // edit and republish makes a second version; restoring the first brings back the old title
  const first = (await get("/v1/admin/devotionals/test-week", auth(tok)))[1];
  [s] = await post("/v1/admin/devotionals/test-week", { devotional: sampleDev("Changed"), updated_at: "stale" }, tok);
  assert.equal(s, 409);
  [s] = await post("/v1/admin/devotionals/test-week", { devotional: sampleDev("Changed"), updated_at: first.updated_at }, tok);
  assert.equal(s, 200);
  await post("/v1/admin/devotionals/test-week/publish", {}, tok);
  [s, j] = await get("/v1/admin/devotionals/test-week", auth(tok));
  assert.equal(j.versions.length, 2);
  await post("/v1/admin/devotionals/test-week/restore", { version: j.versions[1].id }, tok);
  [s, j] = await get("/v1/admin/devotionals/test-week", auth(tok));
  assert.equal(j.draft.title, "Test Week"); assert.equal(j.changed, true);
  // can't publish an incomplete one; can't delete a published one
  await post("/v1/admin/devotionals/half-done", { devotional: { title: "Half", days: [{ title: "x" }] } }, tok);
  [s, j] = await post("/v1/admin/devotionals/half-done/publish", {}, tok);
  assert.equal(s, 400); assert.match(j.error.message, /Day 1 needs/);
  [s] = await del("/v1/admin/devotionals/test-week", tok);
  assert.equal(s, 400);
  [s] = await post("/v1/admin/devotionals/test-week/unpublish", {}, tok);
  [s] = await get("/v1/devotionals/test-week.json");
  assert.equal(s, 404);
  [s] = await del("/v1/admin/devotionals/test-week", tok);
  assert.equal(s, 200);
  [s] = await del("/v1/admin/devotionals/half-done", tok);
  assert.equal(s, 200);
});

test("import copies the website's devotionals in as published", async () => {
  const tok = ADMIN();
  let [s, j] = await post("/v1/admin/devotionals/import", {}, tok);
  assert.equal(s, 200);
  assert.deepEqual(j.imported.sort(), ["daily-light", "the-turn"]);
  [s, j] = await post("/v1/admin/devotionals/import", {}, tok);
  assert.deepEqual(j.skipped.sort(), ["daily-light", "the-turn"]);
  [s, j] = await get("/v1/admin/devotionals", auth(tok));
  assert.ok(j.devotionals.find((d) => d.id === "the-turn").published);
  [s, j] = await get("/v1/devotionals/index.json");
  assert.deepEqual(j.devotionals.slice(0, 2), ["the-turn", "daily-light"]);
  assert.equal(j.meta["daily-light"].type, "daily"); assert.equal(j.meta["daily-light"].days, undefined);
  // unpublishing takes it off, even though the website still has its copy
  await post("/v1/admin/devotionals/the-turn/unpublish", {}, tok);
  [s] = await get("/v1/devotionals/the-turn.json");
  assert.equal(s, 404);
  [s, j] = await get("/v1/devotionals/index.json");
  assert.ok(!j.devotionals.includes("the-turn"));
  await post("/v1/admin/devotionals/the-turn/publish", {}, tok);
  assert.equal((await fetch(API + "/v1/devotionals/daily-light/01.json")).status, 200);
});

test("users: list, view everything, ban from Community, delete; all logged", async () => {
  const tok = ADMIN(), u = token("member-9");
  await post("/v1/profile", { handle: "member9", name: "Member Nine" }, u);
  await post("/v1/sync", { since: 0, changes: { prayer: [{ id: "p1", updated_at: new Date().toISOString(), text: "Please pray" }] } }, u);
  const [ps, pj] = await post("/v1/posts", { kind: "text", visibility: "public", body: "Hello all" }, u);
  assert.equal(ps, 201);
  let [s, j] = await get("/v1/admin/users?q=member9", auth(tok));
  assert.equal(s, 200);
  const row = j.users.find((x) => x.id === "member-9");
  assert.ok(row); assert.equal(row.counts.prayer, 1); assert.equal(row.posts, 1); assert.equal(j.supabase, false);
  [s, j] = await get("/v1/admin/users/member-9", auth(tok));
  assert.equal(j.data.prayer[0].text, "Please pray");
  assert.equal(j.community.posts[0].body, "Hello all");
  [s] = await post("/v1/admin/users/member-9/ban", { note: "test" }, tok);
  [s, j] = await post("/v1/posts", { kind: "text", visibility: "public", body: "again" }, u);
  assert.equal(s, 403); assert.equal(j.error.code, "blocked");
  await post("/v1/admin/users/member-9/unban", {}, tok);
  [s] = await del(`/v1/admin/posts/${pj.id}`, tok);
  assert.equal(s, 200);
  [s, j] = await del("/v1/admin/users/member-9", tok);
  assert.equal(j.deleted, true); assert.equal(j.sign_in, "kept");
  [s, j] = await get("/v1/admin/audit", auth(tok));
  const actions = j.entries.map((e) => e.action);
  for (const a of ["view_user", "ban", "unban", "delete_post", "delete_user", "publish"]) assert.ok(actions.includes(a), a);
  assert.equal(j.entries[0].actor, "nfriend.developer@gmail.com");
});

test("moderators: grant, use, and never remove the last one", async () => {
  const tok = ADMIN();
  let [s, j] = await get("/v1/admin/moderators", auth(tok));
  assert.ok(j.moderators.some((m) => m.email === "nfriend.developer@gmail.com"));
  [s, j] = await post("/v1/admin/moderators", { email: "helper-2@example.org" }, tok);
  assert.equal(s, 200);
  [s, j] = await get("/v1/admin/me", auth(token("helper-2")));
  assert.equal(j.admin, true);
  [s] = await del("/v1/admin/moderators/helper-2%40example.org", tok);
  assert.equal(s, 200);
  [s, j] = await del("/v1/admin/moderators/nfriend.developer%40gmail.com", tok);
  assert.equal(s, 400); assert.equal(j.error.code, "last_admin");
});

test("@mentions tag friends who can see the post, and notify them", async () => {
  const id = () => "user-" + randomUUID();
  const a = token(id()), b = token(id()), c = token(id());
  const call = (t, method, path, body) => get(path, { method, headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const tag = randomUUID().slice(0, 6);
  for (const [t, h] of [[a, "ma_"], [b, "mb_"], [c, "mc_"]]) await call(t, "POST", "/v1/profile", { handle: h + tag, name: h });
  await call(a, "POST", "/v1/friends/request", { handle: "mb_" + tag });
  await call(b, "POST", "/v1/friends/respond", { handle: "ma_" + tag, accept: true });
  // b is a friend: tagged. c isn't: left as plain text.
  let [s, j] = await call(a, "POST", "/v1/posts", { kind: "text", body: `Praying with @mb_${tag} and @MC_${tag} today` });
  assert.equal(s, 201); assert.deepEqual(j.tagged, ["mb_" + tag]);
  const pid = j.id;
  [, j] = await call(b, "GET", "/v1/notifications");
  const n = j.items.find((x) => x.type === "mention");
  assert.ok(n); assert.equal(n.post, pid); assert.equal(n.from.handle, "ma_" + tag); assert.equal(n.comment, null); assert.ok(n.unread); assert.equal(n.tab, "friends");
  [, j] = await call(c, "GET", "/v1/notifications");
  assert.ok(!j.items.some((x) => x.type === "mention"));
  // In a comment, too; deleting the comment drops the notification.
  [s, j] = await call(a, "POST", `/v1/posts/${pid}/comments`, { body: `@mb_${tag} thank you!` });
  assert.equal(s, 201); assert.deepEqual(j.tagged, ["mb_" + tag]);
  const cid = j.comment.id;
  [, j] = await call(b, "GET", "/v1/notifications");
  assert.equal(j.items.filter((x) => x.type === "mention").length, 2);
  await call(a, "DELETE", `/v1/comments/${cid}`);
  [, j] = await call(b, "GET", "/v1/notifications");
  assert.equal(j.items.filter((x) => x.type === "mention").length, 1);
  // Deleting the post drops it entirely.
  await call(a, "DELETE", `/v1/posts/${pid}`);
  [, j] = await call(b, "GET", "/v1/notifications");
  assert.ok(!j.items.some((x) => x.type === "mention"));
});

test("church spaces: create, join open or by approval, church feed, roles, sharing out", async () => {
  const id = () => "user-" + randomUUID();
  const boss = token("ch-admin-" + randomUUID(), { email: "nfriend.developer@gmail.com" });
  const pastor = token(id()), ann = token(id()), ben = token(id()), out = token(id());
  const call = (t, method, path, body) => get(path, { method, headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const tag = randomUUID().slice(0, 6);
  for (const [t, h] of [[boss, "cboss_"], [pastor, "cpas_"], [ann, "cann_"], [ben, "cben_"], [out, "cout_"]]) await call(t, "POST", "/v1/profile", { handle: h + tag, name: h });
  // Only administrators create churches.
  let [s, j] = await call(pastor, "POST", "/v1/churches", { name: "Nope" });
  assert.equal(s, 403);
  [s, j] = await call(boss, "POST", "/v1/churches", { name: "Crossroads " + tag, code: "XR" + tag.toUpperCase().replace(/[^A-Z0-9]/g, "") + "Q" });
  assert.equal(s, 201); const cid = j.id, code = j.code; assert.equal(j.join_mode, "open");
  // The admin makes the pastor a church admin.
  [s] = await call(boss, "POST", `/v1/churches/${cid}/members`, { handle: "cpas_" + tag, action: "add", role: "admin" });
  assert.equal(s, 200);
  // Open joining by code.
  [s, j] = await call(ann, "GET", `/v1/churches/lookup?code=${code}`);
  assert.equal(s, 200); assert.equal(j.status, null);
  [s, j] = await call(ann, "POST", "/v1/churches/join", { code });
  assert.equal(j.status, "active");
  // Church-only post: members see it in the church feed; it's not in anyone's friends or public feed.
  [s, j] = await call(ann, "POST", "/v1/posts", { kind: "text", body: "Church only", church: cid, visibility: "public" });
  assert.equal(s, 201); const pid = j.id;
  [, j] = await call(pastor, "GET", `/v1/feed?scope=church&church=${cid}`);
  const p = j.posts.find((x) => x.id === pid);
  assert.ok(p); assert.equal(p.visibility, "friends"); assert.equal(p.church.id, cid); assert.ok(p.can_moderate);
  [s] = await call(out, "GET", `/v1/feed?scope=church&church=${cid}`);
  assert.equal(s, 403);
  [, j] = await call(out, "GET", "/v1/feed?scope=public");
  assert.ok(!j.posts.some((x) => x.id === pid));
  [s] = await call(out, "GET", `/v1/posts/${pid}/comments`);
  assert.equal(s, 404);
  // Approval mode: Ben waits, the pastor sees the request and approves.
  [s, j] = await call(pastor, "POST", `/v1/churches/${cid}/settings`, { join_mode: "approval", share_out: true });
  assert.equal(j.join_mode, "approval"); assert.equal(j.share_out, true);
  [, j] = await call(ben, "POST", "/v1/churches/join", { code });
  assert.equal(j.status, "pending");
  [s] = await call(ben, "GET", `/v1/feed?scope=church&church=${cid}`);
  assert.equal(s, 403);
  [, j] = await call(pastor, "GET", "/v1/notifications");
  assert.ok(j.items.some((x) => x.type === "church_request" && x.from.handle === "cben_" + tag));
  [s] = await call(ann, "GET", `/v1/churches/${cid}/members`);
  assert.equal(s, 403);
  await call(pastor, "POST", `/v1/churches/${cid}/members`, { handle: "cben_" + tag, action: "approve" });
  [s] = await call(ben, "GET", `/v1/feed?scope=church&church=${cid}`);
  assert.equal(s, 200);
  // Sharing out is now allowed: a public church post shows for everyone.
  [, j] = await call(ann, "POST", "/v1/posts", { kind: "text", body: "For everyone", church: cid, visibility: "public" });
  const shared = j.id;
  [, j] = await call(out, "GET", "/v1/feed?scope=public");
  assert.ok(j.posts.some((x) => x.id === shared));
  // A church moderator can remove a member's post; the last admin can't leave.
  await call(pastor, "POST", `/v1/churches/${cid}/members`, { handle: "cben_" + tag, action: "role", role: "moderator" });
  [s] = await call(ben, "DELETE", `/v1/posts/${pid}`);
  assert.equal(s, 200);
  [s] = await call(boss, "POST", `/v1/churches/${cid}/leave`);
  assert.equal(s, 200);
  [s, j] = await call(pastor, "POST", `/v1/churches/${cid}/leave`);
  assert.equal(s, 409);
  // Belong to more than one church.
  [, j] = await call(boss, "POST", "/v1/churches", { name: "Second " + tag });
  await call(ann, "POST", "/v1/churches/join", { code: j.code });
  [, j] = await call(ann, "GET", "/v1/churches");
  assert.equal(j.churches.length, 2);
});
