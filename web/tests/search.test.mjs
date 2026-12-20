// Search parity with the desktop app (2.4.3): stems, KJV endings, irregular forms, phrases, prefix fallback.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Index } from "../src/app/search.js";
import { stem } from "../src/app/stemmer.js";

const DATA = new URL("../public/data/", import.meta.url);
const meta = JSON.parse(readFileSync(new URL("meta.json", DATA)));
const idx = new Index(JSON.parse(readFileSync(new URL("text/kjv/all.json", DATA))));
const run = (q, o = {}) => idx.search(q, { wordforms: meta.wordforms, otLast: meta.ot_last, ...o });
const refs = (r) => r.ids.map((i) => idx.refs[i].join("/"));

test("index covers every KJV verse", () => { assert.equal(idx.refs.length, 31102); });

test("divorce finds 11 KJV verses (divorced, divorcement)", () => {
  const r = run("divorce");
  assert.equal(r.ids.length, 11);
  assert.ok(refs(r).includes("40/5/31"));
});

test("go finds went and gone (irregular forms)", () => {
  const r = run("go");
  const words = new Set(r.ids.flatMap((i) => idx.words[i]));
  for (const w of ["went", "gone", "goeth", "go"]) assert.ok(words.has(w), w);
  assert.ok(r.match("went") && r.match("gone"));
});

test("KJV endings: believe finds believeth", () => {
  const r = run("believe");
  assert.ok(r.ids.some((i) => idx.words[i].includes("believeth")));
});

test("quotes give an exact phrase", () => {
  const r = run('"put away"');
  assert.equal(r.mode, "phrase");
  assert.ok(r.ids.length > 0);
  for (const i of r.ids) assert.match(idx.text[i].toLowerCase(), /put(teth|ting)? away/);
  assert.ok(r.ids.length < run("put away").ids.length);
});

test("proph falls back to words starting with it", () => {
  const r = run("proph");
  assert.ok(r.note.includes("starting with"));
  const words = new Set(r.ids.flatMap((i) => idx.words[i]));
  assert.ok(words.has("prophet") && words.has("prophecy"));
});

test("book and testament filters", () => {
  assert.ok(run("love", { book: 62 }).ids.every((i) => idx.refs[i][0] === 62));
  assert.ok(run("love", { testament: "nt" }).ids.every((i) => idx.refs[i][0] >= 40));
});

test("Porter stemmer", () => {
  assert.equal(stem("divorced"), "divorc");
  assert.equal(stem("loving"), "love");
  assert.equal(stem("running"), "run");
});
