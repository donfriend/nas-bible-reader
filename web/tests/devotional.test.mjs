// The Turn: 31 days in Proverbs, with every field the day view needs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const url = (p) => new URL(p, import.meta.url);
const turn = JSON.parse(readFileSync(url("../public/data/devotionals/the-turn.json"), "utf8"));
const nonEmpty = (s) => typeof s === "string" && s.trim().length > 0;

test("The Turn has 31 days, one per chapter of Proverbs", () => {
  assert.equal(turn.id, "the-turn");
  assert.equal(turn.days.length, 31);
  turn.days.forEach((d, i) => { assert.equal(d.day, i + 1); assert.equal(d.chapter, i + 1); });
});

test("every day has its title, verses, reflection, question, turn and prayer", () => {
  for (const d of turn.days) {
    for (const k of ["title", "theme", "question", "turn", "todo", "prayer"]) assert.ok(nonEmpty(d[k]), `day ${d.day} ${k}`);
    assert.match(d.keyVerse.ref, new RegExp(`^Proverbs ${d.chapter}:\\d+`), `day ${d.day} key verse is from its chapter`);
    assert.ok(nonEmpty(d.keyVerse.text) && nonEmpty(d.jesus.ref) && nonEmpty(d.jesus.text), `day ${d.day} verses`);
    assert.ok(Array.isArray(d.reflection) && d.reflection.length >= 3 && d.reflection.every(nonEmpty), `day ${d.day} reflection`);
  }
});

test("introduction, closing and the parts of the journey", () => {
  for (const part of [turn.introduction, turn.closing]) { assert.ok(nonEmpty(part.title)); assert.ok(part.paragraphs.length >= 3); }
  assert.deepEqual(Object.keys(turn.parts), ["1", "10", "30"]);
  assert.ok(nonEmpty(turn.openingPrayer) && turn.why.pillars.length === 5);
});

test("the Proverbs chapters it reads are in the KJV data", () => {
  for (let c = 1; c <= 31; c++) {
    const p = url(`../public/data/text/kjv/20/${c}.json`);
    if (!existsSync(p)) continue;   // text files are built in CI on some checkouts
    assert.ok(JSON.parse(readFileSync(p, "utf8")).length > 10);
  }
});

test("devotional progress syncs with an id the desktop app shares", async () => {
  const mem = new Map();
  globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  globalThis.window ??= { addEventListener() {} };
  const store = await import("../src/app/store.js");
  assert.ok(store.COLLECTIONS.includes("devotionals"));
  const r = store.saveDevoDay("the-turn", 5, { journal: "Lord, teach me.", step: 9 });
  assert.equal(r.id, "dv-the-turn-5"); assert.equal(r.step, 7); assert.equal(r.done, false);
  store.saveDevoDay("the-turn", 5, { done: true });
  assert.equal(store.devoDay("the-turn", 5).journal, "Lord, teach me.");
  assert.equal(store.devoDays("the-turn").filter((x) => x.done).length, 1);
  assert.equal(store.changedSince("devotionals", "").length, 1);
});
