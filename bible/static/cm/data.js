// Desktop stand-in for the website's data.js. Link cards (postlinks.js) and Lamp (views/lamp.js) read
// devotionals, chapters and book names from this app's own copies, so they work offline.
const cache = new Map();
async function get(url) {
  const r = await fetch(url, { credentials: "same-origin", headers: { Accept: "application/json" } });
  if (!r.ok) throw Object.assign(new Error(r.status + " " + url), { status: r.status });
  return r.json();
}
function route(path) {
  let m;
  if (path === "meta.json") return "/api/books";
  if (path === "devotionals/index.json") return "/api/lamp-data/index";
  if (path === "talks.json") return "/api/lamp-data/talks";
  if ((m = /^devotionals\/([a-z0-9-]+)\.json$/.exec(path))) return "/api/lamp-data/devotional/" + m[1];
  if ((m = /^text\/([a-z]{2,6})\/(\d{1,2})\/(\d{1,3})\.json$/.exec(path))) return `/api/lamp-data/chapter/${m[1]}/${m[2]}/${m[3]}`;
  return null;
}
export function json(path) {
  if (!cache.has(path)) {
    const url = route(path);
    const p = url ? get(url) : Promise.reject(new Error("not here: " + path));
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
export const chapter = (code, b, c) => json(`text/${code}/${b}/${c}.json`);
// "John 3:16", "Psalm 23", "1 Cor 13:4-7" -> { book, chapter, verse, verse2 }
export function parseReference(text) {
  if (!META) return null;
  const m = /^\s*((?:[1-3]\s*)?[A-Za-z][A-Za-z .]*?)\s+(\d{1,3})(?::(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?)?\s*$/.exec(String(text || ""));
  if (!m) return null;
  const want = m[1].replace(/\s+/g, " ").replace(/\.$/, "").toLowerCase();
  const names = META.books.map((n) => n.toLowerCase());
  let i = names.indexOf(want);
  if (i < 0 && want === "psalm") i = names.indexOf("psalms");
  if (i < 0) i = names.findIndex((n) => n.startsWith(want));
  if (i < 0) return null;
  return { book: i + 1, chapter: +m[2], verse: m[3] ? +m[3] : null, verse2: m[4] ? +m[4] : null };
}

export async function verses(code, b, c, v, v2) {
  const ch = await chapter(code, b, c);
  return (ch || []).filter(([n]) => n >= v && n <= (v2 || v));
}
export const chapterCount = (b) => (META && META.chapters ? META.chapters[b - 1] : 150);

// BibleProject videos: this app's own copy of the website's list (YouTube embeds only).
let videoList = null;
export async function videoLibrary() {
  if (!videoList) videoList = await get("/static/data/videos.json");
  return videoList;
}
export async function videos(book) {
  try {
    const lib = await videoLibrary();
    const parts = (lib.books || {})[String(book)];
    return parts && parts.length ? { parts, credit: lib.credit, url: lib.url } : null;
  } catch (e) { return null; }
}
// Devotional and partner counts go to the website.
export const DEVOTIONALS_API = "https://gatherbible.app/v1/";
