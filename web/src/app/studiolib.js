// Devotional Studio's rules, shared by the Studio page and its tests (no DOM here): the shape a
// devotional is saved in, reading references, what must be filled in, and the KJV quote check.

export const CATEGORIES = ["Topics", "Seasons", "Bible journeys", "Classics"];   // none = Featured
export const DEFAULT_AUTHOR = "Friend Family Ministries";
const TOP_ORDER = ["id", "title", "subtitle", "tagline", "lede", "source", "author", "category", "tags"];
const TOP_OPTIONAL = new Set(["subtitle", "tagline", "lede", "source", "category", "tags"]);
const DAY_ORDER = ["day", "chapter", "title", "theme", "reading", "keyVerse", "jesus", "openingPrayer",
  "reflection", "question", "turn", "todo", "prayer"];
const DAY_OPTIONAL = new Set(["theme", "openingPrayer", "question", "turn", "todo"]);

const clean = (v) => (typeof v === "string" ? v.trim() : v);
const empty = (v) => v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length);

export function cleanTags(v) {
  const items = typeof v === "string" ? v.split(",") : Array.isArray(v) ? v : [];
  const out = [];
  for (const t of items) {
    const s = String(t).replace(/\s+/g, " ").trim().toLowerCase();
    if (s && !out.includes(s)) out.push(s);
  }
  return out;
}

export const paragraphs = (text) => String(text || "").replace(/\r/g, "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);

// Known keys in a fixed order, empty optional fields left out, anything else kept as it was.
export function normalize(dev) {
  const out = {};
  for (const k of TOP_ORDER) {
    let v = k === "tags" ? cleanTags(dev[k]) : clean(dev[k]);
    if (k === "category" && !CATEGORIES.includes(v)) v = null;
    if (TOP_OPTIONAL.has(k) && empty(v)) continue;
    out[k] = v ?? "";
  }
  if (!out.author) out.author = DEFAULT_AUTHOR;
  for (const [k, v] of Object.entries(dev)) if (!(k in out) && !TOP_ORDER.includes(k) && k !== "days") out[k] = v;
  if (dev.type === "daily") { if (dev.days) out.days = dev.days; return out; }
  out.days = (dev.days || []).map((d0, i) => {
    const d = { ...d0, day: i + 1 };
    if (typeof d.reflection === "string") d.reflection = paragraphs(d.reflection);
    const nd = {};
    for (const k of DAY_ORDER) {
      if (!(k in d)) continue;
      let v = clean(d[k]);
      if (DAY_OPTIONAL.has(k) && empty(v)) continue;
      if (k === "reading" && !v) continue;
      if (k === "keyVerse" || k === "jesus") v = { ref: clean((v || {}).ref || ""), text: clean((v || {}).text || "") };
      nd[k] = v;
    }
    for (const [k, v] of Object.entries(d)) if (!(k in nd) && !DAY_ORDER.includes(k)) nd[k] = v;
    return nd;
  });
  return out;
}

export function slugify(title) {
  const s = String(title || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/, "");
  return s.length >= 2 ? s : "devotional";
}

// What must be filled in before it can be published (the API checks the same).
export function problems(dev) {
  const out = [];
  if (!String(dev.title || "").trim()) out.push("The devotional needs a title.");
  if (dev.type === "daily") return out;
  if (!(dev.days || []).length) out.push("Add at least one day.");
  (dev.days || []).forEach((d, i) => {
    const need = [];
    if (!String(d.title || "").trim()) need.push("a title");
    if (!d.reading && !d.chapter) need.push("a reading");
    if (!String((d.keyVerse || {}).text || "").trim()) need.push("today's verse");
    if (!String((d.jesus || {}).text || "").trim()) need.push("the words of Jesus");
    if (!(d.reflection || []).length) need.push("a reflection");
    if (!String(d.prayer || "").trim()) need.push("a closing prayer");
    if (need.length) out.push(`Day ${d.day || i + 1} needs ` + (need.length > 1 ? need.slice(0, -1).join(", ") + " and " + need[need.length - 1] : need[0]) + ".");
  });
  return out;
}

// ---------- references ----------
const REF_RE = /^\s*(.+?)\s*(\d+)(?:\s*:\s*(\d+)(?:\s*[-–—]\s*(\d+))?)?\s*$/;

export function bookNumber(meta, name) {
  const key = String(name || "").toLowerCase().replace(/[\s.]/g, "");
  if (meta.aliases && meta.aliases[key]) return meta.aliases[key];
  const i = meta.books.findIndex((b) => b.toLowerCase().replace(/\s/g, "") === key);
  return i >= 0 ? i + 1 : null;
}

// "Psalm 55:1-8" → {label, book, chapter, from, to}. A whole chapter needs the KJV to know its last verse.
export function parseRef(meta, text, kjv) {
  const m = REF_RE.exec(text || "");
  if (!m) return null;
  const b = bookNumber(meta, m[1]);
  if (!b) return null;
  const ch = +m[2];
  let from = 1, to = null;
  if (m[3]) { from = +m[3]; to = +(m[4] || m[3]); }
  else if (kjv) to = kjv.lastVerse(b, ch);
  else to = null;
  if (!to || to < from) return null;
  const name = meta.books[b - 1] === "Psalms" ? "Psalm" : meta.books[b - 1];
  const label = m[3] ? `${name} ${ch}:${from}` + (to !== from ? `–${to}` : "") : `${name} ${ch}`;
  return { label, book: b, chapter: ch, from, to };
}

// ---------- the KJV ----------
export const norm = (s) => String(s || "").normalize("NFC").replace(/[’‘]/g, "'").replace(/\s+/g, " ").toLowerCase();

// rows: /data/text/kjv/all.json, a list of [book, chapter, [[verse, text], ...]]
export function makeKjv(rows) {
  const v = new Map(), last = new Map();
  const parts = [];
  for (const [b, c, verses] of rows) for (const [n, t] of verses) {
    v.set(`${b}:${c}:${n}`, t); parts.push(t);
    last.set(`${b}:${c}`, Math.max(last.get(`${b}:${c}`) || 0, n));
  }
  const all = norm(parts.join(" "));
  return {
    lastVerse: (b, c) => last.get(`${b}:${c}`) || null,
    verse: (b, c, n) => v.get(`${b}:${c}:${n}`) || null,
    contains: (phrase) => all.includes(norm(phrase)),
  };
}

export function passageText(meta, kjv, ref) {
  const r = parseRef(meta, ref, kjv);
  if (!r) return null;
  const out = [];
  for (let n = r.from; n <= r.to; n++) { const t = kjv.verse(r.book, r.chapter, n); if (!t) return null; out.push(t); }
  return out.join(" ");
}

const QUOTE_RE = /“([^”]+)”|"([^"]+)"/g;
export function quotesIn(text) {
  const out = [];
  for (const m of String(text || "").matchAll(QUOTE_RE)) { const q = m[1] || m[2]; if (q.split(/\s+/).length >= 4) out.push(q); }
  return out;
}
function* parts(q) {
  for (const part of q.split(/…|\.\.\./)) {
    const s = part.trim().replace(/[.,;:!?]+$/, "").trim();
    if (s.split(/\s+/).length >= 2) yield s;
  }
}

// Every quoted phrase that isn't word for word KJV, as warnings (the author's own words are fine).
export function checkQuotes(dev, kjv) {
  const warns = [];
  for (const d of dev.days || []) {
    const where = `Day ${d.day}`;
    for (const [key, label] of [["keyVerse", "today's verse"], ["jesus", "words of Jesus"]]) {
      for (const s of parts(((d[key] || {}).text) || "")) if (!kjv.contains(s)) warns.push({ day: d.day, where: `${where}, ${label}`, quote: s });
    }
    (d.reflection || []).forEach((p, i) => {
      for (const q of quotesIn(p)) for (const s of parts(q)) if (!kjv.contains(s)) warns.push({ day: d.day, where: `${where}, reflection ¶${i + 1}`, quote: s });
    });
  }
  return warns;
}

export function blankDay(n) {
  return { day: n, title: "", theme: "", keyVerse: { ref: "", text: "" }, jesus: { ref: "", text: "" }, openingPrayer: "", reflection: [], question: "", turn: "", todo: "", prayer: "" };
}

// How a person's saved item reads in the Users page: the text a person would recognize.
export function describeItem(collection, r) {
  const ref = r.book_id ? `${r.book_id}:${r.chapter || ""}${r.verse ? ":" + r.verse : ""}` : "";
  const pick = r.text || r.title || r.body || r.request || r.note || r.label || r.name || "";
  return [ref, pick].filter(Boolean).join(" · ") || (r.id ? String(r.id) : "") || collection;
}
