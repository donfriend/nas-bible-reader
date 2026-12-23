// What someone seems to care about, from how they use the app: books they read, talks they play,
// studies they open. Kept only on this device, fading over a few weeks, and used to choose
// what to mix into their feed.
import { prefs } from "./util.js";

const KEY = "interests", HALF_LIFE = 14 * 86400000;
const load = () => { try { return JSON.parse(prefs.get(KEY, "{}")) || {}; } catch (e) { return {}; } };

export function bump(kind, key, w = 1) {
  if (key == null || key === "") return;
  const all = load(), k = `${kind}:${key}`, now = Date.now(), cur = all[k];
  const v = cur ? cur[0] * Math.pow(0.5, (now - cur[1]) / HALF_LIFE) : 0;
  all[k] = [Math.round((v + w) * 100) / 100, now];
  // Keep the list small.
  const keys = Object.keys(all);
  if (keys.length > 120) keys.sort((a, b) => all[a][0] - all[b][0]).slice(0, keys.length - 120).forEach((x) => delete all[x]);
  prefs.set(KEY, JSON.stringify(all));
}

// { "book:43": 3.2, "show:fair-question": 1.5, ... } with today's weights.
export function weights() {
  const all = load(), now = Date.now(), out = {};
  for (const [k, [v, t]] of Object.entries(all)) out[k] = v * Math.pow(0.5, (now - t) / HALF_LIFE);
  return out;
}
export function top(kind, n = 3) {
  return Object.entries(weights()).filter(([k]) => k.startsWith(kind + ":")).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, w]) => [k.slice(kind.length + 1), w]);
}
