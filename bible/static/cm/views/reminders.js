// Your reminders and worship alarms: everything you've asked to be reminded of, a way to start the day
// with a verse and a song, and the Saturday-night "going to church tomorrow?" question.
import { el, clear, toast, icon } from "../util.js";
import { api } from "../account.js";
import { go } from "../main.js";
import * as data from "../data.js";
import { remindSheet, whenText, ensurePush, DAY_NAMES, timeLabel } from "../alarms.js";

// Verses to wake up to, and well-loved hymns to play with them (titles only: the song opens on YouTube).
const WORSHIP_VERSES = [
  ["Psalm 118:24", 19, 118, 24], ["Lamentations 3:22–23", 25, 3, 22, 23], ["Psalm 5:3", 19, 5, 3], ["Psalm 143:8", 19, 143, 8],
  ["Psalm 100:4", 19, 100, 4], ["Psalm 59:16", 19, 59, 16], ["Isaiah 40:31", 23, 40, 31], ["Psalm 90:14", 19, 90, 14],
  ["Colossians 3:16", 51, 3, 16], ["Psalm 30:5", 19, 30, 5]];
const HYMNS = ["Amazing Grace", "Holy, Holy, Holy", "Great Is Thy Faithfulness", "It Is Well with My Soul", "Be Thou My Vision",
  "How Great Thou Art", "Come Thou Fount of Every Blessing", "Morning Has Broken", "Doxology"];
export const songSearch = (title) => `https://www.youtube.com/results?search_query=${encodeURIComponent(`${title} worship`)}`;

async function verseText(b, c, v, v2) {
  const code = data.meta() && (data.meta().translations || {}).web ? "web" : "kjv";
  const vs = await data.chapter(code, b, c).catch(() => []);
  return vs.filter(([n]) => n >= v && n <= (v2 || v)).map(([, t]) => t).join(" ");
}

export async function render(view, { id }, _id, alive) {
  if (!data.meta()) await data.loadMeta();
  if (id) return landing(view, +id, alive);
  const r = await api("/v1/alarms");
  if (!alive()) return {};
  const tomorrowSun = (() => { const d = new Date(); d.setDate(d.getDate() + ((7 - d.getDay()) % 7 || 7)); return d; })();
  const plan = await api(`/v1/sunday/plan?day=${tomorrowSun.toISOString().slice(0, 10)}`).catch(() => ({}));
  if (!alive()) return {};

  const list = el("div.al-list");
  const paint = (alarms) => {
    if (!alarms.length) return clear(list, el("p.hint.al-empty", "Nothing yet. Tap the bell on a verse, a devotional or a post, or set a worship alarm below."));
    clear(list, alarms.map((a) => {
      const sw = el("input", { type: "checkbox", checked: a.on, "aria-label": a.on ? "On" : "Off", onchange: async () => {
        try { const n = await api(`/v1/alarms/${a.id}`, { method: "POST", body: { on: sw.checked } }); Object.assign(a, n); toast(n.on ? "On" : "Off"); } catch (e) { sw.checked = !sw.checked; toast(e.message); }
      } });
      return el("div.panel.al-row" + (a.on ? "" : ".is-off"),
        el("span.al-ic", icon(a.kind === "worship" ? "music" : a.kind.startsWith("sunday") ? "church" : "bell")),
        el("a.al-main", { href: a.song ? `/reminders/${a.id}` : a.url }, el("strong", a.title), el("span.hint", whenText(a)), a.body ? el("span.al-body", a.body) : null),
        el("div.al-side", el("label.switch", sw, el("span.switch-ui", { "aria-hidden": "true" })),
          el("button.linkbtn.al-del", { type: "button", "aria-label": `Delete ${a.title}`, title: "Delete", onclick: async () => {
            try { await api(`/v1/alarms/${a.id}`, { method: "DELETE" }); r.alarms = r.alarms.filter((x) => x.id !== a.id); paint(r.alarms); toast("Deleted"); } catch (e) { toast(e.message); }
          } }, icon("trash"))));
    }));
  };
  paint(r.alarms);

  const satBox = el("label.al-toggle");
  if (plan.saturday_ask != null) {
    const cb = el("input", { type: "checkbox", checked: plan.saturday_ask, onchange: async () => {
      try { await api("/v1/sunday/ask", { method: "POST", body: { on: cb.checked } }); toast(cb.checked ? "We'll ask on Saturday evenings" : "No more Saturday questions"); } catch (e) { cb.checked = !cb.checked; toast(e.message); }
    } });
    satBox.append(cb, el("span", el("strong", "Ask me on Saturday night"), el("span.hint", "“Going to church tomorrow?” Pick your church and we’ll plan your morning.")));
  } else satBox.hidden = true;

  clear(view, el("section.al-page",
    el("header.al-head", el("h1", icon("bell"), " Reminders"), el("p.hint", "Notifications at the times you choose. Tap the bell on any verse, devotional day or post to add one.")),
    el("div.al-new",
      el("button.primary", { type: "button", onclick: () => worshipAlarm(() => go("/reminders", { replace: true })) }, icon("music"), " New worship alarm"),
      el("button", { type: "button", onclick: () => remindSheet({ title: "", body: "", url: "/", heading: "New reminder" }) }, icon("bell"), " New reminder")),
    list,
    el("section.panel.al-sunday", el("h2", icon("church"), " Sundays"),
      el("p", el("a", { href: `/sunday/plan?day=${tomorrowSun.toISOString().slice(0, 10)}` }, "Plan this Sunday"), el("span.hint", " · which church, when to get up and when to leave")),
      satBox),
    el("p.hint.al-foot", "On a phone, reminders come as notifications, not alarms with sound: the phone decides how they sound. Keep notifications on for Gather Bible.")));
  return { title: "Reminders" };
}

// A worship alarm: a verse and a song to start the day with, on the days you pick.
function worshipAlarm(done) {
  let verse = WORSHIP_VERSES[0];
  const preview = el("p.al-preview");
  const setVerse = async (v) => { verse = v; preview.textContent = "…"; const t = await verseText(v[1], v[2], v[3], v[4]); preview.textContent = `“${t}” ${v[0]}`; };
  const vSel = el("select", { "aria-label": "Verse", onchange: () => setVerse(WORSHIP_VERSES.find((x) => x[0] === vSel.value)) }, WORSHIP_VERSES.map((v) => el("option", { value: v[0] }, v[0])));
  const songIn = el("input", { type: "text", maxlength: 80, value: HYMNS[0], list: "al-hymns", "aria-label": "Song" });
  setVerse(verse);
  const s = remindSheet({ heading: "Worship alarm", kind: "worship", title: "Good morning", hideTitle: true, at: "06:30", repeat: "daily", onSaved: done,
    extra: [el("label.al-field", el("span", "Verse"), vSel), preview,
      el("label.al-field", el("span", "Song to play"), songIn, el("datalist#al-hymns", HYMNS.map((h) => el("option", { value: h }))),
        el("span.hint", "Pick a hymn or type any song. It opens on YouTube when the alarm goes off."))],
    collect: () => ({ body: preview.textContent, url: `/read/${verse[1]}/${verse[2]}#v${verse[3]}`, song: songIn.value.trim() ? songSearch(songIn.value.trim()) : null }) });
  if (!s) return;
  // The message box is filled from the verse, so it's hidden here.
  const msgBox = s.body.querySelector("textarea"); if (msgBox) msgBox.closest("label").hidden = true;
  const reps = [...s.body.querySelectorAll(".al-reps .al-chip")]; if (reps[1]) reps[1].click();
}

// Where a worship alarm opens: the verse, and the song to play.
async function landing(view, id, alive) {
  const r = await api("/v1/alarms");
  if (!alive()) return {};
  const a = r.alarms.find((x) => x.id === id);
  if (!a) { clear(view, el("section.al-page", el("p.panel", "That reminder has been deleted. ", el("a", { href: "/reminders" }, "Your reminders")))); return { title: "Reminder" }; }
  clear(view, el("section.al-page.al-landing",
    el("p.al-kicker", icon(a.kind === "worship" ? "music" : "bell"), " ", whenText(a)),
    el("h1", a.title),
    a.body ? el("blockquote.al-verse", a.body) : null,
    a.song ? el("a.btn.primary.al-play", { href: a.song, target: "_blank", rel: "noopener" }, icon("play"), " Play the song") : null,
    a.url && a.url !== "/" ? el("a.btn", { href: a.url }, icon("read"), " Open") : null,
    el("p", el("a.hint", { href: "/reminders" }, "All your reminders"))));
  return { title: a.title };
}

export { ensurePush, DAY_NAMES, timeLabel };
