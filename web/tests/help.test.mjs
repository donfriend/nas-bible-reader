// The how-to guide: data shape, safe inline bold, and the one-time welcome card.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseInline } from "../src/app/help.js";

const help = JSON.parse(readFileSync(new URL("../public/data/help.json", import.meta.url), "utf8"));

test("help.json has titled sections with known block types", () => {
  assert.ok(help.title && help.intro && help.sections.length >= 10);
  const ids = new Set();
  for (const s of help.sections) {
    assert.match(s.id, /^[a-z0-9-]+$/); assert.ok(!ids.has(s.id)); ids.add(s.id);
    assert.ok(s.title && s.blocks.length);
    for (const b of s.blocks) {
      assert.ok(["p", "ul", "ol", "table"].includes(b.type), b.type);
      if (b.type === "table") for (const r of b.rows) assert.equal(r.length, b.head.length);
    }
  }
  for (const want of ["getting-started", "verse-tools", "devotionals", "community", "desktop", "troubleshooting"]) assert.ok(ids.has(want), want);
});

test("bold marks become text parts, never HTML", () => {
  assert.deepEqual(parseInline("Tap **Read** now"), [{ t: "Tap ", b: false }, { t: "Read", b: true }, { t: " now", b: false }]);
  assert.deepEqual(parseInline("**Join:** go"), [{ t: "Join:", b: true }, { t: " go", b: false }]);
  assert.deepEqual(parseInline("<b>x</b>"), [{ t: "<b>x</b>", b: false }]);
});
