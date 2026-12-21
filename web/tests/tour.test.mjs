// The quick tour script and the terms page data.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const url = (p) => new URL(p, import.meta.url);

test("the tour has five steps, Skip, Back/Next and Escape handling", () => {
  const src = readFileSync(url("../../bible/static/tour.js"), "utf8");
  const listeners = [];
  const win = { document: { addEventListener: (t, f) => listeners.push(t), querySelectorAll: () => [] }, location: { search: "" } };
  win.window = win;
  vm.runInNewContext(src, win);
  const T = win.HolyTour;
  assert.equal(T.STEPS.length, 5);
  assert.deepEqual(JSON.parse(JSON.stringify(T.STEPS.map((s) => s.title))), ["Tap a verse", "Listen", "Search", "Devotionals", "Bible and Community"]);
  assert.ok(T.STEPS[3].signinText.includes("free account"));
  assert.ok(src.includes("Skip tour") && src.includes('"Escape"') && src.includes("prefers-reduced-motion") && src.includes('aria-modal="true"'));
  assert.ok(listeners.includes("click"), "data-tour-start buttons are wired");
  assert.equal(T.resume(), false, "nothing pending, not on the reader");
});

test("terms page: every required section, support email, 988, and no mention of AI", () => {
  const t = JSON.parse(readFileSync(url("../public/data/terms.json"), "utf8"));
  assert.equal(t.title, "Terms and disclosures");
  assert.equal(t.updated, "December 21, 2026");
  const ids = t.sections.map((s) => s.id);
  for (const id of ["who", "free", "study-aids", "sources", "advice", "community", "age", "account", "as-is", "changes"]) assert.ok(ids.includes(id), id);
  const all = JSON.stringify(t);
  assert.ok(all.includes("support@friendfamilyministries.org") && all.includes("988") && all.includes("911") && all.includes("13"));
  assert.ok(!/\b(AI|A\.I\.|artificial intelligence|model|Claude|Anthropic|OpenAI|GPT)\b/i.test(all), "no AI wording");
  for (const s of t.sections) for (const b of s.blocks) if (b.type === "links") for (const x of b.items) assert.match(x.href, /^(https:|mailto:|\/)/);
  const desk = readFileSync(url("../../bible/data/terms.json"), "utf8");
  assert.equal(desk, readFileSync(url("../public/data/terms.json"), "utf8"), "desktop has the same text");
});
