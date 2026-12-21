// Two-way sync of everything a reader creates. Works the same for the website, desktop app
// and phone apps, and lets each of them work offline:
//
//   POST /v1/sync  { "since": 0, "changes": { "notes": [ {id, updated_at, deleted, ...}, ... ] } }
//   -> { "cursor": 57, "changes": { "notes": [...], ... }, "more": false }
//
// The device sends what it changed while offline and gets back everything that changed on the
// server after its last cursor. When both sides changed the same record, the newer updated_at
// wins. Deletions are records with deleted: true, so they sync too.

import { fail, int } from "./http.js";

export const COLLECTIONS = ["bookmarks", "highlights", "notes", "plans", "prayer", "reading_days", "settings", "devotionals"];
const MAX_CHANGES = 2000, MAX_RECORD = 64 * 1024, PAGE = 1000;
const ID = /^[A-Za-z0-9_.:-]{1,80}$/;
const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,6})?(Z|[+-]\d\d:\d\d)$/;

function check(collection, r) {
  if (!r || typeof r !== "object" || Array.isArray(r)) fail(400, "bad_record", `Each ${collection} item must be an object.`);
  if (typeof r.id !== "string" || !ID.test(r.id)) fail(400, "bad_record", `A ${collection} item has a missing or invalid id.`);
  if (typeof r.updated_at !== "string" || !ISO.test(r.updated_at) || isNaN(Date.parse(r.updated_at))) fail(400, "bad_record", `A ${collection} item has a missing or invalid updated_at.`);
  const t = Date.parse(r.updated_at);
  if (t > Date.now() + 5 * 60 * 1000) fail(400, "bad_record", "A change is dated in the future. Check this device's clock.");
  const data = JSON.stringify(r);
  if (data.length > MAX_RECORD) fail(413, "too_large", `A ${collection} item is too large.`);
  return { id: r.id, updated_at: new Date(t).toISOString(), deleted: r.deleted ? 1 : 0, data };
}

export async function sync(env, user, body) {
  const since = int(body.since, { min: 0, fallback: 0 });
  if (Number.isNaN(since)) fail(400, "bad_cursor", "since must be a cursor from an earlier sync.");
  const incoming = body.changes || {};
  if (typeof incoming !== "object" || Array.isArray(incoming)) fail(400, "bad_changes", "changes must be an object of collections.");
  const rows = [];
  for (const [collection, list] of Object.entries(incoming)) {
    if (!COLLECTIONS.includes(collection)) fail(400, "bad_collection", `Unknown collection: ${collection}.`);
    if (!Array.isArray(list)) fail(400, "bad_changes", `${collection} must be a list.`);
    for (const r of list) rows.push([collection, check(collection, r)]);
  }
  if (rows.length > MAX_CHANGES) fail(413, "too_many", `Send at most ${MAX_CHANGES} changes at a time.`);

  const db = env.DB;
  if (rows.length) {
    // Reserve a block of sequence numbers, then write every change that is newer than what's stored.
    const { seq: top } = await db.prepare("UPDATE users SET seq = seq + ?2 WHERE id = ?1 RETURNING seq").bind(user.id, rows.length).first();
    let n = top - rows.length;
    const stmts = rows.map(([collection, r]) => db.prepare(
      "INSERT INTO records (user_id, collection, id, updated_at, deleted, data, seq) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7) " +
      "ON CONFLICT (user_id, collection, id) DO UPDATE SET updated_at = excluded.updated_at, deleted = excluded.deleted, " +
      "data = excluded.data, seq = excluded.seq WHERE excluded.updated_at > records.updated_at"
    ).bind(user.id, collection, r.id, r.updated_at, r.deleted, r.data, ++n));
    for (let i = 0; i < stmts.length; i += 100) await db.batch(stmts.slice(i, i + 100));
  }

  const { results } = await db.prepare(
    "SELECT collection, data, seq FROM records WHERE user_id = ?1 AND seq > ?2 ORDER BY seq LIMIT ?3"
  ).bind(user.id, since, PAGE + 1).all();
  const more = results.length > PAGE;
  const page = more ? results.slice(0, PAGE) : results;
  const changes = {};
  for (const r of page) (changes[r.collection] ||= []).push(JSON.parse(r.data));
  const cursor = page.length ? page[page.length - 1].seq : (await db.prepare("SELECT seq FROM users WHERE id = ?1").bind(user.id).first()).seq;
  return { cursor: more ? cursor : Math.max(cursor, since), changes, more };
}

export async function summary(env, user) {
  const { results } = await env.DB.prepare(
    "SELECT collection, count(*) AS n FROM records WHERE user_id = ?1 AND deleted = 0 GROUP BY collection"
  ).bind(user.id).all();
  const counts = Object.fromEntries(COLLECTIONS.map((c) => [c, 0]));
  for (const r of results) counts[r.collection] = r.n;
  return { id: user.id, email: user.email, name: user.name, counts };
}

export async function deleteAll(env, user) {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM records WHERE user_id = ?1").bind(user.id),
    env.DB.prepare("DELETE FROM users WHERE id = ?1").bind(user.id),
    env.DB.prepare("DELETE FROM reactions WHERE user_id = ?1 OR post_id IN (SELECT id FROM posts WHERE user_id = ?1)").bind(user.id),
    env.DB.prepare("DELETE FROM reports WHERE user_id = ?1 OR post_id IN (SELECT id FROM posts WHERE user_id = ?1)").bind(user.id),
    env.DB.prepare("DELETE FROM mentions WHERE user_id = ?1 OR by_user = ?1 OR post_id IN (SELECT id FROM posts WHERE user_id = ?1)").bind(user.id),
    env.DB.prepare("DELETE FROM posts WHERE user_id = ?1").bind(user.id),
    env.DB.prepare("DELETE FROM friendships WHERE requester = ?1 OR addressee = ?1").bind(user.id),
    env.DB.prepare("DELETE FROM blocks WHERE blocker = ?1 OR blocked = ?1").bind(user.id),
    env.DB.prepare("DELETE FROM church_members WHERE user_id = ?1").bind(user.id),
    env.DB.prepare("DELETE FROM profiles WHERE user_id = ?1").bind(user.id),
  ]);
  return { deleted: true };
}
