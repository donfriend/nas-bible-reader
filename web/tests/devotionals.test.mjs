// The guided devotionals: each one's data is complete, and its Scripture quotes are word for word KJV.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const url = (p) => new URL(p, import.meta.url);
const json = (p) => JSON.parse(readFileSync(url(p), "utf8"));
const norm = (s) => s.replace(/[’‘]/g, "'").replace(/\s+/g, " ").toLowerCase();

test("Overcoming Anxiety has 7 complete days, each with a KJV reading", () => {
  const t = json("../public/data/devotionals/overcoming-anxiety.json");
  assert.equal(t.id, "overcoming-anxiety");
  assert.equal(t.days.length, 7);
  t.days.forEach((d, i) => {
    assert.equal(d.day, i + 1);
    for (const k of ["title", "theme", "openingPrayer", "question", "turn", "todo", "prayer"]) assert.ok(d[k], `day ${d.day} ${k}`);
    assert.ok(d.reflection.length >= 4 && d.keyVerse.text && d.jesus.text);
    const ch = json(`../public/data/text/kjv/${d.reading.book}/${d.reading.chapter}.json`);
    const vs = ch.filter(([v]) => v >= d.reading.from && v <= d.reading.to);
    assert.equal(vs.length, d.reading.to - d.reading.from + 1, `day ${d.day} reading`);
  });
  assert.ok(!t.days.some((d) => d.audio), "no narration yet");
});

test("Overcoming Anxiety quotes Scripture word for word", () => {
  const t = json("../public/data/devotionals/overcoming-anxiety.json");
  const kjv = [];
  const root = url("../public/data/text/kjv/");
  for (const b of readdirSync(root).filter((x) => /^\d+$/.test(x))) for (const c of readdirSync(new URL(`${b}/`, root))) for (const [, s] of json(`../public/data/text/kjv/${b}/${c}`)) kjv.push(s);
  const all = norm(kjv.join(" "));
  const own = /^(Come once|He careth for me|I can’t keep|Lord, what I’m|Nothing bad|That’s tomorrow’s|Times He came)/;
  for (const d of t.days) {
    const quotes = [d.keyVerse.text, d.jesus.text];
    for (const p of d.reflection) for (const m of p.matchAll(/“([^”]+)”/g)) if (m[1].split(" ").length >= 4 && !own.test(m[1])) quotes.push(m[1]);
    for (const q of quotes) for (const part of norm(q).split("…")) {
      const s = part.trim().replace(/[.,;:]$/, "");
      if (s) assert.ok(all.includes(s), `Day ${d.day}: “${s}”`);
    }
  }
});

test("the devotional index lists ids in hub order, each with its file", () => {
  const idx = json("../public/data/devotionals/index.json");
  assert.ok(Array.isArray(idx.devotionals) && idx.devotionals.length >= 2);
  assert.equal(idx.devotionals[0], "the-turn");
  for (const id of idx.devotionals) {
    assert.match(id, /^[a-z0-9-]{2,60}$/);
    const t = json(`../public/data/devotionals/${id}.json`);
    assert.equal(t.id, id);
    assert.ok(t.title && t.days.length);
  }
});
