// Church spaces: each church has its own members, admins and moderators, and its own feed in
// Community. A person can belong to any number of churches. Each church decides, in its settings,
// how people join (open with the church's link or code, or approved by its admins) and whether
// members may also share a church post with everyone. Friend Family Ministries administrators
// create churches and can manage any of them.
import { fail, int } from "./http.js";
import { isAdmin } from "./admin.js";

const now = () => new Date().toISOString();
const CODE = /^[A-Z0-9]{4,20}$/;
const ROLES = ["admin", "moderator", "member"];

async function profile(env, user) {
  const p = await env.DB.prepare("SELECT user_id, handle, name FROM profiles WHERE user_id = ?1").bind(user.id).first();
  if (!p) fail(409, "profile_required", "Choose a name and @handle first.");
  return p;
}

export async function membership(env, userId, churchId) {
  return env.DB.prepare("SELECT role, status FROM church_members WHERE church_id = ?1 AND user_id = ?2").bind(churchId, userId).first();
}

// Is this person an active member? (Site administrators count as members of every church.)
export async function canSeeChurch(env, user, churchId) {
  const m = await membership(env, user.id, churchId);
  if (m && m.status === "active") return true;
  return isAdmin(env, user);
}

// Can this person moderate the church (remove posts and comments, approve members)?
export async function isChurchStaff(env, user, churchId) {
  if (!churchId) return false;
  const m = await membership(env, user.id, churchId);
  if (m && m.status === "active" && (m.role === "admin" || m.role === "moderator")) return true;
  return isAdmin(env, user);
}

async function isChurchAdmin(env, user, churchId) {
  const m = await membership(env, user.id, churchId);
  if (m && m.status === "active" && m.role === "admin") return true;
  return isAdmin(env, user);
}

async function church(env, id) {
  const cid = int(id, { min: 1 });
  if (!cid || Number.isNaN(cid)) fail(400, "bad_id", "Unknown church.");
  const c = await env.DB.prepare("SELECT * FROM churches WHERE id = ?1").bind(cid).first();
  if (!c) fail(404, "not_found", "That church isn't here.");
  return c;
}

const pubChurch = (c, extra = {}) => ({ id: c.id, name: c.name, about: c.about, code: c.code, join_mode: c.join_mode, share_out: !!c.share_out, ...extra });

function makeCode(name) {
  const base = String(name || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 14) || "CHURCH";
  return base.length >= 4 ? base : (base + "CHURCH").slice(0, 8);
}

// ---------- the churches you belong to ----------
export async function mine(env, user) {
  const { results } = await env.DB.prepare(
    `SELECT c.*, m.role, m.status,
       (SELECT count(*) FROM church_members x WHERE x.church_id = c.id AND x.status = 'active') AS members,
       (SELECT count(*) FROM church_members x WHERE x.church_id = c.id AND x.status = 'pending') AS waiting
     FROM church_members m JOIN churches c ON c.id = m.church_id WHERE m.user_id = ?1 ORDER BY c.name`
  ).bind(user.id).all();
  const admin = await isAdmin(env, user);
  return {
    can_create: admin,
    churches: results.map((r) => {
      const staff = r.status === "active" && (r.role === "admin" || r.role === "moderator");
      return pubChurch(r, { role: r.role, status: r.status, members: r.members, waiting: staff ? r.waiting : 0,
        can_manage: admin || (r.status === "active" && r.role === "admin"), can_moderate: admin || staff });
    }),
  };
}

// Every church (site administrators), so they can manage one they don't belong to.
export async function all(env, user) {
  if (!(await isAdmin(env, user))) fail(403, "admins_only", "Only administrators can see every church.");
  const { results } = await env.DB.prepare(
    `SELECT c.*, (SELECT count(*) FROM church_members x WHERE x.church_id = c.id AND x.status = 'active') AS members FROM churches c ORDER BY c.name`
  ).all();
  return { churches: results.map((r) => pubChurch(r, { members: r.members })) };
}

export async function create(env, user, body) {
  await profile(env, user);
  if (!(await isAdmin(env, user))) fail(403, "admins_only", "Only Friend Family Ministries administrators can add a church for now.");
  const name = String(body.name || "").replace(/\s+/g, " ").trim().slice(0, 80);
  if (name.length < 2) fail(400, "bad_name", "Give the church a name.");
  let code = String(body.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "") || makeCode(name);
  if (!CODE.test(code)) fail(400, "bad_code", "A join code is 4 to 20 letters or numbers.");
  for (let i = 2; await env.DB.prepare("SELECT 1 FROM churches WHERE code = ?1").bind(code).first(); i++) code = code.slice(0, 18) + i;
  const at = now();
  const r = await env.DB.prepare("INSERT INTO churches (name, code, about, created_by, created_at) VALUES (?1, ?2, ?3, ?4, ?5) RETURNING id")
    .bind(name, code, String(body.about || "").slice(0, 500), user.id, at).first();
  await env.DB.prepare("INSERT INTO church_members (church_id, user_id, role, status, joined_at) VALUES (?1, ?2, 'admin', 'active', ?3)").bind(r.id, user.id, at).run();
  return pubChurch(await church(env, r.id), { role: "admin", status: "active", members: 1, can_manage: true, can_moderate: true });
}

// What someone sees before joining (from a code or a link).
export async function lookup(env, user, url) {
  const code = String(url.searchParams.get("code") || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!CODE.test(code)) fail(400, "bad_code", "That isn't a church code.");
  const c = await env.DB.prepare("SELECT * FROM churches WHERE code = ?1").bind(code).first();
  if (!c) fail(404, "not_found", "No church has that code. Check it with your church.");
  const m = await membership(env, user.id, c.id);
  const members = (await env.DB.prepare("SELECT count(*) AS n FROM church_members WHERE church_id = ?1 AND status = 'active'").bind(c.id).first()).n;
  return { id: c.id, name: c.name, about: c.about, join_mode: c.join_mode, members, status: m ? m.status : null };
}

export async function join(env, user, body) {
  await profile(env, user);
  const code = String(body.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!CODE.test(code)) fail(400, "bad_code", "That isn't a church code.");
  const c = await env.DB.prepare("SELECT * FROM churches WHERE code = ?1").bind(code).first();
  if (!c) fail(404, "not_found", "No church has that code. Check it with your church.");
  const m = await membership(env, user.id, c.id);
  if (m) return { id: c.id, name: c.name, status: m.status };
  const status = c.join_mode === "approval" ? "pending" : "active";
  await env.DB.prepare("INSERT INTO church_members (church_id, user_id, role, status, joined_at) VALUES (?1, ?2, 'member', ?3, ?4)").bind(c.id, user.id, status, now()).run();
  return { id: c.id, name: c.name, status };
}

export async function leave(env, user, id) {
  const c = await church(env, id);
  const m = await membership(env, user.id, c.id);
  if (!m) return { left: true };
  if (m.role === "admin") {
    const admins = (await env.DB.prepare("SELECT count(*) AS n FROM church_members WHERE church_id = ?1 AND role = 'admin' AND status = 'active'").bind(c.id).first()).n;
    if (admins <= 1) fail(409, "last_admin", "You're this church's only admin. Make someone else an admin first.");
  }
  await env.DB.prepare("DELETE FROM church_members WHERE church_id = ?1 AND user_id = ?2").bind(c.id, user.id).run();
  return { left: true };
}

// ---------- running a church ----------
export async function settings(env, user, id, body) {
  const c = await church(env, id);
  if (!(await isChurchAdmin(env, user, c.id))) fail(403, "not_admin", "Only this church's admins can change its settings.");
  const name = body.name === undefined ? c.name : String(body.name).replace(/\s+/g, " ").trim().slice(0, 80);
  if (name.length < 2) fail(400, "bad_name", "Give the church a name.");
  const about = body.about === undefined ? c.about : String(body.about).slice(0, 500);
  const joinMode = body.join_mode === undefined ? c.join_mode : body.join_mode === "approval" ? "approval" : "open";
  const shareOut = body.share_out === undefined ? c.share_out : body.share_out ? 1 : 0;
  let code = c.code;
  if (body.code !== undefined) {
    code = String(body.code).toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!CODE.test(code)) fail(400, "bad_code", "A join code is 4 to 20 letters or numbers.");
    const taken = await env.DB.prepare("SELECT id FROM churches WHERE code = ?1 AND id != ?2").bind(code, c.id).first();
    if (taken) fail(409, "code_taken", "Another church uses that code. Try another.");
  }
  await env.DB.prepare("UPDATE churches SET name = ?2, about = ?3, join_mode = ?4, share_out = ?5, code = ?6 WHERE id = ?1")
    .bind(c.id, name, about, joinMode, shareOut, code).run();
  // Switching to open joining lets in anyone who was waiting.
  if (joinMode === "open") await env.DB.prepare("UPDATE church_members SET status = 'active' WHERE church_id = ?1 AND status = 'pending'").bind(c.id).run();
  return pubChurch(await church(env, c.id));
}

export async function members(env, user, id) {
  const c = await church(env, id);
  if (!(await isChurchStaff(env, user, c.id))) fail(403, "not_staff", "Only this church's admins and moderators can see its members.");
  const { results } = await env.DB.prepare(
    `SELECT p.handle, p.name, m.role, m.status, m.joined_at FROM church_members m JOIN profiles p ON p.user_id = m.user_id
     WHERE m.church_id = ?1 ORDER BY m.status DESC, CASE m.role WHEN 'admin' THEN 0 WHEN 'moderator' THEN 1 ELSE 2 END, p.name`
  ).bind(c.id).all();
  return { church: pubChurch(c), can_manage: await isChurchAdmin(env, user, c.id), members: results };
}

// approve | decline | remove | role (admin/moderator/member) | add (an admin adds someone by @handle)
export async function manage(env, user, id, body) {
  const c = await church(env, id);
  const staff = await isChurchStaff(env, user, c.id), admin = await isChurchAdmin(env, user, c.id);
  if (!staff) fail(403, "not_staff", "Only this church's admins and moderators can do that.");
  const h = String(body.handle || "").replace(/^@/, "").toLowerCase();
  const who = await env.DB.prepare("SELECT user_id, name FROM profiles WHERE handle = ?1").bind(h).first();
  if (!who) fail(404, "no_such_user", `Nobody has the handle @${h}.`);
  const m = await membership(env, who.user_id, c.id);
  const action = String(body.action || "");
  const admins = async () => (await env.DB.prepare("SELECT count(*) AS n FROM church_members WHERE church_id = ?1 AND role = 'admin' AND status = 'active'").bind(c.id).first()).n;
  if (action === "approve") {
    if (!m || m.status !== "pending") fail(404, "not_waiting", "They aren't waiting to join.");
    await env.DB.prepare("UPDATE church_members SET status = 'active' WHERE church_id = ?1 AND user_id = ?2").bind(c.id, who.user_id).run();
  } else if (action === "decline" || action === "remove") {
    if (!m) return { ok: true };
    if (m.role !== "member" && !admin) fail(403, "not_admin", "Only admins can remove an admin or moderator.");
    if (m.role === "admin" && m.status === "active" && (await admins()) <= 1) fail(409, "last_admin", "A church needs at least one admin.");
    await env.DB.prepare("DELETE FROM church_members WHERE church_id = ?1 AND user_id = ?2").bind(c.id, who.user_id).run();
  } else if (action === "role") {
    if (!admin) fail(403, "not_admin", "Only admins can change roles.");
    const role = ROLES.includes(body.role) ? body.role : null;
    if (!role) fail(400, "bad_role", "Pick admin, moderator or member.");
    if (!m || m.status !== "active") fail(404, "not_member", "They aren't a member yet.");
    if (m.role === "admin" && role !== "admin" && (await admins()) <= 1) fail(409, "last_admin", "A church needs at least one admin.");
    await env.DB.prepare("UPDATE church_members SET role = ?3 WHERE church_id = ?1 AND user_id = ?2").bind(c.id, who.user_id, role).run();
  } else if (action === "add") {
    if (!admin) fail(403, "not_admin", "Only admins can add people.");
    const role = ROLES.includes(body.role) ? body.role : "member";
    await env.DB.prepare(`INSERT INTO church_members (church_id, user_id, role, status, joined_at) VALUES (?1, ?2, ?3, 'active', ?4)
      ON CONFLICT (church_id, user_id) DO UPDATE SET role = ?3, status = 'active'`).bind(c.id, who.user_id, role, now()).run();
  } else fail(400, "bad_action", "Unknown action.");
  return { ok: true };
}

// Waiting join requests, for the bell of each church's admins and moderators.
export async function joinRequests(env, user, since) {
  const { results } = await env.DB.prepare(
    `SELECT c.id AS church_id, c.name AS church, p.handle, p.name, w.joined_at AS at
     FROM church_members w JOIN churches c ON c.id = w.church_id JOIN profiles p ON p.user_id = w.user_id
     WHERE w.status = 'pending' AND w.joined_at > ?2 AND EXISTS (SELECT 1 FROM church_members s WHERE s.church_id = w.church_id AND s.user_id = ?1
       AND s.status = 'active' AND s.role IN ('admin', 'moderator'))
     ORDER BY w.joined_at DESC LIMIT 20`
  ).bind(user.id, since).all();
  return results;
}
