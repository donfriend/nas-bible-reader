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
    assert.ok(t.title);
    if (t.type === "daily") assert.ok(idx.meta[id] && idx.meta[id].type === "daily");
    else assert.ok(t.days.length && idx.meta[id].days === t.days.length, `${id} summary`);
    assert.equal(idx.meta[id].title, t.title);
  }
});

test("the hub groups devotionals into sections, Nathan's own first", async () => {
  const { groupLibrary, sectionOf } = await import("../src/app/devolib.js");
  const list = [{ id: "the-turn" }, { id: "grief", category: "Topics" }, { id: "advent", category: "Seasons" },
    { id: "overcoming-anxiety" }, { id: "john-21", category: "Bible journeys" }, { id: "daily-light", category: "Classics", type: "daily" }, { id: "x", category: "Odd" }];
  const g = groupLibrary(list);
  assert.deepEqual(g.map((s) => s.name), ["Featured", "Topics", "Seasons", "Bible journeys", "Classics"]);
  assert.deepEqual(g[0].items.map((t) => t.id), ["the-turn", "overcoming-anxiety", "x"]);
  assert.equal(sectionOf({ category: "Featured" }), "Featured");
});

test("seasonal devotionals are in season at the right time of year", async () => {
  const { inSeason, easter } = await import("../src/app/devolib.js");
  assert.equal(easter(2027).getMonth(), 2); assert.equal(easter(2027).getDate(), 28);
  assert.equal(easter(2026).getMonth(), 3); assert.equal(easter(2026).getDate(), 5);
  assert.ok(inSeason({ id: "advent" }, new Date(2026, 11, 21)));
  assert.ok(!inSeason({ id: "advent" }, new Date(2026, 11, 26)));
  assert.ok(inSeason({ id: "holy-week" }, new Date(2027, 2, 25)));
  assert.ok(!inSeason({ id: "holy-week" }, new Date(2027, 4, 1)));
  assert.ok(inSeason({ id: "fresh-start" }, new Date(2027, 0, 3)));
  assert.ok(!inSeason({ id: "grief" }, new Date(2027, 0, 3)));
});

test("daily readings step through every day of the year, Feb 29 included", async () => {
  const { stepKey, validKey, keyLabel } = await import("../src/app/devolib.js");
  assert.equal(stepKey("02-28", 1), "02-29"); assert.equal(stepKey("02-29", 1), "03-01");
  assert.equal(stepKey("12-31", 1), "01-01"); assert.equal(stepKey("01-01", -1), "12-31");
  assert.ok(validKey("02-29") && !validKey("02-30") && !validKey("13-01") && !validKey("x"));
  assert.equal(keyLabel("07-04"), "July 4");
  let k = "01-01", n = 0; do { k = stepKey(k, 1); n++; } while (k !== "01-01");
  assert.equal(n, 366);
});

test("the classics have a reading for all 366 days", () => {
  for (const id of ["daily-light", "faiths-checkbook"]) {
    const t = json(`../public/data/devotionals/${id}.json`);
    assert.equal(t.type, "daily"); assert.equal(t.category, "Classics"); assert.ok(t.author && t.year < 1929);
    let days = 0;
    for (let m = 1; m <= 12; m++) {
      const month = json(`../public/data/devotionals/${id}/${String(m).padStart(2, "0")}.json`);
      for (const e of Object.values(month)) {
        const parts = e.morning ? [e.morning, e.evening] : [e];
        for (const p of parts) assert.ok(p && p.verse && p.verse.text && ((p.paragraphs || []).length || (p.passages || []).length), `${id} ${m}`);
        days++;
      }
    }
    assert.equal(days, 366, id);
  }
});

test("searching devotionals: words, stems, accents, tags, days and categories", async () => {
  const { matches, filterLibrary, stem, fold } = await import("../src/app/devolib.js");
  const anx = { id: "overcoming-anxiety", title: "Overcoming Anxiety", tags: ["anxiety", "worry", "fear"],
    days: [{ title: "The Dread Before Anything Happens", theme: "Naming the fear honestly" }] };
  const adv = { id: "advent", title: "Advent", category: "Seasons", tags: ["christmas", "nativity"] };
  const psa = { id: "psalms-30-days", title: "30 Days in the Psalms", category: "Bible journeys", terms: "The Shepherd Psalm Comfort in the valley" };
  for (const q of ["worry", "worried", "worrying", "WORRIES", "anx", "dread", "honest"]) assert.ok(matches(anx, q), q);
  assert.ok(matches(adv, "Christmas") && matches(adv, "Chrïstmas") && matches(adv, "nativity seasons"));
  assert.ok(!matches(adv, "worry") && !matches(anx, "christmas"));
  assert.ok(matches(psa, "shepherd") && matches(psa, "valley"));     // from the index's day titles
  assert.ok(matches(anx, "") && matches(anx, "   "));
  assert.equal(stem("praying"), "pray"); assert.equal(fold("Nathan’s Café"), "nathans cafe");
  const list = [anx, adv, psa];
  assert.deepEqual(filterLibrary(list, "", "Seasons").map((t) => t.id), ["advent"]);
  assert.deepEqual(filterLibrary(list, "", "Featured").map((t) => t.id), ["overcoming-anxiety"]);
  assert.deepEqual(filterLibrary(list, "fear").map((t) => t.id), ["overcoming-anxiety"]);
  assert.deepEqual(filterLibrary(list, "fear", "Seasons"), []);
});
