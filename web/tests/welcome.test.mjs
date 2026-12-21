// Joining the Community: suggested name and @handle, retrying a taken handle, when the
// welcome shows after signing in, and when the gentle reminder shows.
import test from "node:test";
import assert from "node:assert/strict";

const mem = new Map();
const store = () => ({ getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) });
globalThis.localStorage = store();
globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.window = { addEventListener() {} };
globalThis.document = { addEventListener() {}, visibilityState: "visible" };
Object.defineProperty(globalThis, "navigator", { value: { onLine: true }, configurable: true });

const w = await import("../src/app/welcome.js");
const signIn = (id) => mem.set("nbr.session", JSON.stringify({ access_token: "t", refresh_token: "r", expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id, email: "nathan.friend@example.org" } }));
const profileIs = (profile) => { globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ profile }) }); };

test("a name and @handle are suggested from Google or the email", () => {
  assert.equal(w.suggestName({ name: "Nathan Friend" }), "Nathan Friend");
  assert.equal(w.suggestName({ email: "nathan.friend42@example.org" }), "Nathan Friend");
  assert.equal(w.suggestName({}), "Friend");
  assert.equal(w.suggestHandle("Nathan Friend"), "nathanfriend");
  assert.equal(w.suggestHandle("José Núñez"), "josenunez");
  assert.equal(w.suggestHandle("", "jo@x.org"), "jofriend");
  assert.match(w.suggestHandle("A Very Long Name Indeed For Anyone"), /^[a-z0-9_]{3,20}$/);
  assert.equal(w.handleTry("nathanfriend", 0), "nathanfriend");
  assert.equal(w.handleTry("nathanfriend", 1), "nathanfriend2");
  assert.match(w.handleTry("abcdefghijklmnopqrst", 3, () => 0.5), /^abcdefghijklmnopq\d{3}$/);
});

test("Join retries with a number when the @handle is taken", async () => {
  const tried = [];
  const call = async (path, { body }) => {
    tried.push(body.handle);
    if (tried.length < 3) throw Object.assign(new Error("taken"), { code: "handle_taken" });
    return { profile: body };
  };
  const p = await w.join("Nathan Friend", "nathanfriend", { call });
  assert.equal(tried[0], "nathanfriend");
  assert.equal(tried[1], "nathanfriend2");
  assert.equal(p.handle, tried[2]);
  // A handle the person typed themselves isn't changed behind their back.
  await assert.rejects(w.join("N", "mine", { auto: false, call: async () => { throw Object.assign(new Error("@mine is taken"), { code: "handle_taken" }); } }), /taken/);
});

test("first sign-in without a profile goes to the welcome; with one, straight on", async () => {
  signIn("u1"); profileIs(null);
  assert.equal(await w.afterSignIn("/read/43/3"), "/welcome?next=%2Fread%2F43%2F3");
  signIn("u2"); profileIs({ name: "N", handle: "n123" });
  assert.equal(await w.afterSignIn("/read/43/3"), "/read/43/3");
  assert.equal(w.memo("u2").member, true);
  profileIs(null);
  assert.equal(await w.afterSignIn("/"), "/", "a member is never welcomed again");
});

test("the welcome shows once per account: Not now (or having seen it) means straight on", async () => {
  signIn("u3"); profileIs(null);
  w.remember("u3", { welcomed: true, declinedAt: Date.now() });
  assert.equal(await w.afterSignIn("/devotionals"), "/devotionals");
  // Offline: never stand in the way of reading.
  signIn("u4"); globalThis.fetch = async () => { throw new Error("offline"); };
  assert.equal(await w.afterSignIn("/"), "/");
});

test("the reminder: every 7 days at most, 4 times at most, never right after Not now", () => {
  const now = Date.UTC(2027, 0, 20), day = 864e5;
  assert.equal(w.shouldRemind({}, now, false), true, "never asked: show");
  assert.equal(w.shouldRemind({ declinedAt: now - 2 * day }, now, false), false, "declined 2 days ago");
  assert.equal(w.shouldRemind({ declinedAt: now - 8 * day }, now, false), true);
  assert.equal(w.shouldRemind({ declinedAt: now - 8 * day }, now, true), false, "not in the same session as Not now");
  assert.equal(w.shouldRemind({ lastShown: now - 3 * day, reminders: 1 }, now, false), false);
  assert.equal(w.shouldRemind({ lastShown: now - 9 * day, reminders: 3 }, now, false), true);
  assert.equal(w.shouldRemind({ lastShown: now - 30 * day, reminders: 4 }, now, false), false, "four is enough");
  assert.equal(w.shouldRemind({ member: true }, now, false), false);
});
