// Desktop stand-in for the website's data.js: the titles on link cards (postlinks.js) come from this
// app's own copies of the devotionals and the book names, so they work offline.
const cache = new Map();
async function get(url) {
  const r = await fetch(url, { credentials: "same-origin", headers: { Accept: "application/json" } });
  if (!r.ok) throw Object.assign(new Error(r.status + " " + url), { status: r.status });
  return r.json();
}
export function json(path) {
  if (!cache.has(path)) {
    const m = /^devotionals\/([a-z0-9-]+)\.json$/.exec(path);
    const p = m ? get("/api/devotional-info/" + m[1]) : path === "meta.json" ? get("/api/books") : Promise.reject(new Error("not here: " + path));
    p.catch(() => cache.delete(path));
    cache.set(path, p);
  }
  return cache.get(path);
}
let META = null;
export async function loadMeta() { META = await json("meta.json"); return META; }
export const meta = () => META;
export const bookName = (b) => META.books[b - 1];
export function formatRef(b, c, v, v2) {
  let s = `${bookName(b)} ${c}`;
  if (v) { s += `:${v}`; if (v2 && v2 !== v) s += `–${v2}`; }
  return s;
}
