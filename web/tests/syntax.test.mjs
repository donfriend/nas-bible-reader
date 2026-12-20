// Every browser module must at least parse: a syntax error in one view breaks that whole page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const src = fileURLToPath(new URL("../src/", import.meta.url));
const files = [];
(function walk(d) { for (const e of readdirSync(d, { withFileTypes: true })) e.isDirectory() ? walk(d + e.name + "/") : e.name.endsWith(".js") && files.push(d + e.name); })(src);

test("all browser modules parse", () => {
  assert.ok(files.length > 10);
  for (const f of files) execFileSync(process.execPath, ["--check", f]);
});
