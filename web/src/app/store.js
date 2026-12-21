// The one storage interface for everything a reader creates: bookmarks, highlights, notes,
// plan progress, prayer requests, reading days and devotional progress.
//
// Phase 1 keeps it in this browser (localStorage). Every record carries the fields a sync
// backend needs, so phase 2 can swap in Supabase behind the same functions:
//   id          a random UUID made on this device (also the primary key in Supabase)
//   updated_at  ISO time of the last change (last-writer-wins when merging)
//   deleted     soft delete: true instead of removing, so deletions sync too
// The rest of the app never touches localStorage for these; it calls the functions below.

const PREFIX = "nbr.store.";
export const COLLECTIONS = ["bookmarks", "highlights", "notes", "plans", "prayer", "reading_days", "devotionals"];
export const COLORS = ["yellow", "green", "blue", "pink", "purple"];
export const MAX_NOTE = 20000;

const listeners = new Set();
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit(collection) { for (const fn of listeners) { try { fn(collection); } catch (e) { console.warn(e); } } }

function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
const now = () => new Date().toISOString();

// ---------- local backend (phase 1) ----------
const mem = new Map();
const local = {
  all(collection) {
    if (!mem.has(collection)) {
      let rows = [];
      try { rows = JSON.parse(localStorage.getItem(PREFIX + collection) || "[]"); } catch (e) { rows = []; }
      mem.set(collection, Array.isArray(rows) ? rows : []);
    }
    return mem.get(collection);
  },
  save(collection) {
    try { localStorage.setItem(PREFIX + collection, JSON.stringify(mem.get(collection) || [])); }
    catch (e) { console.warn("Couldn't save", collection, e); throw new Error("Your browser's storage is full or turned off."); }
  },
};
let backend = local;   // phase 2: a Supabase-backed object with the same all()/save() shape plus sync()

window.addEventListener("storage", (e) => {   // another tab changed something
  if (e.key && e.key.startsWith(PREFIX)) { mem.delete(e.key.slice(PREFIX.length)); emit(e.key.slice(PREFIX.length)); }
});

// ---------- generic record operations ----------
export function list(collection, filter) {
  return backend.all(collection).filter((r) => !r.deleted && (!filter || filter(r)));
}
export function get(collection, id) { return list(collection).find((r) => r.id === id) || null; }

export function put(collection, fields, match) {
  const rows = backend.all(collection);
  let row = fields.id ? rows.find((r) => r.id === fields.id) : match ? rows.find((r) => !r.deleted && match(r)) : null;
  const t = now();
  if (row) Object.assign(row, fields, { updated_at: t, deleted: false });
  else { row = { id: uuid(), created_at: t, ...fields, updated_at: t, deleted: false }; rows.push(row); }
  backend.save(collection); emit(collection);
  return row;
}

export function remove(collection, idOrMatch) {
  const rows = backend.all(collection);
  const hit = rows.filter((r) => !r.deleted && (typeof idOrMatch === "function" ? idOrMatch(r) : r.id === idOrMatch));
  const t = now();
  for (const r of hit) { r.deleted = true; r.updated_at = t; }
  if (hit.length) { backend.save(collection); emit(collection); }
  return hit.length;
}

// ---------- verse-level study items ----------
const at = (b, c, v) => (r) => r.book_id === b && r.chapter === c && r.verse === v;
const inChapter = (b, c) => (r) => r.book_id === b && r.chapter === c;

export function chapterMarks(b, c) {
  const out = { bookmarks: new Set(), highlights: new Map(), notes: new Map() };
  for (const r of list("bookmarks", inChapter(b, c))) out.bookmarks.add(r.verse);
  for (const r of list("highlights", inChapter(b, c))) out.highlights.set(r.verse, r.color);
  for (const r of list("notes", inChapter(b, c))) out.notes.set(r.verse, r);
  return out;
}

// Items tied to one verse, plan or day share an id with the desktop app (bm-43-3-16 and so on),
// so the same bookmark made on two devices is one item, not two.
export const sharedId = {
  bookmarks: (r) => `bm-${r.book_id}-${r.chapter}-${r.verse}`,
  highlights: (r) => `hl-${r.book_id}-${r.chapter}-${r.verse}`,
  notes: (r) => `nt-${r.book_id}-${r.chapter}-${r.verse}`,
  plans: (r) => `pl-${r.plan_id}`,
  reading_days: (r) => `rd-${r.date}`,
};
function keyedPut(collection, fields, match) {
  const id = sharedId[collection](fields);
  remove(collection, (r) => r.id !== id && match(r));   // an older copy with a random id
  return put(collection, { ...fields, id });
}

export function toggleBookmark(b, c, v) {
  if (list("bookmarks", at(b, c, v)).length) { remove("bookmarks", at(b, c, v)); return false; }
  keyedPut("bookmarks", { book_id: b, chapter: c, verse: v }, at(b, c, v)); return true;
}

export function setHighlight(b, c, v, color) {
  if (!color) { remove("highlights", at(b, c, v)); return null; }
  if (!COLORS.includes(color)) throw new Error("Unknown colour");
  keyedPut("highlights", { book_id: b, chapter: c, verse: v, color }, at(b, c, v)); return color;
}

export function cleanTags(tags) {
  const seen = new Set();
  for (const t of String(tags || "").toLowerCase().split(/[\s,#]+/)) {
    const x = t.replace(/[^\p{L}\p{N}_-]/gu, "").slice(0, 40);
    if (x) seen.add(x);
  }
  return [...seen].slice(0, 20).join(",");
}

export function saveNote(b, c, v, note, tags) {
  note = String(note || "").trim().slice(0, MAX_NOTE);
  if (!note) { remove("notes", at(b, c, v)); return null; }
  return keyedPut("notes", { book_id: b, chapter: c, verse: v, note, tags: cleanTags(tags) }, at(b, c, v));
}

// ---------- reading plans ----------
export function planState(pid) { return list("plans", (r) => r.plan_id === pid)[0] || null; }
export function startPlan(pid, start) { return keyedPut("plans", { plan_id: pid, start_date: start, days_done: [] }, (r) => r.plan_id === pid); }
export function stopPlan(pid) { return remove("plans", (r) => r.plan_id === pid); }
export function setPlanDay(pid, day, done) {
  const p = planState(pid); if (!p) return null;
  const s = new Set(p.days_done); if (done) s.add(day); else s.delete(day);
  return put("plans", { id: p.id, days_done: [...s].sort((a, b) => a - b) });
}

// ---------- prayer list ----------
export function savePrayer(fields) {
  const clean = {
    title: String(fields.title || "").trim().slice(0, 200),
    details: String(fields.details || "").trim().slice(0, 5000),
    verses: String(fields.verses || "").trim().slice(0, 500),
    tags: cleanTags(fields.tags),
  };
  if (!clean.title) throw new Error("Give the request a short title.");
  if (fields.id) clean.id = fields.id; else { clean.answered_on = null; clean.answer_note = ""; }
  return put("prayer", clean);
}
export function answerPrayer(id, date, note) {
  return put("prayer", { id, answered_on: date || null, answer_note: date ? String(note || "").slice(0, 2000) : "" });
}

// ---------- devotional progress (The Turn and any later guided devotionals) ----------
// One record per day, with an id the desktop app shares: dv-the-turn-5.
//   done (day complete), step (last step reached), journal, turn_note, did (did today's turn)
export const devoId = (dv, day) => `dv-${dv}-${day}`;
export function devoDay(dv, day) { return get("devotionals", devoId(dv, day)); }
export function devoDays(dv) { return list("devotionals", (r) => r.devotional === dv); }
export function saveDevoDay(dv, day, fields) {
  const ex = devoDay(dv, day) || {};
  const clean = {};
  if ("done" in fields) clean.done = !!fields.done;
  if ("did" in fields) clean.did = !!fields.did;
  if ("step" in fields) clean.step = Math.max(1, Math.min(7, +fields.step || 1));
  if ("journal" in fields) clean.journal = String(fields.journal || "").slice(0, MAX_NOTE);
  if ("turn_note" in fields) clean.turn_note = String(fields.turn_note || "").slice(0, MAX_NOTE);
  return put("devotionals", { done: false, did: false, step: 1, journal: "", turn_note: "", ...ex, ...clean, id: devoId(dv, day), devotional: dv, day: +day });
}

// ---------- reading days and streak ----------
export function markDay(date, kind = "read") {
  if (list("reading_days", (r) => r.date === date).length) return false;
  keyedPut("reading_days", { date, kind }, (r) => r.date === date); return true;
}

export function streak(today) {
  const days = new Set(list("reading_days").map((r) => r.date));
  const iso = (d) => d.toISOString().slice(0, 10);
  const base = new Date(today + "T00:00:00Z");
  const back = (n) => { const d = new Date(base); d.setUTCDate(d.getUTCDate() - n); return iso(d); };
  let current = 0, i = days.has(today) ? 0 : 1;
  while (days.has(back(i))) { current++; i++; }
  const sorted = [...days].sort();
  let best = 0, run = 0, prev = null;
  for (const d of sorted) {
    run = prev && (Date.parse(d) - Date.parse(prev)) === 86400000 ? run + 1 : 1;
    best = Math.max(best, run); prev = d;
  }
  const weeks = [];
  const dow = (base.getUTCDay() + 6) % 7;   // Monday first
  const start = 7 * 11 + dow;              // 12 weeks ending this week
  for (let w = 0; w < 12; w++) {
    const row = [];
    for (let d = 0; d < 7; d++) {
      const n = start - (w * 7 + d), date = back(n);
      row.push({ date, read: days.has(date), future: n < 0 });
    }
    weeks.push(row);
  }
  return { current, best, total: days.size, today: days.has(today), weeks };
}

// ---------- backup: export and import ----------
export function exportAll() {
  const out = { app: "nas-bible-reader", format: 2, source: "web", exported_at: now() };
  for (const c of COLLECTIONS) out[c] = list(c).map(({ deleted, ...r }) => r);
  return out;
}

// Accepts this web app's own export and the desktop app's backup (Settings → Export, format 2).
// Merges: an item that already exists for the same verse/plan is updated only if the backup is newer.
export function importBackup(data) {
  if (!data || typeof data !== "object" || data.app !== "nas-bible-reader") throw new Error("That isn’t a Gather Bible backup file.");
  const n = { bookmarks: 0, highlights: 0, notes: 0, plans: 0, prayer: 0, reading_days: 0, devotionals: 0 };
  const int = (x) => (Number.isInteger(+x) && +x > 0 ? +x : 0);
  const verse = (r) => {
    const b = int(r.book_id), c = int(r.chapter), v = int(r.verse);
    return b && b <= 66 && c && v && c <= 150 && v <= 176 ? { book_id: b, chapter: c, verse: v } : null;
  };
  const newer = (existing, stamp) => !existing || !stamp || !existing.updated_at || String(stamp) > existing.updated_at;
  const rows = (k) => (Array.isArray(data[k]) ? data[k].slice(0, 100000) : []);

  for (const r of rows("bookmarks")) {
    const p = verse(r); if (!p) continue;
    if (!list("bookmarks", at(p.book_id, p.chapter, p.verse)).length) { keyedPut("bookmarks", p, at(p.book_id, p.chapter, p.verse)); n.bookmarks++; }
  }
  for (const r of rows("highlights")) {
    const p = verse(r); if (!p || !COLORS.includes(r.color)) continue;
    const ex = list("highlights", at(p.book_id, p.chapter, p.verse))[0];
    if (newer(ex, r.updated_at || r.created_at)) { keyedPut("highlights", { ...p, color: r.color }, at(p.book_id, p.chapter, p.verse)); n.highlights++; }
  }
  for (const r of rows("notes")) {
    const p = verse(r); const note = String(r.note || "").trim().slice(0, MAX_NOTE);
    if (!p || !note) continue;
    const ex = list("notes", at(p.book_id, p.chapter, p.verse))[0];
    if (newer(ex, r.updated_at || r.created_at)) { keyedPut("notes", { ...p, note, tags: cleanTags(r.tags) }, at(p.book_id, p.chapter, p.verse)); n.notes++; }
  }
  for (const r of rows("plans")) {
    if (typeof r.plan_id !== "string" || !/^\d{4}-\d\d-\d\d$/.test(r.start_date || "")) continue;
    const days = (Array.isArray(r.days_done) ? r.days_done : []).map(int).filter(Boolean);
    const ex = planState(r.plan_id);
    const merged = [...new Set([...(ex ? ex.days_done : []), ...days])].sort((a, b) => a - b);
    put("plans", { plan_id: r.plan_id, start_date: ex ? ex.start_date : r.start_date, days_done: merged }, (x) => x.plan_id === r.plan_id);
    n.plans++;
  }
  for (const r of rows("prayer").concat(rows("prayers"))) {
    const title = String(r.title || "").trim(); if (!title) continue;
    if (list("prayer", (x) => x.title === title && (x.created_at || "").slice(0, 10) === String(r.created_at || "").slice(0, 10)).length) continue;
    put("prayer", { title: title.slice(0, 200), details: String(r.details || "").slice(0, 5000), verses: String(r.verses || "").slice(0, 500),
      tags: cleanTags(r.tags), answered_on: /^\d{4}-\d\d-\d\d$/.test(r.answered_on || "") ? r.answered_on : null,
      answer_note: String(r.answer_note || "").slice(0, 2000), created_at: r.created_at || now() });
    n.prayer++;
  }
  for (const r of rows("devotionals")) {
    if (!r || typeof r.devotional !== "string" || !/^[a-z0-9-]{1,40}$/.test(r.devotional) || !int(r.day)) continue;
    const ex = devoDay(r.devotional, int(r.day));
    if (newer(ex, r.updated_at)) { saveDevoDay(r.devotional, int(r.day), r); n.devotionals++; }
  }
  for (const r of rows("reading_days").concat(rows("streak"))) {
    const d = typeof r === "string" ? r : r && (r.date || r.day);
    if (/^\d{4}-\d\d-\d\d$/.test(d || "") && markDay(d, (r && r.kind) || "read")) n.reading_days++;
  }
  return n;
}

// For tests and "Delete everything on this device".
export function wipe() {
  for (const c of COLLECTIONS) { try { localStorage.removeItem(PREFIX + c); } catch (e) { /* ignore */ } mem.delete(c); emit(c); }
}

// ---------- sync support (used by account.js) ----------
// Records changed on this device after a given time, including deletions, to send to the server.
export function changedSince(collection, iso) {
  return backend.all(collection).filter((r) => !iso || (r.updated_at || "") > iso);
}
// Records from the server: keep whichever copy is newer. Returns how many changed here.
export function mergeRemote(collection, rows) {
  if (!COLLECTIONS.includes(collection) || !Array.isArray(rows) || !rows.length) return 0;
  const local = backend.all(collection);
  const byId = new Map(local.map((r) => [r.id, r]));
  let n = 0;
  for (const r of rows) {
    if (!r || typeof r.id !== "string") continue;
    const mine = byId.get(r.id);
    if (!mine) { local.push(r); byId.set(r.id, r); n++; }
    else if ((r.updated_at || "") > (mine.updated_at || "")) { Object.keys(mine).forEach((k) => delete mine[k]); Object.assign(mine, r); n++; }
  }
  // The same verse, plan or day under two ids (one made before ids were shared): keep the newest.
  const key = sharedId[collection];
  if (key) {
    const live = new Map();
    for (const r of local) {
      if (r.deleted || (collection !== "plans" && collection !== "reading_days" && !r.book_id)) continue;
      const k = key(r), other = live.get(k);
      if (!other) { live.set(k, r); continue; }
      const [keep, drop] = (r.updated_at || "") > (other.updated_at || "") ? [r, other] : [other, r];
      drop.deleted = true; drop.updated_at = new Date().toISOString(); live.set(k, keep); n++;
    }
  }
  if (n) { backend.save(collection); emit(collection); }
  return n;
}
