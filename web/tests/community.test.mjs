import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), "utf8");

test("Community opens with a slim Share row; the full composer waits for a tap", () => {
  const c = src("app/views/community.js");
  assert.match(c, /composer\(\(\) => go\(`\/community\?tab=\$\{tab\}`, \{ replace: true \}\), \{ collapsed: true/);
  assert.match(c, /button\.cm-pill", \{ type: "button", "aria-expanded": "false", "aria-controls": "cm-compose"/);
  assert.match(c, /form\.hidden = true/);
  assert.match(c, /"Cancel"/);
  // Prefilled posts (a verse, a picture, a devotional) open ready to post.
  for (const f of ["app/devoshare.js", "app/everyday.js", "app/views/read.js"]) assert.doesNotMatch(src(f), /collapsed: true/, f);
  assert.match(src("community.css"), /\.cm-compose\[hidden\], \.cm-start\[hidden\] \{ display: none; \}/);
});
