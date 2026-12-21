import test from "node:test";
import assert from "node:assert/strict";

const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.sessionStorage = globalThis.localStorage;
globalThis.window = { addEventListener() {} };
globalThis.document = { addEventListener() {}, visibilityState: "visible" };
Object.defineProperty(globalThis, "navigator", { value: { onLine: true }, configurable: true });

test("an expired sign-in signs out and tells the app", async () => {
  const a = await import("../src/app/account.js");
  mem.set("nbr.session", JSON.stringify({ access_token: "old", refresh_token: "r", expires_at: 1, user: { id: "u", email: "e@x" } }));
  globalThis.fetch = async () => ({ ok: false, status: 400, json: async () => ({ error_description: "Invalid Refresh Token: Refresh Token Not Found" }) });
  let told = 0;
  a.onExpired(() => told++);
  await a.sync();
  assert.equal(told, 1);
  assert.equal(a.signedIn(), false);
});

test("a 401 from the API also signs out and tells the app", async () => {
  const a = await import("../src/app/account.js");
  mem.set("nbr.session", JSON.stringify({ access_token: "ok", refresh_token: "r", expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: "u" } }));
  globalThis.fetch = async () => ({ ok: false, status: 401, json: async () => ({ error: { message: "bad token" } }) });
  let told = 0;
  a.onExpired(() => told++);
  await assert.rejects(a.api("/v1/community/feed"), /expired/);
  assert.equal(told, 1);
  assert.equal(a.signedIn(), false);
});
