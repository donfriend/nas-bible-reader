// The devotional library: how the hub groups devotionals, which ones are "in season", and the
// date arithmetic for classic daily readings (entries keyed "MM-DD", Feb 29 included).
// Pure functions, no DOM, so the website, its tests and (in Python) the desktop app agree.

export const SECTIONS = ["Featured", "Topics", "Seasons", "Bible journeys", "Classics"];

// A devotional with no category (or an unknown one) is one of Nathan's own: Featured.
export function sectionOf(t) {
  return SECTIONS.includes(t && t.category) && t.category !== "Featured" ? t.category : "Featured";
}

// [{ name, items: [...] }] in SECTIONS order, keeping each section in index order; empty sections left out.
export function groupLibrary(list) {
  return SECTIONS.map((name) => ({ name, items: list.filter((t) => sectionOf(t) === name) })).filter((s) => s.items.length);
}

// Western Easter Sunday (anonymous Gregorian algorithm).
export function easter(year) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}

const DAY = 864e5;
const at = (y, m, d) => new Date(y, m - 1, d);
// Seasonal devotionals by id: when they are highlighted at the top of the hub.
export const SEASONS = {
  advent: (y) => [at(y, 11, 25), at(y, 12, 25)],
  "holy-week": (y) => { const e = easter(y); return [new Date(+e - 10 * DAY), new Date(+e + DAY)]; },
  "fresh-start": (y) => [at(y, 1, 1), at(y, 1, 14)],
};
export function inSeason(t, now = new Date()) {
  const span = SEASONS[t && t.id];
  if (!span) return false;
  const today = at(now.getFullYear(), now.getMonth() + 1, now.getDate());
  const [from, to] = span(now.getFullYear());
  return today >= from && today <= to;
}

// ---------------------------------------------------------------- daily readings
const LEAP = 2024;   // a leap year, so Feb 29 is a real day when stepping through the calendar
const pad = (n) => String(n).padStart(2, "0");
export const keyOf = (d) => `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayKey = (now = new Date()) => keyOf(now);
export function validKey(k) {
  const m = /^(\d\d)-(\d\d)$/.exec(k || "");
  if (!m) return false;
  const d = at(LEAP, +m[1], +m[2]);
  return d.getMonth() + 1 === +m[1] && d.getDate() === +m[2];
}
export function stepKey(k, by) {
  const [m, d] = k.split("-").map(Number);
  return keyOf(new Date(+at(LEAP, m, d) + by * DAY + 12 * 36e5));
}
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const keyLabel = (k) => { const [m, d] = k.split("-").map(Number); return `${MONTHS[m - 1]} ${d}`; };
export const monthName = (m) => MONTHS[m - 1];
// Morning until 5 p.m., then evening, when the reading has both.
export const defaultPart = (parts, now = new Date()) => (parts && parts.includes("evening") && now.getHours() >= 17 ? "evening" : (parts && parts[0]) || null);

// ---------------------------------------------------------------- search
// Case- and accent-insensitive, with simple stems, so "worry", "worried" and "worrying" all find the same
// devotionals. Every word typed must match the start of some word in the devotional (so partial words work).
export function fold(s) {
  return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}
export function stem(w) {
  if (w.length > 4 && /(ies|ied)$/.test(w)) return w.slice(0, -3) + "y";
  if (w.length > 5 && w.endsWith("ying")) return w.slice(0, -3);
  if (w.length > 5 && w.endsWith("ing")) return w.slice(0, -3).replace(/(.)\1$/, "$1");
  if (w.length > 4 && w.endsWith("ed")) return w.slice(0, -2).replace(/(.)\1$/, "$1");
  if (w.length > 4 && /(sh|ch|x|ss)es$/.test(w)) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") && !w.endsWith("us")) return w.slice(0, -1);
  return w;
}
const words = (s) => fold(s).split(" ").filter(Boolean);
// The words a devotional can be found by: its titles and descriptions, tags, category, author, and its days.
export function searchWords(t) {
  const days = Array.isArray(t.days) ? t.days.map((d) => `${d.title || ""} ${d.theme || ""}`).join(" ") : (t.terms || "");
  const all = [t.title, t.subtitle, t.tagline, t.lede, t.category, t.author, (t.tags || []).join(" "), days].join(" ");
  const out = new Set();
  for (const w of words(all)) { out.add(w); out.add(stem(w)); }
  return out;
}
export function matches(t, query, cache) {
  const q = words(query);
  if (!q.length) return true;
  const have = cache ? (cache.get(t) || cache.set(t, [...searchWords(t)]).get(t)) : [...searchWords(t)];
  return q.every((w) => { const s = stem(w); return have.some((h) => h.startsWith(w) || h.startsWith(s) || stem(h) === s); });
}
export function filterLibrary(list, query, section = "All") {
  const cache = new Map();
  return list.filter((t) => (section === "All" || sectionOf(t) === section) && matches(t, query, cache));
}
