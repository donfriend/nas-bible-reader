// Accounts and sync. Sign-in is Supabase Auth (free; it sends confirmation and reset emails);
// syncing goes through the NAS Bible Reader API. Everything is kept in this browser first, so
// the app works the same offline, signed in or not, and catches up when it's back online.

import * as store from "./store.js";

export const SUPABASE_URL = "https://rkapitlyvpdyhltctrax.supabase.co";
export const SUPABASE_KEY = "sb_publishable_3zDssgi6gl22xf5VkA79cA_89C2T0mj";   // public by design
export const API = "https://nas-bible-api.channel-manager.workers.dev";

const K_SESSION = "nbr.session", K_CURSOR = "nbr.sync.cursor", K_PUSHED = "nbr.sync.pushed", K_LAST = "nbr.sync.last";
const listeners = new Set();
export function onAccount(fn) { listeners.add(fn); return () => listeners.delete(fn); }
const emit = () => { for (const fn of listeners) { try { fn(state()); } catch (e) { console.warn(e); } } };

const get = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const set = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { /* storage off */ } };

function session() { try { return JSON.parse(get(K_SESSION) || "null"); } catch (e) { return null; } }
function saveSession(s) {
  if (!s) { set(K_SESSION, null); emit(); return; }
  const keep = {
    access_token: s.access_token, refresh_token: s.refresh_token,
    expires_at: s.expires_at || Math.floor(Date.now() / 1000) + (s.expires_in || 3600),
    user: { id: s.user && s.user.id, email: s.user && s.user.email, name: s.user && (s.user.name || (s.user.user_metadata && (s.user.user_metadata.full_name || s.user.user_metadata.name))) || "" },
  };
  set(K_SESSION, JSON.stringify(keep)); emit();
}

let syncing = false, lastError = "";
// When a sign-in runs out (the server turns the refresh token down, or answers 401), the
// app is told so it can go straight back to the sign-in page.
let expiredHandler = null;
export function onExpired(fn) { expiredHandler = fn; }
function expire() {
  const had = !!session();
  saveSession(null);
  lastError = "Your sign-in expired. Please sign in again."; emit();
  if (had && expiredHandler) { try { expiredHandler(); } catch (e) { console.warn(e); } }
}
// Reading is open to everyone; study tools (bookmarks, highlights, notes, plans, prayer list,
// streaks, backups) need a free account.
export function signedIn() { return !!session(); }
export function state() {
  const s = session();
  return { signedIn: !!s, email: s && s.user && s.user.email, uid: s && s.user && s.user.id, name: s && s.user && s.user.name, lastSync: get(K_LAST), syncing, error: lastError };
}

async function auth(path, body, token) {
  const res = await fetch(SUPABASE_URL + "/auth/v1/" + path, {
    method: body === undefined ? "GET" : (path === "user" ? "PUT" : "POST"),
    headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(friendly(data));
  return data;
}
function friendly(d) {
  const m = (d && (d.msg || d.error_description || d.message || d.error)) || "";
  if (/invalid login/i.test(m)) return "That email and password don't match. Check them, or use Forgot password.";
  if (/not confirmed/i.test(m)) return "Please confirm your email first: open the link we sent you.";
  if (/already registered/i.test(m)) return "There's already an account with that email. Sign in instead.";
  if (/rate limit|too many/i.test(m)) return "Too many tries just now. Please wait a few minutes and try again.";
  if (/password/i.test(m) && /least|short|weak/i.test(m)) return "Please use a longer password (at least 8 characters).";
  return m || "Something went wrong. Please try again.";
}
const redirect = () => location.origin + "/reset-password";

export async function signUp(email, password) {
  const d = await auth("signup?redirect_to=" + encodeURIComponent(redirect()), { email, password });
  if (d.access_token) { saveSession(d); sync(); return "Your account is ready."; }
  return "Check your email and open the link to finish creating your account.";
}
export async function signIn(email, password) {
  saveSession(await auth("token?grant_type=password", { email, password }));
  await sync();
}
export async function forgot(email) {
  await auth("recover?redirect_to=" + encodeURIComponent(redirect()), { email });
  return "If there's an account for that email, a reset link is on its way.";
}
export async function newPassword(password) {
  const t = await token();
  if (!t) throw new Error("Please sign in again.");
  await auth("user", { password }, t);
}
// Sign in with Google: Supabase sends the reader to Google and back to this site with the
// session in the address, which handleRedirect() picks up. The button only shows once Google
// is switched on in Supabase.
let providers = null;
export async function googleEnabled() {
  if (providers) return !!providers.google;
  try {
    const r = await fetch(SUPABASE_URL + "/auth/v1/settings", { headers: { apikey: SUPABASE_KEY } });
    providers = ((await r.json()) || {}).external || {};
  } catch (e) { providers = {}; }
  return !!providers.google;
}
export function signInWithGoogle(next = "/") {
  const back = location.origin + (next && next.startsWith("/") ? next : "/");
  location.assign(SUPABASE_URL + "/auth/v1/authorize?provider=google&redirect_to=" + encodeURIComponent(back));
}

export async function signOut() {
  const s = session();
  if (s) { auth("logout", {}, s.access_token).catch(() => {}); }
  saveSession(null); set(K_CURSOR, null); set(K_PUSHED, null); set(K_LAST, null);
}

// A fresh access token, refreshed when it's close to expiring. Offline, the old one is kept:
// you stay signed in and your changes wait here until the next sync.
async function token() {
  const s = session();
  if (!s) return null;
  if (s.expires_at - 60 > Date.now() / 1000) return s.access_token;
  if (!navigator.onLine) return null;
  try { saveSession(await auth("token?grant_type=refresh_token", { refresh_token: s.refresh_token })); }
  catch (e) { if (/refresh|invalid|expired|not found/i.test(e.message)) expire(); return null; }
  return session().access_token;
}

// Links in confirmation and reset emails come back as /settings#access_token=...&type=...
export function handleRedirect() {
  if (!location.hash.includes("access_token=")) return null;
  const p = new URLSearchParams(location.hash.slice(1));
  history.replaceState(null, "", location.pathname + location.search);
  saveSession({ access_token: p.get("access_token"), refresh_token: p.get("refresh_token"), expires_in: +p.get("expires_in") || 3600,
    user: decodeUser(p.get("access_token")) });
  sync();
  return p.get("type") || "oauth";   // "signup", "recovery", "magiclink"..., or "oauth" back from Google
}
function decodeUser(t) {
  try { const c = JSON.parse(atob(t.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))); const um = c.user_metadata || {}; return { id: c.sub, email: c.email, name: um.full_name || um.name || "" }; }
  catch (e) { return {}; }
}

// ---------- sync ----------
export async function sync() {
  if (syncing || !session() || !navigator.onLine) return;
  syncing = true; lastError = ""; emit();
  try {
    let t = await token();
    if (!t) return;
    const started = new Date().toISOString();
    const pushed = get(K_PUSHED);
    const changes = {};
    for (const c of store.COLLECTIONS) { const rows = store.changedSince(c, pushed); if (rows.length) changes[c] = rows; }
    let since = +(get(K_CURSOR) || 0), first = true, more = true;
    while (more) {
      const res = await fetch(API + "/v1/sync", {
        method: "POST", headers: { Authorization: "Bearer " + t, "Content-Type": "application/json" },
        body: JSON.stringify({ since, changes: first ? changes : {} }),
      });
      const d = await res.json().catch(() => ({}));
      if (res.status === 401) { t = null; expire(); return; }
      if (!res.ok) throw new Error((d.error && d.error.message) || "Couldn't sync just now.");
      for (const [c, rows] of Object.entries(d.changes || {})) store.mergeRemote(c, rows);
      since = d.cursor; more = !!d.more; first = false;
      set(K_CURSOR, String(since));
    }
    set(K_PUSHED, started); set(K_LAST, new Date().toISOString());
  } catch (e) {
    lastError = navigator.onLine ? e.message : "";
  } finally { syncing = false; emit(); }
}

let timer = null;
export function startAutoSync() {
  // A link from an email may land on any page; finish signing in here, and send a password
  // reset on to Settings where the new password is chosen.
  const t = handleRedirect();
  if (t === "recovery" && !location.pathname.startsWith("/reset-password")) location.replace("/reset-password");
  if (t === "signup") try { sessionStorage.setItem("nbr.confirmed", "1"); } catch (e) { /* ignore */ }
  // Just signed in (Google, or an email link): the app may offer the Community welcome.
  if (t && t !== "recovery") try { sessionStorage.setItem("nbr.justSignedIn", "1"); } catch (e) { /* ignore */ }
  store.onChange(() => { if (!session() || syncing) return; clearTimeout(timer); timer = setTimeout(sync, 3000); });
  window.addEventListener("online", () => sync());
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") sync(); });
  setInterval(() => { if (document.visibilityState === "visible") sync(); }, 5 * 60 * 1000);
  sync();
}

// Calls to the API that need the reader signed in (friends, the feed).
export async function api(path, { method = "GET", body } = {}) {
  const t = await token();
  if (!t) throw Object.assign(new Error(navigator.onLine ? "Please sign in again." : "You're offline."), { code: "signed_out" });
  let res;
  try {
    res = await fetch(API + path, { method, headers: { Authorization: "Bearer " + t, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined });
  } catch (e) { throw Object.assign(new Error("Can't reach the community right now. Check your connection."), { code: "offline" }); }
  const d = await res.json().catch(() => ({}));
  if (res.status === 401) { expire(); throw Object.assign(new Error("Your sign-in expired. Please sign in again."), { code: "signed_out", status: 401 }); }
  if (!res.ok) throw Object.assign(new Error((d.error && d.error.message) || "Something went wrong."), { code: d.error && d.error.code, status: res.status });
  return d;
}
