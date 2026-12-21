// Friends and the post feed.
//
// Everyone picks a @handle and a display name. Friends are added by request and accept.
// Posts are text, a verse with a note, a verse image (stored as the verse and the design, and
// drawn again on each device, so no image files are kept) or a prayer request. Each post is for
// friends only (the default) or public. Friends can say "Amen" or "I prayed". Anyone can report a
// public post; three reports hide it until someone looks at it. Blocking someone hides them both
// ways and ends the friendship.
//
// Reactions: each person picks one of 🙏 Amen, ❤️ Love, 🙌 Praise God or 💪 Encouraged per post
// (choosing another switches it), and can separately say "I prayed". Anyone who can see a post can
// comment on it; comments are plain text and follow the post's visibility and blocks.

import { fail, int } from "./http.js";
import { isAdmin, isBanned } from "./admin.js";
import { canSeeChurch, isChurchStaff, joinRequests } from "./churches.js";

const HANDLE = /^[a-z0-9_]{3,20}$/;
const REPORTS_TO_HIDE = 3, POSTS_PER_DAY = 40, PAGE = 20;
const COMMENTS_PER_DAY = 200, COMMENT_MAX = 1000, COMMENTS_PAGE = 50;
export const REACTIONS = ["amen", "love", "praise", "encouraged"];   // one per person per post
const ALL_REACTIONS = [...REACTIONS, "prayed"];                        // "I prayed" is separate
const now = () => new Date().toISOString();


export async function profileOf(env, userId) {
  return env.DB.prepare("SELECT user_id, handle, name FROM profiles WHERE user_id = ?1").bind(userId).first();
}

async function needProfile(env, user) {
  const p = await profileOf(env, user.id);
  if (!p) fail(409, "profile_required", "Choose a name and @handle first.");
  if (await isBanned(env, user.id)) fail(403, "blocked", "Your Community access has been paused. Write to support@friendfamilyministries.org if you think this is a mistake.");
  return p;
}

async function byHandle(env, handle) {
  const h = String(handle || "").replace(/^@/, "").toLowerCase();
  if (!HANDLE.test(h)) fail(400, "bad_handle", "That isn't a valid @handle.");
  const p = await env.DB.prepare("SELECT user_id, handle, name FROM profiles WHERE handle = ?1").bind(h).first();
  if (!p) fail(404, "no_such_user", `Nobody has the handle @${h}.`);
  return p;
}

const pub = (p) => p && { handle: p.handle, name: p.name };

// ---------- profile ----------
export async function getProfile(env, user) {
  const p = await profileOf(env, user.id);
  return { profile: pub(p), admin: (await isAdmin(env, user)) };
}

export async function putProfile(env, user, body) {
  const handle = String(body.handle || "").replace(/^@/, "").trim().toLowerCase();
  const name = String(body.name || "").replace(/\s+/g, " ").trim().slice(0, 40);
  if (!HANDLE.test(handle)) fail(400, "bad_handle", "A @handle is 3 to 20 letters, numbers or underscores.");
  if (name.length < 1) fail(400, "bad_name", "Add your name.");
  const taken = await env.DB.prepare("SELECT user_id FROM profiles WHERE handle = ?1").bind(handle).first();
  if (taken && taken.user_id !== user.id) fail(409, "handle_taken", `@${handle} is taken. Try another.`);
  await env.DB.prepare(
    "INSERT INTO profiles (user_id, handle, name, created_at) VALUES (?1, ?2, ?3, ?4) " +
    "ON CONFLICT (user_id) DO UPDATE SET handle = ?2, name = ?3"
  ).bind(user.id, handle, name, now()).run();
  return { profile: { handle, name } };
}

export async function searchUsers(env, user, url) {
  await needProfile(env, user);
  const q = String(url.searchParams.get("q") || "").replace(/^@/, "").trim().toLowerCase();
  if (q.length < 2) return { users: [] };
  const like = q.replace(/[%_\\]/g, "\\$&") + "%";
  const { results } = await env.DB.prepare(
    "SELECT handle, name FROM profiles WHERE (handle LIKE ?1 ESCAPE '\\' OR name LIKE ?1 ESCAPE '\\') AND user_id != ?2 " +
    "AND user_id NOT IN (SELECT blocked FROM blocks WHERE blocker = ?2) AND user_id NOT IN (SELECT blocker FROM blocks WHERE blocked = ?2) " +
    "ORDER BY handle LIMIT 10"
  ).bind(like, user.id).all();
  return { users: results };
}

// ---------- friends ----------
export async function friends(env, user) {
  const me = await needProfile(env, user);
  const { results } = await env.DB.prepare(
    "SELECT f.requester, f.addressee, f.status, p.handle, p.name FROM friendships f " +
    "JOIN profiles p ON p.user_id = CASE WHEN f.requester = ?1 THEN f.addressee ELSE f.requester END " +
    "WHERE f.requester = ?1 OR f.addressee = ?1 ORDER BY p.name"
  ).bind(user.id).all();
  const out = { me: pub(me), friends: [], incoming: [], outgoing: [] };
  for (const r of results) {
    const who = { handle: r.handle, name: r.name };
    if (r.status === "accepted") out.friends.push(who);
    else if (r.addressee === user.id) out.incoming.push(who);
    else out.outgoing.push(who);
  }
  return out;
}

async function blockedEither(env, a, b) {
  return !!(await env.DB.prepare("SELECT 1 FROM blocks WHERE (blocker = ?1 AND blocked = ?2) OR (blocker = ?2 AND blocked = ?1)").bind(a, b).first());
}

export async function requestFriend(env, user, body) {
  await needProfile(env, user);
  const them = await byHandle(env, body.handle);
  if (them.user_id === user.id) fail(400, "self", "That's you!");
  if (await blockedEither(env, user.id, them.user_id)) fail(404, "no_such_user", "You can't add that person.");
  const back = await env.DB.prepare("SELECT status FROM friendships WHERE requester = ?1 AND addressee = ?2").bind(them.user_id, user.id).first();
  if (back) {   // they already asked: this accepts
    await env.DB.prepare("UPDATE friendships SET status = 'accepted', accepted_at = ?3 WHERE requester = ?1 AND addressee = ?2").bind(them.user_id, user.id, now()).run();
    return { status: "friends" };
  }
  const pending = await env.DB.prepare("SELECT count(*) AS n FROM friendships WHERE requester = ?1 AND status = 'pending'").bind(user.id).first();
  if (pending.n >= 100) fail(429, "too_many", "You have a lot of requests waiting. Try again once some are answered.");
  await env.DB.prepare("INSERT OR IGNORE INTO friendships (requester, addressee, status, created_at) VALUES (?1, ?2, 'pending', ?3)")
    .bind(user.id, them.user_id, now()).run();
  return { status: "requested" };
}

export async function respondFriend(env, user, body) {
  await needProfile(env, user);
  const them = await byHandle(env, body.handle);
  if (body.accept) {
    const r = await env.DB.prepare("UPDATE friendships SET status = 'accepted', accepted_at = ?3 WHERE requester = ?1 AND addressee = ?2 AND status = 'pending'")
      .bind(them.user_id, user.id, now()).run();
    if (!r.meta.changes) fail(404, "no_request", "There's no request from that person.");
    return { status: "friends" };
  }
  await env.DB.prepare("DELETE FROM friendships WHERE requester = ?1 AND addressee = ?2").bind(them.user_id, user.id).run();
  return { status: "declined" };
}

export async function removeFriend(env, user, handle) {
  await needProfile(env, user);
  const them = await byHandle(env, handle);
  await env.DB.prepare("DELETE FROM friendships WHERE (requester = ?1 AND addressee = ?2) OR (requester = ?2 AND addressee = ?1)")
    .bind(user.id, them.user_id).run();
  return { status: "removed" };
}

export async function block(env, user, body, on) {
  await needProfile(env, user);
  const them = await byHandle(env, body.handle);
  if (on) {
    await env.DB.batch([
      env.DB.prepare("INSERT OR IGNORE INTO blocks (blocker, blocked, created_at) VALUES (?1, ?2, ?3)").bind(user.id, them.user_id, now()),
      env.DB.prepare("DELETE FROM friendships WHERE (requester = ?1 AND addressee = ?2) OR (requester = ?2 AND addressee = ?1)").bind(user.id, them.user_id),
    ]);
  } else {
    await env.DB.prepare("DELETE FROM blocks WHERE blocker = ?1 AND blocked = ?2").bind(user.id, them.user_id).run();
  }
  return { blocked: !!on };
}

// ---------- @mentions ----------
// "@handle" in a post or comment tags a friend of the writer who can see that post. Up to 10 per
// post or comment; anyone else's @handle is left as plain text. The tagged person gets a notification.
const MENTION = /(^|[^a-z0-9_@])@([a-z0-9_]{3,20})\b/gi, MENTIONS_MAX = 10;

export function mentionedHandles(text) {
  const out = new Set();
  for (const m of String(text || "").matchAll(MENTION)) { out.add(m[2].toLowerCase()); if (out.size >= MENTIONS_MAX) break; }
  return [...out];
}

async function recordMentions(env, user, post, text, commentId) {
  const handles = mentionedHandles(text);
  if (!handles.length) return [];
  const marks = handles.map((_, i) => `?${i + 3}`).join(",");
  // Friends of the writer, not blocked either way, and (for a friends-only post) the post's author or a friend of theirs.
  const { results } = await env.DB.prepare(
    `SELECT pr.user_id, pr.handle FROM profiles pr
     WHERE pr.handle IN (${marks}) AND pr.user_id != ?1
       AND EXISTS (SELECT 1 FROM friendships f WHERE f.status = 'accepted' AND ((f.requester = ?1 AND f.addressee = pr.user_id) OR (f.addressee = ?1 AND f.requester = pr.user_id)))
       AND pr.user_id NOT IN (SELECT blocked FROM blocks WHERE blocker = ?1) AND pr.user_id NOT IN (SELECT blocker FROM blocks WHERE blocked = ?1)
       AND (?2 = 'public' OR pr.user_id = ?${handles.length + 3} OR EXISTS (SELECT 1 FROM friendships g WHERE g.status = 'accepted'
            AND ((g.requester = ?${handles.length + 3} AND g.addressee = pr.user_id) OR (g.addressee = ?${handles.length + 3} AND g.requester = pr.user_id))))`
  ).bind(user.id, post.visibility, ...handles, post.user_id).all();
  let tagged = results;
  if (post.church_id && post.visibility !== "public") {
    const ok = [];
    for (const r of results) {
      const m = await env.DB.prepare("SELECT 1 FROM church_members WHERE church_id = ?1 AND user_id = ?2 AND status = 'active'").bind(post.church_id, r.user_id).first();
      if (m) ok.push(r);
    }
    tagged = ok;
  }
  if (!tagged.length) return [];
  const at = now();
  await env.DB.batch(tagged.map((r) => env.DB.prepare(
    "INSERT INTO mentions (user_id, by_user, post_id, comment_id, created_at) VALUES (?1, ?2, ?3, ?4, ?5)"
  ).bind(r.user_id, user.id, post.id, commentId ?? null, at)));
  return tagged.map((r) => r.handle);
}

// ---------- posts ----------
const KINDS = ["text", "verse", "image", "prayer"];

function cleanData(kind, d) {
  d = d && typeof d === "object" ? d : {};
  const out = {};
  if (kind === "verse" || kind === "image") {
    const b = int(d.book, { min: 1, max: 66 }), c = int(d.chapter, { min: 1, max: 150 }), v = int(d.verse, { min: 1, max: 176 });
    const v2 = int(d.verse_end, { min: 1, max: 176, fallback: null });
    if ([b, c, v].some((x) => !x)) fail(400, "bad_verse", "Choose a verse to share.");
    Object.assign(out, { book: b, chapter: c, verse: v, verse_end: Number.isNaN(v2) || !v2 || v2 < v ? null : v2 });
    out.translation = /^[a-z]{2,5}$/.test(d.translation || "") ? d.translation : "kjv";
    out.ref = String(d.ref || "").slice(0, 60);
    out.text = String(d.text || "").replace(/\s+/g, " ").trim().slice(0, 1500);
    if (!out.text) fail(400, "bad_verse", "The verse text is missing.");
  }
  if (kind === "image") {
    out.style = int(d.style, { min: 0, max: 999, fallback: 0 }) || 0;
    out.square = d.square !== false;
  }
  return out;
}

export async function createPost(env, user, body) {
  await needProfile(env, user);
  const kind = KINDS.includes(body.kind) ? body.kind : null;
  if (!kind) fail(400, "bad_kind", "Unknown kind of post.");
  let visibility = body.visibility === "public" ? "public" : "friends";
  // A church post: only members can post; "public" (shared with everyone) only if the church allows it.
  let churchId = null;
  if (body.church != null) {
    churchId = int(body.church, { min: 1 });
    if (!churchId || Number.isNaN(churchId)) fail(400, "bad_church", "Unknown church.");
    const ch = await env.DB.prepare("SELECT share_out FROM churches WHERE id = ?1").bind(churchId).first();
    if (!ch) fail(404, "not_found", "That church isn't here.");
    if (!(await canSeeChurch(env, user, churchId))) fail(403, "not_member", "Join this church to post in it.");
    if (!ch.share_out) visibility = "friends";
  }
  const text = String(body.body || "").replace(/\r/g, "").trim().slice(0, 2000);
  if ((kind === "text" || kind === "prayer") && !text) fail(400, "empty", "Write something first.");
  const data = cleanData(kind, body.data);
  const day = new Date(Date.now() - 86400000).toISOString();
  const recent = await env.DB.prepare("SELECT count(*) AS n FROM posts WHERE user_id = ?1 AND created_at > ?2").bind(user.id, day).first();
  if (recent.n >= POSTS_PER_DAY) fail(429, "too_many", "That's a lot of posts today. Try again tomorrow.");
  const r = await env.DB.prepare(
    "INSERT INTO posts (user_id, kind, visibility, body, data, created_at, church_id) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7) RETURNING id"
  ).bind(user.id, kind, visibility, text, JSON.stringify(data), now(), churchId).first();
  const tagged = await recordMentions(env, user, { id: r.id, user_id: user.id, visibility, church_id: churchId }, text, null);
  return { id: r.id, tagged };
}

export async function deletePost(env, user, id) {
  const pid = int(id, { min: 1 });
  if (!pid || Number.isNaN(pid)) fail(400, "bad_id", "Unknown post.");
  const post = await env.DB.prepare("SELECT user_id, church_id FROM posts WHERE id = ?1").bind(pid).first();
  if (!post) fail(404, "not_found", "That post is gone.");
  if (post.user_id !== user.id && !(await isAdmin(env, user)) && !(await isChurchStaff(env, user, post.church_id))) fail(403, "not_yours", "You can only delete your own posts.");
  await env.DB.batch([
    env.DB.prepare("DELETE FROM posts WHERE id = ?1").bind(pid),
    env.DB.prepare("DELETE FROM reactions WHERE post_id = ?1").bind(pid),
    env.DB.prepare("DELETE FROM comments WHERE post_id = ?1").bind(pid),
    env.DB.prepare("DELETE FROM reports WHERE post_id = ?1").bind(pid),
    env.DB.prepare("DELETE FROM mentions WHERE post_id = ?1").bind(pid),
  ]);
  return { deleted: true };
}

export async function feed(env, user, url) {
  await needProfile(env, user);
  const sp = url.searchParams.get("scope");
  const scope = ["public", "mine", "church"].includes(sp) ? sp : "friends";
  let churchId = 0;
  if (scope === "church") {
    churchId = int(url.searchParams.get("church"), { min: 1 });
    if (!churchId || Number.isNaN(churchId)) fail(400, "bad_church", "Unknown church.");
    if (!(await canSeeChurch(env, user, churchId))) fail(403, "not_member", "Join this church to see its posts.");
  }
  const before = int(url.searchParams.get("before"), { min: 1, fallback: 2 ** 53 - 1 });
  if (Number.isNaN(before)) fail(400, "bad_cursor", "Bad page.");
  const notBlocked = "p.user_id NOT IN (SELECT blocked FROM blocks WHERE blocker = ?1) AND p.user_id NOT IN (SELECT blocker FROM blocks WHERE blocked = ?1)";
  const friendIds = "SELECT CASE WHEN requester = ?1 THEN addressee ELSE requester END FROM friendships WHERE status = 'accepted' AND (requester = ?1 OR addressee = ?1)";
  let where;
  // Church-only posts (a church_id and 'friends') show only in that church's feed and in "mine".
  const notChurchOnly = "(p.church_id IS NULL OR p.visibility = 'public')";
  if (scope === "public") where = `p.visibility = 'public' AND p.hidden = 0 AND ${notBlocked}`;
  else if (scope === "mine") where = "p.user_id = ?1";
  else if (scope === "church") where = `p.church_id = ${churchId} AND p.hidden = 0 AND ${notBlocked}`;
  else where = `p.hidden = 0 AND (p.user_id = ?1 OR p.user_id IN (${friendIds})) AND ${notChurchOnly} AND ${notBlocked}`;
  const { results } = await env.DB.prepare(
    `SELECT p.id, p.kind, p.visibility, p.body, p.data, p.created_at, p.user_id, pr.handle, pr.name, p.church_id, ch.name AS church_name,
       (SELECT count(*) FROM reactions r WHERE r.post_id = p.id AND r.kind = 'amen') AS amens,
       (SELECT count(*) FROM reactions r WHERE r.post_id = p.id AND r.kind = 'prayed') AS prayed,
       (SELECT count(*) FROM reactions r WHERE r.post_id = p.id AND r.kind = 'love') AS loves,
       (SELECT count(*) FROM reactions r WHERE r.post_id = p.id AND r.kind = 'praise') AS praises,
       (SELECT count(*) FROM reactions r WHERE r.post_id = p.id AND r.kind = 'encouraged') AS encouraged,
       (SELECT count(*) FROM comments c WHERE c.post_id = p.id AND c.deleted = 0
          AND c.user_id NOT IN (SELECT blocked FROM blocks WHERE blocker = ?1) AND c.user_id NOT IN (SELECT blocker FROM blocks WHERE blocked = ?1)) AS comments,
       (SELECT group_concat(kind) FROM reactions r WHERE r.post_id = p.id AND r.user_id = ?1) AS mine
     FROM posts p JOIN profiles pr ON pr.user_id = p.user_id LEFT JOIN churches ch ON ch.id = p.church_id
     WHERE p.id < ?2 AND ${where} ORDER BY p.id DESC LIMIT ${PAGE + 1}`
  ).bind(user.id, before).all();
  const more = results.length > PAGE;
  const admin = (await isAdmin(env, user));
  const staffOf = new Set((await env.DB.prepare("SELECT church_id FROM church_members WHERE user_id = ?1 AND status = 'active' AND role IN ('admin', 'moderator')")
    .bind(user.id).all()).results.map((r) => r.church_id));
  const posts = results.slice(0, PAGE).map((r) => {
    const reacted = String(r.mine || "").split(",").filter(Boolean);
    return {
      id: r.id, kind: r.kind, visibility: r.visibility, body: r.body, data: JSON.parse(r.data || "{}"), created_at: r.created_at,
      author: { handle: r.handle, name: r.name }, mine: r.user_id === user.id,
      // Delete is only ever for your own post; moderators get a separate "remove" (older apps only know can_delete).
      can_delete: r.user_id === user.id, can_moderate: r.user_id !== user.id && (admin || (r.church_id != null && staffOf.has(r.church_id))),
      church: r.church_id ? { id: r.church_id, name: r.church_name } : null,
      amens: r.amens, prayed: r.prayed, reacted,   // kept for older desktop apps
      counts: { amen: r.amens, love: r.loves, praise: r.praises, encouraged: r.encouraged, prayed: r.prayed },
      reaction: reacted.find((k) => REACTIONS.includes(k)) || null,
      comments: r.comments,
    };
  });
  return { scope, posts, next: more ? posts[posts.length - 1].id : null };
}

async function visiblePost(env, user, pid) {
  const p = await env.DB.prepare("SELECT id, user_id, visibility, hidden, church_id FROM posts WHERE id = ?1").bind(pid).first();
  if (!p || p.hidden) fail(404, "not_found", "That post is gone.");
  if (p.user_id === user.id) return p;
  if (await blockedEither(env, user.id, p.user_id)) fail(404, "not_found", "That post is gone.");
  if (p.visibility === "public") return p;
  if (p.church_id) { if (await canSeeChurch(env, user, p.church_id)) return p; fail(404, "not_found", "That post is gone."); }
  const f = await env.DB.prepare(
    "SELECT 1 FROM friendships WHERE status = 'accepted' AND ((requester = ?1 AND addressee = ?2) OR (requester = ?2 AND addressee = ?1))"
  ).bind(user.id, p.user_id).first();
  if (!f) fail(404, "not_found", "That post is gone.");
  return p;
}

export async function react(env, user, id, body) {
  await needProfile(env, user);
  const pid = int(id, { min: 1 });
  if (!pid || Number.isNaN(pid)) fail(400, "bad_id", "Unknown post.");
  const kind = ALL_REACTIONS.includes(body.kind) ? body.kind : "amen";   // older apps send amen/prayed
  await visiblePost(env, user, pid);
  if (body.on === false) {
    await env.DB.prepare("DELETE FROM reactions WHERE post_id = ?1 AND user_id = ?2 AND kind = ?3").bind(pid, user.id, kind).run();
  } else if (REACTIONS.includes(kind)) {   // one reaction per person: choosing another switches it
    await env.DB.batch([
      env.DB.prepare(`DELETE FROM reactions WHERE post_id = ?1 AND user_id = ?2 AND kind IN (${REACTIONS.map((k) => `'${k}'`).join(",")}) AND kind != ?3`).bind(pid, user.id, kind),
      env.DB.prepare("INSERT OR IGNORE INTO reactions (post_id, user_id, kind, created_at) VALUES (?1, ?2, ?3, ?4)").bind(pid, user.id, kind, now()),
    ]);
  } else {
    await env.DB.prepare("INSERT OR IGNORE INTO reactions (post_id, user_id, kind, created_at) VALUES (?1, ?2, ?3, ?4)").bind(pid, user.id, kind, now()).run();
  }
  const { results } = await env.DB.prepare("SELECT kind, count(*) AS n FROM reactions WHERE post_id = ?1 GROUP BY kind").bind(pid).all();
  const counts = Object.fromEntries(ALL_REACTIONS.map((k) => [k, 0]));
  for (const r of results) counts[r.kind] = r.n;
  const mine = await env.DB.prepare(`SELECT kind FROM reactions WHERE post_id = ?1 AND user_id = ?2 AND kind IN (${REACTIONS.map((k) => `'${k}'`).join(",")})`).bind(pid, user.id).first();
  return { kind, on: body.on !== false, count: counts[kind], counts, reaction: mine ? mine.kind : null };
}

export async function report(env, user, id, body) {
  await needProfile(env, user);
  const pid = int(id, { min: 1 });
  if (!pid || Number.isNaN(pid)) fail(400, "bad_id", "Unknown post.");
  const p = await visiblePost(env, user, pid);
  if (p.user_id === user.id) fail(400, "self", "That's your own post. You can delete it instead.");
  await env.DB.prepare("INSERT OR IGNORE INTO reports (post_id, user_id, reason, created_at) VALUES (?1, ?2, ?3, ?4)")
    .bind(pid, user.id, String(body.reason || "").slice(0, 300), now()).run();
  const n = (await env.DB.prepare("SELECT count(*) AS n FROM reports WHERE post_id = ?1").bind(pid).first()).n;
  if (n >= REPORTS_TO_HIDE || (await isAdmin(env, user))) await env.DB.prepare("UPDATE posts SET hidden = 1 WHERE id = ?1").bind(pid).run();
  return { reported: true };
}

// ---------- comments ----------
const postId = (id) => { const n = int(id, { min: 1 }); if (!n || Number.isNaN(n)) fail(400, "bad_id", "Unknown post."); return n; };

export async function listComments(env, user, id, url) {
  await needProfile(env, user);
  const pid = postId(id);
  const post = await visiblePost(env, user, pid);
  const admin = (await isAdmin(env, user));
  const staff = await isChurchStaff(env, user, post.church_id);
  const notBlocked = "c.user_id NOT IN (SELECT blocked FROM blocks WHERE blocker = ?2) AND c.user_id NOT IN (SELECT blocker FROM blocks WHERE blocked = ?2)";
  const base = `FROM comments c JOIN profiles pr ON pr.user_id = c.user_id WHERE c.post_id = ?1 AND c.deleted = 0 AND ${notBlocked}`;
  const total = (await env.DB.prepare(`SELECT count(*) AS n ${base}`).bind(pid, user.id).first()).n;
  const last = int(url.searchParams.get("last"), { min: 1, max: COMMENTS_PAGE, fallback: 0 });
  const after = int(url.searchParams.get("after"), { min: 0, fallback: 0 });
  if (Number.isNaN(last) || Number.isNaN(after)) fail(400, "bad_cursor", "Bad page.");
  const cols = "SELECT c.id, c.body, c.created_at, c.user_id, pr.handle, pr.name";
  let rows;
  if (last) {   // the newest few, shown oldest first
    rows = (await env.DB.prepare(`${cols} ${base} ORDER BY c.id DESC LIMIT ${last}`).bind(pid, user.id).all()).results.reverse();
  } else {
    rows = (await env.DB.prepare(`${cols} ${base} AND c.id > ?3 ORDER BY c.id LIMIT ${COMMENTS_PAGE + 1}`).bind(pid, user.id, after).all()).results;
  }
  const more = !last && rows.length > COMMENTS_PAGE;
  const comments = rows.slice(0, COMMENTS_PAGE).map((r) => ({
    id: r.id, body: r.body, created_at: r.created_at, author: { handle: r.handle, name: r.name },
    mine: r.user_id === user.id, can_delete: r.user_id === user.id,
    // Someone else's comment: the post's author or a moderator can remove it.
    can_moderate: r.user_id !== user.id && (post.user_id === user.id || admin || staff),
  }));
  return { post: pid, total, comments, next: more ? comments[comments.length - 1].id : null };
}

export async function addComment(env, user, id, body) {
  const me = await needProfile(env, user);
  const pid = postId(id);
  const post = await visiblePost(env, user, pid);
  const text = String(body.body || "").replace(/\r/g, "").replace(/[ \t]+\n/g, "\n").trim();
  if (!text) fail(400, "empty", "Write something first.");
  if (text.length > COMMENT_MAX) fail(400, "too_long", `Comments can be up to ${COMMENT_MAX} characters.`);
  const day = new Date(Date.now() - 86400000).toISOString();
  const recent = await env.DB.prepare("SELECT count(*) AS n FROM comments WHERE user_id = ?1 AND created_at > ?2").bind(user.id, day).first();
  if (recent.n >= COMMENTS_PER_DAY) fail(429, "too_many", "That's a lot of comments today. Try again tomorrow.");
  const created = now();
  const r = await env.DB.prepare("INSERT INTO comments (post_id, user_id, body, created_at) VALUES (?1, ?2, ?3, ?4) RETURNING id")
    .bind(pid, user.id, text, created).first();
  const tagged = await recordMentions(env, user, post, text, r.id);
  return { tagged, comment: { id: r.id, body: text, created_at: created, author: pub(me), mine: true, can_delete: true, can_moderate: false }, post_author: post.user_id === user.id };
}

export async function deleteComment(env, user, id) {
  const cid = int(id, { min: 1 });
  if (!cid || Number.isNaN(cid)) fail(400, "bad_id", "Unknown comment.");
  const c = await env.DB.prepare("SELECT c.user_id, p.user_id AS post_user, p.church_id FROM comments c JOIN posts p ON p.id = c.post_id WHERE c.id = ?1 AND c.deleted = 0").bind(cid).first();
  if (!c) fail(404, "not_found", "That comment is gone.");
  if (c.user_id !== user.id && c.post_user !== user.id && !(await isAdmin(env, user)) && !(await isChurchStaff(env, user, c.church_id))) fail(403, "not_yours", "You can only delete your own comments, or comments on your own posts.");
  await env.DB.prepare("UPDATE comments SET deleted = 1 WHERE id = ?1").bind(cid).run();
  return { deleted: true };
}

// ---------- notifications ----------
// Worked out from what's already stored (friend requests, comments and reactions on your posts),
// newest first, plus when you last opened them. Friend requests waiting for an answer always count.
const NOTIF_DAYS = 30, NOTIF_MAX = 40;

export async function notifications(env, user) {
  await needProfile(env, user);
  const seen = (await env.DB.prepare("SELECT seen_at FROM notif_seen WHERE user_id = ?1").bind(user.id).first())?.seen_at || "";
  const since = new Date(Date.now() - NOTIF_DAYS * 86400000).toISOString();
  const notBlocked = (col) => `${col} NOT IN (SELECT blocked FROM blocks WHERE blocker = ?1) AND ${col} NOT IN (SELECT blocker FROM blocks WHERE blocked = ?1)`;
  const [reqs, accepted, comments, reacts, tags] = await env.DB.batch([
    env.DB.prepare(`SELECT p.handle, p.name, f.created_at FROM friendships f JOIN profiles p ON p.user_id = f.requester
      WHERE f.addressee = ?1 AND f.status = 'pending' AND ${notBlocked("f.requester")} ORDER BY f.created_at DESC LIMIT 20`).bind(user.id),
    env.DB.prepare(`SELECT p.handle, p.name, f.accepted_at AS at FROM friendships f JOIN profiles p ON p.user_id = f.addressee
      WHERE f.requester = ?1 AND f.status = 'accepted' AND f.accepted_at > ?2 ORDER BY f.accepted_at DESC LIMIT 20`).bind(user.id, since),
    env.DB.prepare(`SELECT c.id, c.post_id, c.body, c.created_at, pr.handle, pr.name FROM comments c JOIN posts po ON po.id = c.post_id
      JOIN profiles pr ON pr.user_id = c.user_id
      WHERE po.user_id = ?1 AND c.user_id != ?1 AND c.deleted = 0 AND c.created_at > ?2 AND ${notBlocked("c.user_id")}
      ORDER BY c.id DESC LIMIT ${NOTIF_MAX}`).bind(user.id, since),
    env.DB.prepare(`SELECT r.post_id, r.kind, count(*) AS n, max(r.created_at) AS at,
        (SELECT pr.name FROM reactions r2 JOIN profiles pr ON pr.user_id = r2.user_id WHERE r2.post_id = r.post_id AND r2.kind = r.kind AND r2.user_id != ?1
           ORDER BY r2.created_at DESC LIMIT 1) AS last_name
      FROM reactions r JOIN posts po ON po.id = r.post_id
      WHERE po.user_id = ?1 AND r.user_id != ?1 AND r.created_at > ?2 AND ${notBlocked("r.user_id")}
      GROUP BY r.post_id, r.kind ORDER BY at DESC LIMIT ${NOTIF_MAX}`).bind(user.id, since),
    env.DB.prepare(`SELECT m.post_id, m.comment_id, m.created_at, pr.handle, pr.name, po.user_id AS post_user,
        EXISTS (SELECT 1 FROM friendships f WHERE f.status = 'accepted' AND ((f.requester = ?1 AND f.addressee = po.user_id) OR (f.addressee = ?1 AND f.requester = po.user_id))) AS friend_post,
        COALESCE(c.body, po.body) AS body
      FROM mentions m JOIN posts po ON po.id = m.post_id AND po.hidden = 0
      JOIN profiles pr ON pr.user_id = m.by_user
      LEFT JOIN comments c ON c.id = m.comment_id
      WHERE m.user_id = ?1 AND m.created_at > ?2 AND (m.comment_id IS NULL OR c.deleted = 0) AND ${notBlocked("m.by_user")}
      ORDER BY m.created_at DESC LIMIT ${NOTIF_MAX}`).bind(user.id, since),
  ]);
  const items = [];
  for (const r of reqs.results) items.push({ type: "friend_request", at: r.created_at, from: { handle: r.handle, name: r.name } });
  for (const r of accepted.results) items.push({ type: "friend_accepted", at: r.at, from: { handle: r.handle, name: r.name } });
  for (const r of comments.results) items.push({ type: "comment", at: r.created_at, post: r.post_id, comment: r.id, from: { handle: r.handle, name: r.name }, text: String(r.body).slice(0, 140) });
  for (const r of await joinRequests(env, user, since)) items.push({ type: "church_request", at: r.at, church: { id: r.church_id, name: r.church }, from: { handle: r.handle, name: r.name } });
  for (const r of tags.results) items.push({ type: "mention", at: r.created_at, post: r.post_id, comment: r.comment_id || null,
    mine: r.post_user === user.id, tab: r.post_user === user.id ? "mine" : r.friend_post ? "friends" : "public", from: { handle: r.handle, name: r.name }, text: String(r.body || "").slice(0, 140) });
  for (const r of reacts.results) items.push({ type: "reaction", at: r.at, post: r.post_id, kind: r.kind, count: r.n, last_name: r.last_name });
  items.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  for (const it of items) it.unread = it.type === "friend_request" || it.type === "church_request" || it.at > seen;
  return { seen_at: seen || null, unread: items.filter((x) => x.unread).length, requests: reqs.results.length, items: items.slice(0, NOTIF_MAX) };
}

export async function markNotificationsSeen(env, user) {
  await needProfile(env, user);
  const at = now();
  await env.DB.prepare("INSERT INTO notif_seen (user_id, seen_at) VALUES (?1, ?2) ON CONFLICT (user_id) DO UPDATE SET seen_at = ?2").bind(user.id, at).run();
  return { seen_at: at };
}
