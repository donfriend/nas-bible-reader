// A posted verse image is redrawn with the same translation line the poster's preview showed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("posted verse images carry and use the translation's full name", () => {
  const ev = src("../src/app/everyday.js"), cm = src("../src/app/views/community.js");
  assert.ok(ev.includes("translation_name: translation"), "the post stores the name shown in the preview");
  assert.ok(cm.includes("translationName(d)") && !cm.includes('(d.translation || "kjv").toUpperCase())'), "the feed draws it with that name");
  const m = cm.match(/const TRANSLATION_NAMES = ({[^}]+})/);
  const names = Function(`return ${m[1]}`)();
  assert.equal(names.kjv, "King James Version");
  assert.equal(names.web, "World English Bible");
});
