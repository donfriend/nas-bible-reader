// "Remind me": set a notification for something in the app (a verse, a devotional day, a post, a song for
// worship) at a time you pick, once or on chosen days. Notifications for now; the records are kept so the
// phone app can make real alarms from them later.
import { el, clear, toast, icon } from "./util.js";
import { api, signedIn } from "./account.js";
import { sheet } from "./everyday.js";
import * as rem from "./reminders.js";

export const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "America/New_York";
export const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const timeLabel = (hhmm) => { const [h, m] = String(hhmm).split(":").map(Number); return new Date(2000, 0, 1, h, m).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); };

export function whenText(a) {
  const t = timeLabel(a.time);
  if (!a.days) {
    const d = new Date(a.date + "T12:00:00"), today = localDay(), tmr = localDay(new Date(Date.now() + 864e5));
    return `${a.date === today ? "Today" : a.date === tmr ? "Tomorrow" : d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })} at ${t}`;
  }
  if (a.days === 127) return `Every day at ${t}`;
  if (a.days === 62) return `Weekdays at ${t}`;
  if (a.days === 65) return `Weekends at ${t}`;
  return `${DAY_NAMES.filter((_, i) => a.days & (1 << i)).join(", ")} at ${t}`;
}

// Makes sure this device can get notifications. Doesn't switch on the daily reminder if it wasn't on.
export async function ensurePush() {
  // The desktop app can't show notifications itself; reminders go to the phones where they're on.
  if (rem.elsewhere) return { on: true };
  if (!rem.supported()) throw new Error(/iPhone|iPad|iPod/.test(navigator.userAgent) && !(matchMedia("(display-mode: standalone)").matches || navigator.standalone)
    ? "On iPhone, reminders work once Gather Bible is on your Home Screen." : "This browser can't show notifications. Try Chrome, Edge or Safari.");
  const s = await rem.state();
  if (s.on) return s;
  return rem.enable("07:30", true, false);
}

// The sheet: what to say, when, and how often.
// extra: fields shown first; collect(): overrides read from them when saving; at / repeat: starting time and how often.
export function remindSheet({ title = "", body = "", url = "/", song = null, kind = "reminder", heading = "Remind me", extra = [], collect = null, at = null, repeat: rep0 = "once", hideTitle = false, onSaved = null } = {}) {
  if (!signedIn()) { location.href = `/signin?next=${encodeURIComponent(location.pathname + location.search)}`; return; }
  const s = sheet(heading);
  const inHour = new Date(Date.now() + 60 * 60 * 1000);
  const what = el("input", { type: "text", maxlength: 120, value: title, "aria-label": "What to remind you of" });
  const note = el("textarea", { rows: 3, maxlength: 300, "aria-label": "Message" }); note.value = body;
  const time = el("input.rm-time", { type: "time", step: 300, value: at || `${String(inHour.getHours()).padStart(2, "0")}:00`, "aria-label": "Time" });
  const date = el("input", { type: "date", value: localDay(), min: localDay(), "aria-label": "Day" });
  let repeat = rep0, days = 0;
  const dayBtns = DAY_NAMES.map((d, i) => el("button.al-day", { type: "button", "aria-pressed": "false", onclick: (e) => {
    days ^= 1 << i; e.currentTarget.setAttribute("aria-pressed", String(!!(days & (1 << i)))); } }, d[0]));
  const dayRow = el("div.al-days", { hidden: true }, dayBtns);
  const dateRow = el("label.al-field", { hidden: repeat !== "once" }, el("span", "Day"), date);
  const reps = [["once", "Once"], ["daily", "Every day"], ["weekdays", "Weekdays"], ["custom", "Pick days"]];
  const repBtns = reps.map(([k, l]) => el("button.al-chip", { type: "button", "aria-pressed": String(k === repeat), onclick: () => {
    repeat = k; repBtns.forEach((b, i) => b.setAttribute("aria-pressed", String(reps[i][0] === k)));
    dateRow.hidden = k !== "once"; dayRow.hidden = k !== "custom";
  } }, l));
  const quick = [["In an hour", () => { const d = new Date(Date.now() + 3600e3); return [localDay(d), `${String(d.getHours()).padStart(2, "0")}:${String(Math.floor(d.getMinutes() / 5) * 5).padStart(2, "0")}`]; }],
    ["Tonight", () => [localDay(), "20:00"]], ["Tomorrow morning", () => [localDay(new Date(Date.now() + 864e5)), "07:00"]]];
  const quickRow = el("div.al-quick", quick.map(([l, f]) => el("button.al-chip", { type: "button", onclick: () => {
    const [d, t] = f(); date.value = d; time.value = t; repBtns[0].click(); } }, l)));
  const msg = el("p.auth-msg", { role: "status" });
  const save = el("button.primary", { type: "submit" }, icon("bell"), " Set reminder");
  s.body.append(el("form.al-form", { onsubmit: async (e) => {
    e.preventDefault(); msg.textContent = "";
    const d = repeat === "daily" ? 127 : repeat === "weekdays" ? 62 : repeat === "custom" ? days : 0;
    if (repeat === "custom" && !d) { msg.className = "auth-msg error"; msg.textContent = "Pick at least one day."; return; }
    if (!d && date.value === localDay()) {
      const [h, m] = time.value.split(":").map(Number), n = new Date();
      if (h * 60 + m <= n.getHours() * 60 + n.getMinutes()) { msg.className = "auth-msg error"; msg.textContent = "That time has passed today. Pick a later time or another day."; return; }
    }
    save.disabled = true;
    try {
      await ensurePush();
      const more = collect ? await collect() : {};
      await api("/v1/alarms", { method: "POST", body: { kind, title: what.value || title || "Reminder", body: note.value, url, song, ...more, time: time.value, days: d, date: d ? null : date.value, tz: tz() } });
      s.close(); if (onSaved) onSaved();
      toast(`Reminder set: ${whenText({ time: time.value, days: d, date: date.value })}`);
    } catch (err) { msg.className = "auth-msg error"; msg.textContent = err.message; save.disabled = false; }
  } },
    ...extra,
    el("label.al-field", { hidden: hideTitle }, el("span", "Remind me about"), what),
    el("label.al-field", el("span", "Message"), note),
    quickRow,
    el("div.al-when", el("label.al-field", el("span", "Time"), time), dateRow),
    el("div.al-reps", repBtns), dayRow,
    song ? el("p.hint.al-song", icon("music"), " Includes a song to play when it goes off.") : null,
    msg, save,
    el("p.hint", rem.elsewhere ? "Sent as a notification to your phone (where you’ve turned on Gather Bible notifications). " : "Sent as a notification to the devices where you’ve turned them on. ", el("a", { href: "/reminders" }, "All your reminders"))));
  return s;
}

// A verse's reminder: its words as the message, opening the verse.
export function remindVerse({ ref, text, book, chapter, verse }) {
  return remindSheet({ title: ref, body: text.length > 280 ? text.slice(0, 277).replace(/\s+\S*$/, "") + "…" : text, url: `/read/${book}/${chapter}#v${verse}` });
}

// The little bell button used beside things you can be reminded of.
export function remindButton(opts, label = "Remind me") {
  return el("button.linkbtn.al-btn", { type: "button", onclick: (e) => { e.preventDefault(); e.stopPropagation(); remindSheet(typeof opts === "function" ? opts() : opts); } }, icon("bell"), " ", label);
}

export { clear };
