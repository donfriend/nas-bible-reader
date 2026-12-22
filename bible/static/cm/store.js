// Desktop stand-in for the website's store.js: Lamp only asks which days of a devotional are done.
// The Lamp page carries that from this app's own records (a JSON block the server writes in).
let days = null;
function load() {
  if (days) return days;
  try { days = JSON.parse((document.getElementById("devo-progress") || {}).textContent || "{}"); } catch (e) { days = {}; }
  return days;
}
export function devoDays(dv) { return (load()[dv] || []).map((day) => ({ day, done: true })); }
// The home page asks for every devotional day record; the desktop only knows which days are done.
export function list(collection) {
  if (collection !== "devotionals") return [];
  const all = load();
  return Object.keys(all).flatMap((dv) => (all[dv] || []).map((day) => ({ devotional: dv, day, done: true, updated_at: "" })));
}
