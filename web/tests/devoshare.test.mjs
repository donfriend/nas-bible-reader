// Sharing The Turn, and Day 1's recorded narration.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";

globalThis.window = globalThis.window || { addEventListener() {}, location: { origin: "https://x" } };
globalThis.document = globalThis.document || { addEventListener() {}, createElement: () => ({ setAttribute() {}, appendChild() {}, append() {} }), createTextNode: (t) => ({ t }) };
globalThis.localStorage = globalThis.localStorage || { getItem: () => null, setItem() {}, removeItem() {} };
const { journeyText, progressText, dayText, asPost, devoUrl, SITE } = await import("../src/app/devoshare.js");

const url = (p) => new URL(p, import.meta.url);
const turn = JSON.parse(readFileSync(url("../public/data/devotionals/the-turn.json"), "utf8"));

test("share links point at the public website", () => {
  assert.equal(devoUrl(), `${SITE}/devotionals/the-turn`);
  assert.equal(devoUrl(5), `${SITE}/devotionals/the-turn/day/5`);
});

test("the whole devotional, progress and a day each have plain text and a link", () => {
  const j = journeyText(turn);
  assert.match(j.text, /^The Turn: A 31-day journey in Proverbs\./);
  assert.equal(j.url, devoUrl());
  assert.match(progressText(turn, 5).text, /finished 5 of 31 days of The Turn/);
  assert.match(progressText(turn, 31).text, /finished all 31 days/);
  const d = dayText(turn, turn.days[4], true);
  assert.match(d.text, /^I just finished Day 5 of 31 in The Turn: /);
  assert.ok(d.text.includes(turn.days[4].turn));
  assert.equal(d.url, devoUrl(5));
  assert.match(dayText(turn, turn.days[0], false).text, /^I'm on Day 1 of 31/);
  assert.ok(asPost(d).endsWith(`\n${devoUrl(5)}`));
});

test("Every day has its narration, and the files are there", () => {
  assert.equal(turn.days.length, 31);
  turn.days.forEach((d, i) => {
    const nn = String(i + 1).padStart(2, "0");
    assert.equal(d.audio, `/audio/devotionals/the-turn/day-${nn}.mp3`);
    const f = url(`../public${d.audio}`);
    assert.ok(existsSync(f), `narration file exists for day ${i + 1}`);
    assert.ok(statSync(f).size > 500_000 && statSync(f).size < 25 * 1048576, `narration size for day ${i + 1}`);
  });
  assert.ok(turn.days[0].audioNote, "Day 1 notes that it begins with the introduction");
});

test("Day 1 talks to the reader and keeps the KJV wording", () => {
  const all = turn.days[0].reflection.join(" ");
  assert.ok(all.includes("So you’re never too far behind to start."));
  assert.ok(all.includes("“eat of the fruit of their own way.”"));
  assert.ok(all.includes("“The fear of the LORD is the beginning of knowledge.”"));
  assert.ok(!all.includes("This is a hard place to start"), "the opening now lives in the introduction");
});

test("one Share button: its menu offers the share sheet or copy, Community or sign-in, and Copy link", async () => {
  const { shareMenuItems, journeyText, dailyText } = await import("../src/app/devoshare.js");
  assert.deepEqual(shareMenuItems(true, true), ["share", "post", "copy"]);
  assert.deepEqual(shareMenuItems(false, false), ["copy-text", "signin", "copy"]);
  const s = journeyText({ id: "daily-light", title: "Daily Light on the Daily Path", author: "Samuel Bagster" });
  assert.equal(s.text, "Daily Light on the Daily Path. By Samuel Bagster.");
  assert.ok(!/undefined/.test(s.text));
  const d = dailyText({ id: "daily-light", title: "Daily Light" }, "12-21", "evening", "December 21, evening");
  assert.equal(d.url, "https://nas-bible-reader.pages.dev/devotionals/daily-light?date=12-21&part=evening");
});
