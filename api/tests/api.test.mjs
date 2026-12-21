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

let dev, keys;
before(async () => {
  keys = createServer((req, res) => {
    if (req.url === "/auth/v1/.well-known/jwks.json") { res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify({ keys: [jwk] })); }
    else { res.statusCode = 404; res.end(); }
  }).listen(KEYS_PORT);
  if (process.env.API_RUNNING) { for (let i = 0; i < 60; i++) { try { if ((await fetch(API + "/v1/health")).ok) return; } catch {} await new Promise((r) => setTimeout(r, 500)); } throw new Error("no API"); }
  dev = spawn("npx", ["wrangler", "dev", "--local", "--port", String(PORT), "--var", `SUPABASE_URL:http://127.0.0.1:${KEYS_PORT}`],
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
