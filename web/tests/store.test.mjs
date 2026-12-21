// The storage interface: records carry id/updated_at/deleted, and desktop backups import cleanly.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.window = { addEventListener() {} };
const store = await import("../src/app/store.js");

beforeEach(() => store.wipe());

test("records have sync fields and soft deletes", () => {
  assert.equal(store.toggleBookmark(43, 3, 16), true);
  const [b] = store.list("bookmarks");
  assert.equal(b.id, "bm-43-3-16");   // shared with the desktop app
  assert.ok(b.updated_at && b.deleted === false);
  assert.equal(store.toggleBookmark(43, 3, 16), false);
  assert.equal(store.list("bookmarks").length, 0);
  const raw = JSON.parse(localStorage.getItem("nbr.store.bookmarks"));
  assert.equal(raw.length, 1); assert.equal(raw[0].deleted, true);
});

test("highlights, notes and tags", () => {
  store.setHighlight(1, 1, 1, "green");
  store.setHighlight(1, 1, 1, "blue");
  assert.deepEqual(store.list("highlights").map((h) => h.color), ["blue"]);
  assert.throws(() => store.setHighlight(1, 1, 1, "red"));
  const n = store.saveNote(1, 1, 1, "In the beginning", "Creation, #faith  faith");
  assert.equal(n.tags, "creation,faith");
  store.saveNote(1, 1, 1, "", "");
  assert.equal(store.list("notes").length, 0);
});

test("plans and streak", () => {
  store.startPlan("gospels-30", "2026-01-01");
  store.setPlanDay("gospels-30", 1, true); store.setPlanDay("gospels-30", 2, true); store.setPlanDay("gospels-30", 1, false);
  assert.deepEqual(store.planState("gospels-30").days_done, [2]);
  for (const d of ["2026-03-01", "2026-03-02", "2026-03-03", "2026-03-05"]) store.markDay(d);
  const s = store.streak("2026-03-05");
  assert.equal(s.current, 1); assert.equal(s.best, 3); assert.equal(s.total, 4); assert.equal(s.weeks.length, 12);
});

test("imports the desktop app's backup (format 2)", () => {
  const desktop = {
    app: "nas-bible-reader", format: 2, profile: "Don", exported_at: "2026-05-01T10:00:00",
    bookmarks: [{ book_id: 43, chapter: 3, verse: 16, created_at: "2026-01-01", reference: "John 3:16" }],
    highlights: [{ book_id: 19, chapter: 23, verse: 1, color: "yellow", created_at: "2026-01-02" }, { book_id: 1, chapter: 1, verse: 1, color: "rainbow" }],
    notes: [{ book_id: 45, chapter: 8, verse: 28, note: "All things — see Gen 50:20", tags: "promises,providence", updated_at: "2026-02-01" }],
    plans: [{ plan_id: "bible-year", start_date: "2026-01-01", days_done: [1, 2, 3] }],
  };
  const n = store.importBackup(desktop);
  assert.deepEqual(n, { bookmarks: 1, highlights: 1, notes: 1, plans: 1, prayer: 0, reading_days: 0, devotionals: 0 });
  assert.equal(store.importBackup(desktop).bookmarks, 0);       // no duplicates on a second import
  assert.deepEqual(store.planState("bible-year").days_done, [1, 2, 3]);
  assert.throws(() => store.importBackup({ app: "something-else" }));
  const round = store.exportAll();
  store.wipe();
  const again = store.importBackup(round);
  assert.equal(again.notes, 1); assert.equal(again.bookmarks, 1);
});

test("sync: changes since a time, and merging keeps the newer copy", () => {
  const before = new Date(Date.now() - 1000).toISOString();
  store.saveNote(43, 3, 16, "mine", "");
  const [n] = store.list("notes");
  assert.equal(store.changedSince("notes", before).length, 1);
  assert.equal(store.changedSince("notes", new Date(Date.now() + 1000).toISOString()).length, 0);
  // An older copy from the server loses; a newer one wins; a new record is added; deletions sync.
  assert.equal(store.mergeRemote("notes", [{ ...n, note: "old", updated_at: "2000-01-01T00:00:00.000Z" }]), 0);
  assert.equal(store.list("notes")[0].note, "mine");
  const later = new Date(Date.now() + 60000).toISOString();
  assert.equal(store.mergeRemote("notes", [{ ...n, note: "from phone", updated_at: later }]), 1);
  assert.equal(store.list("notes")[0].note, "from phone");
  assert.equal(store.mergeRemote("bookmarks", [{ id: "b1", book_id: 1, chapter: 1, verse: 1, updated_at: later, deleted: false }]), 1);
  assert.equal(store.list("bookmarks").length, 1);
  store.mergeRemote("bookmarks", [{ id: "b1", updated_at: new Date(Date.now() + 120000).toISOString(), deleted: true }]);
  assert.equal(store.list("bookmarks").length, 0);
  assert.equal(store.mergeRemote("passwords", [{ id: "x", updated_at: later }]), 0);
});

test("an older random-id copy of the same verse is merged into one", () => {
  store.mergeRemote("notes", [{ id: "11111111-1111-4111-8111-111111111111", book_id: 1, chapter: 1, verse: 1, note: "old web", updated_at: "2026-01-01T00:00:00.000Z", deleted: false }]);
  store.mergeRemote("notes", [{ id: "nt-1-1-1", book_id: 1, chapter: 1, verse: 1, note: "desktop", updated_at: "2026-06-01T00:00:00.000Z", deleted: false }]);
  const live = store.list("notes");
  assert.equal(live.length, 1);
  assert.equal(live[0].note, "desktop");
  store.saveNote(1, 1, 1, "edited", "");
  assert.equal(store.list("notes")[0].id, "nt-1-1-1");
});
