// Static data published with the site (web/public/data), fetched on demand and cached in memory.
// Devotionals come from the API first, so what's published in Devotional Studio shows up straight
// away; if the API can't be reached (or errors) they come from the site's own copy.
export const DEVOTIONALS_API = "https://nas-bible-api.channel-manager.workers.dev/v1/";
const cache = new Map();
async function get(url, opts) {
  const r = await fetch(url, { headers: { Accept: "application/json" }, ...opts });
  if (!r.ok) throw Object.assign(new Error(r.status + " " + url), { status: r.status });
  return r.json();
}
export async function devotionalFile(path, fetchJson = get) {
  try {
    const ctl = typeof AbortController === "function" ? new AbortController() : null;
    const t = ctl && setTimeout(() => ctl.abort(), 5000);
    try { return await fetchJson(DEVOTIONALS_API + path, { cache: "no-cache", signal: ctl && ctl.signal }); } finally { if (t) clearTimeout(t); }
  } catch (e) {
    if (e && e.status === 404) throw e;   // the API is up and it isn't published (taken down in the Studio)
    return fetchJson("/data/" + path, { cache: "no-cache" });
  }
}
export function json(path) {
  if (!cache.has(path)) {
    const p = path.startsWith("devotionals/") ? devotionalFile(path) : get("/data/" + path, { cache: "default" });
    p.catch(() => cache.delete(path));
    cache.set(path, p);
  }
  return cache.get(path);
}

let META = null;
export async function loadMeta() { META = await json("meta.json"); return META; }
export const meta = () => META;

export const bookName = (b) => META.books[b - 1];
export const shortName = (b) => META.short[b - 1];
export const chapterCount = (b, code = "kjv") => META.chapters[code][b - 1];
export function formatRef(b, c, v, v2) {
  let s = `${bookName(b)} ${c}`;
  if (v) { s += `:${v}`; if (v2 && v2 !== v) s += `–${v2}`; }
  return s;
}

export const chapter = (code, b, c) => json(`text/${code}/${b}/${c}.json`).catch(() => []);
export const xrefs = (b, c) => json(`xrefs/${b}/${c}.json`).catch(() => ({}));
export const history = (b) => json(`history/${b}.json`);
export const words = (b, c) => json(`words/${b}/${c}.json`);
export const morph = () => json("words/morph.json");
export function lexBucket(sid) {
  const m = /^([GH])(\d+)/.exec(sid || "");
  return m ? json(`lex/${m[1]}${Math.floor(+m[2] / META.lex_bucket)}.json`) : Promise.resolve({});
}
export async function lexEntry(sid) {
  const bucket = await lexBucket(sid);
  return bucket[sid] || bucket[sid.replace(/[A-Za-z]$/, "")] || bucket[sid.replace(/[A-Za-z]$/, "") + "G"] || null;
}
export const topicIndex = () => json("topics/index.json");
export const topicLetter = (l) => json(`topics/t/${encodeURIComponent(l)}.json`);
export const topicsForBook = (b) => json(`topics/verse/${b}.json`).catch(() => ({}));
export const doctrines = () => json("topics/doctrines.json");
export const devoMonth = (m) => json(`devo/${m}.json`);
export const votd = () => json("votd.json");
export const allText = (code) => json(`text/${code}/all.json`);

export async function topic(id) {
  const idx = await topicIndex();
  const row = idx.find((r) => r[0] === id);
  if (!row) return null;
  return (await topicLetter(row[4]))[id] || null;
}

export async function verses(code, b, c, v, v2) {
  const ch = await chapter(code, b, c);
  return ch.filter(([n]) => n >= v && n <= (v2 || v));
}

// Grammar code -> plain English, as the desktop app does.
export async function grammar(lang, code) {
  if (!code) return "";
  const m = await morph();
  if (lang === "G") return m[code] || code;
  const segs = code.split("/");
  return [segs[0], ...segs.slice(1).map((s) => code[0] + s)].map((k) => m[k] || k).join(" + ");
}

// "John 3:16", "1 Cor 13", "ps23", "Romans 8:28-30" -> {book, chapter, verse, verseEnd}
export function parseReference(text) {
  if (!text || text.length > 60) return null;
  const m = /^\s*((?:[1-3]|iii|ii|i|first|second|third)\s*)?([a-z][a-z\s.]*?)\.?\s*(?:(\d+)(?:\s*[:.]\s*(\d+)(?:\s*[-\u2013]\s*(\d+))?)?)?\s*$/i.exec(text);
  if (!m) return null;
  const norm = (s) => s.toLowerCase().trim()
    .replace(/^(first|1st|iii|ii|i|second|2nd|third|3rd)\b\s*/, (x, w) => ({ first: "1", "1st": "1", i: "1", second: "2", "2nd": "2", ii: "2", third: "3", "3rd": "3", iii: "3" })[w])
    .replace(/[\s.]/g, "");
  const key = norm((m[1] || "") + m[2]);
  let book = META.aliases[key];
  if (!book && key.length >= 3) {
    const hits = new Set(META.books.map((n, i) => [norm(n), i + 1]).filter(([n]) => n.startsWith(key)).map(([, i]) => i));
    if (hits.size === 1) book = [...hits][0];
  }
  if (!book) return null;
  const ch = m[3] ? +m[3] : 1;
  if (ch < 1 || ch > chapterCount(book)) return null;
  const v = m[4] ? +m[4] : null;
  const v2 = m[5] && v && +m[5] >= v ? +m[5] : null;
  return { book, chapter: ch, verse: v, verseEnd: v2 };
}

let searchIdx = new Map();
export function searchIndex(code) {
  if (!searchIdx.has(code)) {
    searchIdx.set(code, Promise.all([allText(code), import("./search.js")]).then(([all, mod]) => new mod.Index(all)));
  }
  return searchIdx.get(code);
}

// BibleProject overview video(s) for a book (embedded from YouTube, as they ask).
let videoList = null;
export async function videos(book) {
  try {
    if (!videoList) videoList = await (await fetch("/data/videos.json")).json();
    const parts = (videoList.books || {})[String(book)];
    return parts && parts.length ? { parts, credit: videoList.credit, url: videoList.url } : null;
  } catch (e) { return null; }
}
