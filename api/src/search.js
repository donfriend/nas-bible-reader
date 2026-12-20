// Bible search on D1's full-text index (FTS5 with the porter stemmer), with the same rules
// as the desktop app and website: every form of a word (stemming, King James endings,
// irregular forms like go/went/gone), "quoted words" as an exact phrase, any/all words,
// and words-starting-with when nothing else matches.

import { fail, int } from "./http.js";
import { meta } from "./content.js";

export function tokens(text) {
  return (String(text).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().match(/[\p{L}\p{N}]+/gu)) || [];
}

function endings(t) {
  if (t.length < 3 || /(eth|est|dst)$/.test(t)) return [t];
  return t.endsWith("e") ? [t, t + "th", t + "st", t + "dst"] : [t, t + "eth", t + "est", t + "edst"];
}

export function formsOf(t, wordforms) {
  const out = new Set();
  for (const w of (wordforms && wordforms[t]) || [t]) for (const f of endings(w)) out.add(f);
  return [...out];
}

const q = (w) => `"${w.replace(/"/g, "")}"`;

// Build an FTS5 MATCH expression. Tokens are letters and digits only, so they're safe inside quotes.
export function matchExpr(text, mode, wordforms) {
  const toks = tokens(text).slice(0, 12);
  if (!toks.length) return null;
  if (mode === "phrase") return q(toks.join(" "));
  if (mode === "prefix") return toks.map((t) => `${q(t)}*`).join(" AND ");
  const groups = toks.map((t) => "(" + formsOf(t, wordforms).map(q).join(" OR ") + ")");
  return groups.join(mode === "any" ? " OR " : " AND ");
}

export async function search(env, url) {
  const p = url.searchParams;
  const M = await meta(env);
  const text = (p.get("q") || "").trim();
  if (!text) fail(400, "missing_query", "Add ?q= with the words to look for.");
  if (text.length > 200) fail(400, "query_too_long", "Search for 200 characters or fewer.");
  const t = (p.get("t") || "kjv").toLowerCase();
  if (!M.translations[t]) fail(400, "bad_translation", `Unknown translation. Use one of: ${Object.keys(M.translations).join(", ")}.`);
  let mode = (p.get("mode") || "all").toLowerCase();
  if (!["all", "any", "phrase", "prefix"].includes(mode)) fail(400, "bad_mode", "mode must be all, any, phrase or prefix.");
  const book = int(p.get("book"), { min: 1, max: M.books.length, fallback: 0 });
  const scope = (p.get("scope") || "").toLowerCase();
  const limit = int(p.get("limit"), { min: 1, max: 500, fallback: 100 });
  const offset = int(p.get("offset"), { min: 0, max: 40000, fallback: 0 });
  if ([book, limit, offset].some(Number.isNaN)) fail(400, "bad_number", "book, limit and offset must be whole numbers in range.");
  if (scope && !["ot", "nt"].includes(scope)) fail(400, "bad_scope", "scope must be ot or nt.");

  if (mode === "all" && (text.match(/"/g) || []).length >= 2) mode = "phrase";
  let note = "";
  let r = await run(env, M, { text, mode, t, book, scope, limit, offset });
  if (!r.total && mode === "all") {
    const r2 = await run(env, M, { text, mode: "prefix", t, book, scope, limit, offset });
    if (r2.total) { r = r2; mode = "prefix"; note = "No exact matches, so these are words starting with what you typed."; }
  }
  return {
    query: text, translation: t, mode, note, total: r.total, offset, limit,
    books: r.books, results: r.rows.map((x) => ({ book: x.b, book_name: M.books[x.b - 1], chapter: x.c, verse: x.v, text: x.text })),
  };
}

async function run(env, M, { text, mode, t, book, scope, limit, offset }) {
  const expr = matchExpr(text, mode, M.wordforms);
  if (!expr) return { total: 0, books: {}, rows: [] };
  const where = ["verses_fts MATCH ?1", "v.t = ?2"];
  const args = [expr, t];
  if (book) { where.push(`v.b = ?${args.length + 1}`); args.push(book); }
  if (scope === "ot") where.push(`v.b <= ${M.ot_last | 0}`);
  if (scope === "nt") where.push(`v.b > ${M.ot_last | 0}`);
  const from = `FROM verses_fts JOIN verses v ON v.id = verses_fts.rowid WHERE ${where.join(" AND ")}`;
  const [counts, rows] = await env.DB.batch([
    env.DB.prepare(`SELECT v.b AS b, count(*) AS n ${from} GROUP BY v.b`).bind(...args),
    env.DB.prepare(`SELECT v.b, v.c, v.v, v.text ${from} ORDER BY v.id LIMIT ${limit} OFFSET ${offset}`).bind(...args),
  ]);
  const books = {};
  let total = 0;
  for (const { b, n } of counts.results) { books[b] = n; total += n; }
  return { total, books, rows: rows.results };
}
