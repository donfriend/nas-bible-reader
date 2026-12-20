// Read-only Bible content. The JSON files themselves are served straight from static assets
// under /v1/... (free and cached); these helpers read them for endpoints that reshape them.

import { fail } from "./http.js";

const memo = new Map();

export async function asset(env, path) {
  if (memo.has(path)) return memo.get(path);
  const res = await env.ASSETS.fetch(new Request("https://assets.local/v1/" + path));
  if (!res.ok) return null;
  const data = await res.json();
  if (memo.size > 200) memo.clear();
  memo.set(path, data);
  return data;
}

export async function meta(env) {
  const m = await asset(env, "meta.json");
  if (!m) fail(500, "no_data", "Bible data is missing from this deployment.");
  return m;
}

export const chapter = (env, t, b, c) => asset(env, `text/${t}/${b}/${c}.json`);

// "John 3:16", "1 Cor 13", "ps23", "Romans 8:28-30" -> {book, chapter, verse, verseEnd}
// Same rules as the website and desktop app.
export function parseReference(M, text) {
  if (!text || text.length > 60) return null;
  const m = /^\s*((?:[1-3]|iii|ii|i|first|second|third)\s*)?([a-z][a-z\s.]*?)\.?\s*(?:(\d+)(?:\s*[:.]\s*(\d+)(?:\s*[-\u2013]\s*(\d+))?)?)?\s*$/i.exec(text);
  if (!m) return null;
  const norm = (s) => s.toLowerCase().trim()
    .replace(/^(first|1st|iii|ii|i|second|2nd|third|3rd)\b\s*/, (x, w) => ({ first: "1", "1st": "1", i: "1", second: "2", "2nd": "2", ii: "2", third: "3", "3rd": "3", iii: "3" })[w])
    .replace(/[\s.]/g, "");
  const key = norm((m[1] || "") + m[2]);
  let book = M.aliases[key];
  if (!book && key.length >= 3) {
    const hits = new Set(M.books.map((n, i) => [norm(n), i + 1]).filter(([n]) => n.startsWith(key)).map(([, i]) => i));
    if (hits.size === 1) book = [...hits][0];
  }
  if (!book) return null;
  const ch = m[3] ? +m[3] : 1;
  if (ch < 1 || ch > M.chapters.kjv[book - 1]) return null;
  const v = m[4] ? +m[4] : null;
  const v2 = m[5] && v && +m[5] >= v ? +m[5] : null;
  return { book, chapter: ch, verse: v, verseEnd: v2 };
}

export function formatRef(M, b, c, v, v2) {
  let s = `${M.books[b - 1]} ${c}`;
  if (v) { s += `:${v}`; if (v2 && v2 !== v) s += `–${v2}`; }
  return s;
}

export async function passage(env, url) {
  const M = await meta(env);
  const t = (url.searchParams.get("t") || "kjv").toLowerCase();
  if (!M.translations[t]) fail(400, "bad_translation", `Unknown translation. Use one of: ${Object.keys(M.translations).join(", ")}.`);
  const ref = parseReference(M, url.searchParams.get("ref") || "");
  if (!ref) fail(400, "bad_reference", "Couldn't read that reference. Try something like John 3:16 or Romans 8:28-30.");
  const all = (await chapter(env, t, ref.book, ref.chapter)) || [];
  const from = ref.verse || 1, to = ref.verse ? ref.verseEnd || ref.verse : Infinity;
  const verses = all.filter(([n]) => n >= from && n <= to).map(([v, text]) => ({ verse: v, text }));
  if (!verses.length) fail(404, "not_found", "That passage isn't in this translation.");
  return {
    reference: formatRef(M, ref.book, ref.chapter, ref.verse, ref.verseEnd),
    translation: t, book: ref.book, book_name: M.books[ref.book - 1], chapter: ref.chapter, verses,
  };
}
