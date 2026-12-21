// Devotional Studio online: its rules (shape, references, quote check), its page and links, and
// devotionals read from the API first with the site's copy as the fallback.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as S from "../src/app/studiolib.js";
import { devotionalFile, DEVOTIONALS_API } from "../src/app/data.js";

const json = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const src = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), "utf8");
const meta = json("../public/data/meta.json");
const kjv = S.makeKjv(json("../public/data/text/kjv/all.json"));

test("references parse like the desktop Studio", () => {
  assert.deepEqual(S.parseRef(meta, "Psalm 55:1-8", kjv), { label: "Psalm 55:1–8", book: 19, chapter: 55, from: 1, to: 8 });
  assert.deepEqual(S.parseRef(meta, "john 3", kjv), { label: "John 3", book: 43, chapter: 3, from: 1, to: 36 });
  assert.equal(S.parseRef(meta, "1 Pet 5:7", kjv).book, 60);
  assert.equal(S.parseRef(meta, "Nowhere 3:1", kjv), null);
  assert.equal(S.passageText(meta, kjv, "John 11:35"), "Jesus wept.");
});

test("a devotional is saved in a tidy shape", () => {
  const d = S.normalize({ title: " Hope ", tags: "Peace, peace, Fear ", category: "Nope", extra: 1,
    days: [{ title: "One", reflection: "A.\n\nB.", theme: "", keyVerse: { ref: "John 3:16" }, custom: true }] });
  assert.deepEqual(Object.keys(d), ["id", "title", "author", "tags", "extra", "days"]);
  assert.equal(d.title, "Hope"); assert.equal(d.author, S.DEFAULT_AUTHOR);
  assert.deepEqual(d.tags, ["peace", "fear"]);
  assert.deepEqual(d.days[0].reflection, ["A.", "B."]);
  assert.equal(d.days[0].day, 1); assert.ok(!("theme" in d.days[0])); assert.equal(d.days[0].custom, true);
  assert.deepEqual(d.days[0].keyVerse, { ref: "John 3:16", text: "" });
  assert.equal(S.slugify("Grief & Loss — Été"), "grief-loss-ete");
  assert.match(S.problems(d).join(" "), /Day 1 needs a reading, today's verse, the words of Jesus and a closing prayer/);
  assert.deepEqual(S.problems(S.normalize({ title: "Daily", type: "daily" })), []);
});

test("the quote check finds words that aren't KJV and passes every published devotional's verses", () => {
  const dev = { days: [{ day: 1, keyVerse: { text: "Jesus wept." }, jesus: { text: "Let not your heart be troubled … believe also in me." },
    reflection: ["He said “be not afraid of tomorrow ever again friends” and “For God so loved the world.”"] }] };
  const w = S.checkQuotes(dev, kjv);
  assert.equal(w.length, 1); assert.match(w[0].where, /reflection ¶1/);
  const t = json("../public/data/devotionals/overcoming-anxiety.json");
  for (const d of t.days) for (const k of ["keyVerse", "jesus"]) {
    const bad = S.checkQuotes({ days: [{ day: d.day, [k]: d[k] }] }, kjv);
    assert.deepEqual(bad, [], `day ${d.day} ${k}`);
  }
});

test("devotionals come from the API first, then the site's copy", async () => {
  const calls = [];
  const ok = async (url) => { calls.push(url); return { from: url }; };
  assert.equal((await devotionalFile("devotionals/index.json", ok)).from, DEVOTIONALS_API + "devotionals/index.json");
  const down = async (url) => { calls.push(url); if (url.startsWith("http")) throw new Error("offline"); return { from: url }; };
  assert.equal((await devotionalFile("devotionals/the-turn.json", down)).from, "/data/devotionals/the-turn.json");
  const gone = async (url) => { if (url.startsWith("http")) throw Object.assign(new Error("404"), { status: 404 }); return {}; };
  await assert.rejects(devotionalFile("devotionals/taken-down.json", gone), /404/);
  assert.match(src("app/data.js"), /path\.startsWith\("devotionals\/"\) \? devotionalFile\(path\)/);
});

test("the Studio is at /studio, needs a sign-in, and is linked from Settings only for administrators", () => {
  const main = src("app/main.js");
  assert.match(main, /\/\^\\\/studio\\\/\?\$\//);
  assert.match(main, /NEEDS_ACCOUNT = .*studio/);
  assert.doesNotMatch(main.slice(main.indexOf("const NAV"), main.indexOf("const ROUTES")), /studio/, "not in the menu");
  assert.match(readFileSync(new URL("../public/_redirects", import.meta.url), "utf8"), /^\/studio\/\*\s+\/\s+200$/m);
  const st = src("app/views/settings.js");
  assert.match(st, /api\("\/v1\/admin\/me"\)/); assert.match(st, /me\.admin &&/);
  const v = src("app/views/studio.js");
  assert.match(v, /This page isn't available for your account/);
  for (const t of ["Devotionals", "People", "Moderators", "Log", "Fill KJV text", "Check quotes", "Import from website", "Publish", "Unpublish", "Pause Community access", "Delete account data", "SUPABASE_SERVICE_ROLE_KEY"]) assert.ok(v.includes(t), t);
  assert.doesNotMatch(v, /service_role_key|eyJ[A-Za-z0-9]/, "no keys in the page");
});

test("privacy says administrators can access account data, and that it's logged", () => {
  const p = src("app/views/privacy.js");
  assert.match(p, /Friend Family Ministries administrators can access account data, including notes and prayer requests, to provide support, keep the community safe and comply with the law\. Each time they do, it is logged\./);
  assert.doesNotMatch(p, /\bAI\b|artificial intelligence/i);
});
