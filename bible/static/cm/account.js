// Desktop stand-in for the website's account.js, so the shared Community modules (views/community.js,
// notify.js, welcome.js) run unchanged here. Calls to the Community API go through this app's own
// server (/api/community/...), which adds the signed-in account's token; nothing here sees the token.
// Profile photos, covers and post photos are public pictures on the website; <img> loads them from there.
export const API = "https://gatherbible.app";
// Find a church asks through this app (/api/public/v1/places/...), which passes it to the website.
export const PUBLIC = "/api/public";
const link = () => document.querySelector("[data-acct]");
const csrf = () => { const m = document.querySelector('meta[name="csrf-token"]'); return m ? m.content : ""; };

export function signedIn() { const a = link(); return !!(a && a.dataset.cloud); }
export function state() {
  const a = link(), email = (a && a.dataset.cloud) || "";
  return { signedIn: !!email, email, uid: email ? "desktop:" + email : null, name: null, lastSync: null, syncing: false, error: null };
}
export function onAccount() { return () => {}; }

export async function api(path, { method = "GET", body } = {}) {
  if (!signedIn()) throw Object.assign(new Error("Please sign in again."), { code: "signed_out" });
  const init = { method, credentials: "same-origin", headers: { "X-CSRF-Token": csrf(), Accept: "application/json" } };
  if (body) { init.headers["Content-Type"] = "application/json"; init.body = JSON.stringify(body); }
  let res;
  try { res = await fetch("/api/community/" + String(path).replace(/^\/v1\//, ""), init); }
  catch (e) { throw Object.assign(new Error("Can't reach the community right now. Check your connection."), { code: "offline" }); }
  const d = await res.json().catch(() => ({}));
  if (res.status === 401) throw Object.assign(new Error(d.error || "Your sign-in expired. Please sign in again."), { code: d.code || "signed_out", status: 401 });
  if (!res.ok) throw Object.assign(new Error((d.error && d.error.message) || d.error || "Something went wrong."), { code: d.code || (d.error && d.error.code), status: res.status });
  return d;
}
// The desktop never holds the website token in the page (this app's server adds it), so files that
// the website fetches with it directly (chat pictures and videos) aren't opened here.
export async function token() { return null; }
