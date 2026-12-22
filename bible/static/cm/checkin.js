// "How are you feeling?" A quick check-in when you open the app (at most every few hours, and
// never twice if you've already told us today). What you pick tailors Lamp and Home for the day.
import { el, prefs, icon } from "./util.js";
import * as lamp from "./path.js";
import { go } from "./main.js";
import { state } from "./account.js";

const EVERY = 5 * 60 * 60 * 1000;

export function maybeAsk() {
  if (document.querySelector(".checkin") || document.querySelector(".tour")) return;
  if (lamp.todaysMoods().length) return;
  const last = +prefs.get("checkinAt", "0") || 0;
  if (Date.now() - last < EVERY) return;
  setTimeout(ask, 900);
}

export function ask() {
  if (document.querySelector(".checkin")) return;
  prefs.set("checkinAt", String(Date.now()));
  const name = ((state().name || "").trim().split(/\s+/)[0]) || "";
  const picked = new Set();
  const done = el("button.primary.checkin-done", { type: "button", disabled: true, onclick: () => {
    lamp.setMoods([...picked]); close(); go("/lamp");
  } }, "Show me a word for today");
  const grid = el("div.checkin-grid", lamp.MOODS.map((m) => {
    const b = el("button.checkin-mood", { type: "button", "aria-pressed": "false", onclick: () => {
      picked.has(m.id) ? picked.delete(m.id) : picked.add(m.id);
      b.setAttribute("aria-pressed", String(picked.has(m.id)));
      done.disabled = !picked.size;
    } }, el("span.checkin-emoji", { "aria-hidden": "true" }, icon(lamp.MOOD_ICON[m.id] || "sparkle")), el("span", m.label));
    return b;
  }));
  const box = el("div.checkin", { role: "dialog", "aria-modal": "true", "aria-labelledby": "checkin-h" },
    el("div.checkin-backdrop", { onclick: () => close() }),
    el("div.checkin-card",
      el("button.checkin-x", { type: "button", "aria-label": "Not now", onclick: () => close() }, icon("close")),
      el("p.lamp-kicker", "Lamp · quick check-in"),
      el("h2#checkin-h", name ? `How are you feeling today, ${name}?` : "How are you feeling today?"),
      el("p.hint", "Pick any that fit, and Lamp will give you a word from Scripture for each. Mixed feelings are allowed."),
      grid, done,
      el("button.checkin-skip", { type: "button", onclick: () => close() }, "Skip for now")));
  const esc = (e) => { if (e.key === "Escape") close(); };
  function close() { box.remove(); document.removeEventListener("keydown", esc); }
  document.addEventListener("keydown", esc);
  document.body.appendChild(box);
  setTimeout(() => grid.querySelector("button").focus(), 50);
}
