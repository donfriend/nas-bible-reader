// Community posts: our own links become cards, and reactions read older API answers too.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

globalThis.window = globalThis.window || { addEventListener() {}, location: { origin: "https://x" } };
globalThis.document = globalThis.document || { addEventListener() {}, createElement: () => ({ setAttribute() {}, appendChild() {}, append() {} }), createTextNode: (t) => ({ t }) };
globalThis.localStorage = globalThis.localStorage || { getItem: () => null, setItem() {}, removeItem() {} };
const { splitLinks, pathKind, reactionState, REACTIONS } = await import("../src/app/postlinks.js");
const { asPost, dayText } = await import("../src/app/devoshare.js");

test("our own links come out of the text; other links stay", () => {
  const r = splitLinks("I'm on Day 5 of The Turn.\nhttps://nas-bible-reader.pages.dev/devotionals/the-turn/day/5");
  assert.equal(r.text, "I'm on Day 5 of The Turn.");
  assert.deepEqual(r.links, ["/devotionals/the-turn/day/5"]);
  assert.deepEqual(r.urls, ["https://nas-bible-reader.pages.dev/devotionals/the-turn/day/5"]);
  const o = splitLinks("See https://example.org/x and https://nas-bible-reader.pages.dev/read/43/3#v16.");
  assert.equal(o.text, "See https://example.org/x and .");
  assert.deepEqual(o.links, ["/read/43/3#v16"]);
  assert.deepEqual(splitLinks("https://nas-bible-reader.pages.dev").links, ["/"]);
  assert.deepEqual(splitLinks("no links here").links, []);
  // A devotional shared from the app: the post shows the words, and a card for the link.
  const turn = JSON.parse(readFileSync(new URL("../public/data/devotionals/the-turn.json", import.meta.url), "utf8"));
  const shared = splitLinks(asPost(dayText(turn, turn.days[2], true)));
  assert.ok(!shared.text.includes("https://"));
  assert.deepEqual(shared.links, ["/devotionals/the-turn/day/3"]);
});

test("what a link points to", () => {
  assert.deepEqual(pathKind("/devotionals/advent/day/12"), { kind: "devo-day", id: "advent", day: 12 });
  assert.deepEqual(pathKind("/devotionals/advent"), { kind: "devo", id: "advent" });
  assert.deepEqual(pathKind("/devotionals"), { kind: "devos" });
  assert.deepEqual(pathKind("/read/43/3#v16"), { kind: "verse", book: 43, chapter: 3, verse: 16 });
  assert.deepEqual(pathKind("/read/19/23"), { kind: "verse", book: 19, chapter: 23, verse: null });
  assert.equal(pathKind("/topics").kind, "page");
});

test("reactions: newer and older API answers", () => {
  assert.deepEqual(REACTIONS.map(([k, e]) => k + e), ["amen🙏", "love❤️", "praise🙌", "encouraged💪"]);
  const now = reactionState({ counts: { amen: 2, love: 1, praise: 0, encouraged: 0, prayed: 3 }, reaction: "love", reacted: ["love", "prayed"] });
  assert.equal(now.reaction, "love"); assert.equal(now.counts.prayed, 3); assert.equal(now.prayed, true);
  const old = reactionState({ amens: 4, prayed: 1, reacted: ["amen"] });
  assert.deepEqual(old.counts, { amen: 4, love: 0, praise: 0, encouraged: 0, prayed: 1 });
  assert.equal(old.reaction, "amen"); assert.equal(old.prayed, false);
});

test("notifications read naturally and open the right place", async () => {
  const { describe, hrefFor } = await import("../src/app/notify.js");
  assert.equal(describe({ type: "friend_request", from: { name: "Don" } }), "Don wants to be friends");
  assert.equal(describe({ type: "friend_accepted", from: { name: "Amy" } }), "Amy accepted your friend request");
  assert.equal(describe({ type: "comment", from: { name: "Don" }, text: "Amen!" }), "Don commented: “Amen!”");
  assert.equal(describe({ type: "reaction", kind: "prayed", count: 3, last_name: "Amy" }), "Amy and 2 others prayed for your post");
  assert.equal(describe({ type: "reaction", kind: "encouraged", count: 1, last_name: "Amy" }), "Amy was encouraged 💪 by your post");
  assert.equal(describe({ type: "reaction", kind: "encouraged", count: 2, last_name: "Amy" }), "Amy and 1 other were encouraged 💪 by your post");
  assert.equal(hrefFor({ type: "comment", post: 9 }), "/community?tab=mine&post=9&open=comments");
  assert.equal(hrefFor({ type: "friend_request" }), "/community?tab=people");
});
