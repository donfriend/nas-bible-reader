// Sunday mode: one calm screen for the service you're sitting in. Today's sermon from your church,
// its passages already open (tap a verse as it's read and it drops into your notes), the outline
// (tap a point to start a new section of notes), the songs on today's run sheet, and your notes,
// saved as you type to the sermon's page. The screen stays on while it's open.
import { el, clear, icon, toast, prefs } from "../util.js";
import * as data from "../data.js";
import { api } from "../account.js";
import { go } from "../main.js";
import { staying, stay, leave } from "../sundaymode.js";
import { songLink, prepFor, prepVerse } from "./sundayplan.js";

const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const churchHref = (cid, view) => `/community?tab=church&church=${cid}${view ? `&view=${view}` : ""}`;

// The screen stays awake while Sunday mode is open (where the browser allows it).
let lock = null;
async function keepAwake(on) {
  try {
    if (on && "wakeLock" in navigator && !lock) { lock = await navigator.wakeLock.request("screen"); lock.addEventListener("release", () => { lock = null; }); }
    if (!on && lock) { await lock.release(); lock = null; }
  } catch (e) { lock = null; }
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && location.pathname === "/sunday") keepAwake(true); });

function whenLabel(s, today) {
  if (s.preached_on === today) return "Today";
  const d = new Date(s.preached_on + "T12:00:00");
  const label = d.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
  return s.preached_on > today ? `Coming up · ${label}` : label;
}

export async function render(view, { q }, id, alive) {
  if (!data.meta()) await data.loadMeta();
  const today = localDay();
  const mine = await api("/v1/churches").catch(() => ({ churches: [] }));
  if (!alive()) return {};
  const list = (mine.churches || []).filter((c) => c.status === "active" || !c.status);
  if (!list.length) {
    clear(view, el("section.sun", el("header.sun-head", el("h1", icon("church"), " Sunday")),
      el("div.panel.sun-empty", el("p", "Sunday mode opens your church’s sermon, with the passages ready to read and a place for your notes."),
        el("p", el("a.btn.primary", { href: "/churches" }, icon("church"), " Find your church")))));
    return { title: "Sunday" };
  }
  const cid = +(q.get("church") || prefs.get("sundayChurch", "") || list[0].id);
  const church = list.find((c) => +c.id === cid) || list[0];
  prefs.set("sundayChurch", String(church.id));
  if (staying() && staying() !== String(church.id)) stay(church.id);
  const d = await api(`/v1/churches/${church.id}/sunday?date=${today}`);
  if (!alive()) return {};
  keepAwake(true);

  const switcher = list.length > 1
    ? el("select.pill-select.sun-church", { "aria-label": "Church", onchange: (e) => go(`/sunday?church=${e.target.value}`, { replace: true }) },
      list.map((c) => el("option", { value: c.id, selected: +c.id === +church.id || null }, c.name)))
    : el("span.sun-church-name", church.name);
  const head = el("header.sun-head",
    el("p.sun-kicker", icon("church"), " Sunday mode"),
    switcher,
    staying() ? el("button.linkbtn.sun-leave", { type: "button", onclick: () => { leave(); go("/"); } }, "Leave Sunday mode") : null);
  // Before the service: your plan for the morning, and a word to come ready to worship.
  const before = new Date().getDay() === 0 && new Date().getHours() < 12 ? morning(church.id, today) : null;

  const s = d.sermon;
  if (!s) {
    const w = setInterval(() => { if (!alive()) { clearInterval(w); keepAwake(false); } }, 1500);
    clear(view, el("section.sun", head,
      el("div.panel.sun-empty",
        el("h2", "This week’s sermon isn’t posted yet"),
        el("p.hint", d.staff ? "Add it now and everyone at church can follow along: the passages open for them and their notes save to it."
          : "When your church adds it, it shows here with the passages ready. You can still pray, give or ask for prayer below."),
        d.staff ? quickAdd(church.id, today) : null),
      before, songsBlock(d.service), actions(church.id, d)));
    return { title: "Sunday" };
  }

  // ---- notes (saved to the sermon as you type)
  const notes = el("textarea.sun-notes", { rows: 10, maxlength: 20000, placeholder: "Your notes. Only you can see them, and they’re kept on the sermon’s page.", "aria-label": "Your sermon notes" });
  notes.value = s.notes || "";
  const state = el("span.hint.sun-saved", { "aria-live": "polite" }, s.notes_at ? "Saved" : "");
  let timer = null, saving = Promise.resolve();
  const save = () => {
    clearTimeout(timer);
    saving = saving.then(async () => {
      try { await api(`/v1/churches/${church.id}/sermons/${s.id}/notes`, { method: "POST", body: { body: notes.value } }); state.textContent = "Saved"; }
      catch (e) { state.textContent = "Not saved yet"; toast(e.message); }
    });
  };
  notes.addEventListener("input", () => { state.textContent = "…"; clearTimeout(timer); timer = setTimeout(save, 900); });
  window.addEventListener("pagehide", () => { if (timer) save(); }, { once: true });
  const addToNotes = (line) => {
    const v = notes.value.replace(/\s+$/, "");
    notes.value = (v ? v + "\n\n" : "") + line + "\n";
    notes.dispatchEvent(new Event("input"));
    notes.scrollTop = notes.scrollHeight;
  };

  // ---- passages, with each verse a tap target
  const code = (data.meta().translations || {})[prefs.get("translation", "kjv")] ? prefs.get("translation", "kjv") : "kjv";
  const passages = el("div.sun-passages");
  const refs = String(s.passages || "").split(/[;\n]+/).map((x) => x.trim()).filter(Boolean);
  (async () => {
    for (const text of refs) {
      const r = data.parseReference(text);
      if (!r) { passages.append(el("p.hint", text)); continue; }
      let vs = await data.chapter(code, r.book, r.chapter).catch(() => []);
      const end = r.verseEnd || r.verse2 || r.verse;
      if (r.verse) vs = vs.filter(([n]) => n >= r.verse && n <= end);
      const label = data.formatRef(r.book, r.chapter, r.verse, end);
      passages.append(el("section.sun-passage",
        el("h3", label, " ", el("a.hint.sun-open", { href: `/read/${r.book}/${r.chapter}${r.verse ? `#v${r.verse}` : ""}` }, "Open in Bible")),
        el("p.sun-text", vs.map(([n, t]) => {
          // A span, not a button: buttons can't wrap inline like the words of a paragraph.
          const add = () => {
            if (b.getAttribute("aria-pressed") === "true") return;
            b.setAttribute("aria-pressed", "true");
            addToNotes(`${data.formatRef(r.book, r.chapter, n)}: “${t}”`);
            toast("Added to your notes");
          };
          const b = el("span.sun-verse", { role: "button", tabindex: "0", "aria-pressed": "false", title: "Add to my notes", onclick: add,
            onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); add(); } } }, el("sup", String(n)), " ", t, " ");
          return b;
        }))));
    }
    if (data.isLicensed && data.isLicensed(code) && data.notice(code)) passages.append(el("p.hint", data.notice(code)));
  })();

  // Outline points, without any numbers already typed in front of them (the list numbers them).
  const outline = String(s.outline || "").split("\n").map((x) => x.trim().replace(/^(\d{1,2}|[ivx]{1,4})[.)]\s+/i, "")).filter(Boolean);
  clear(view, el("section.sun", head, before,
    el("article.panel.sun-sermon",
      el("p.sun-when", whenLabel(s, today)),
      el("h1.sun-title", s.title),
      s.speaker ? el("p.sun-speaker", s.speaker) : null,
      refs.length ? el("p.sun-refs", refs.join(" · ")) : null,
      s.summary ? el("p.sun-summary", s.summary) : null),
    refs.length ? el("div.panel.sun-read", el("h2", icon("read"), " The passages"), el("p.hint", "Tap a verse as it’s read to add it to your notes."), passages) : null,
    outline.length ? el("div.panel.sun-outline", el("h2", icon("note"), " Outline"),
      el("ol", outline.map((pt) => el("li", el("button.sun-point", { type: "button", title: "Start a new section of notes", onclick: () => addToNotes(pt.toUpperCase()) }, pt))))) : null,
    el("div.panel.sun-notes-box", el("h2", icon("note"), " My notes ", state), notes,
      el("p.hint", "Kept with this sermon. ", el("a", { href: `${churchHref(church.id, "sermons")}&item=${s.id}` }, "See it on the sermon page"), ".")),
    songsBlock(d.service), actions(church.id, d)));
  // When you leave Sunday mode: let the screen sleep again, and save notes still waiting.
  const watch = setInterval(() => { if (!alive()) { clearInterval(watch); keepAwake(false); if (timer) save(); } }, 1500);
  return { title: "Sunday" };
}

function songsBlock(svc) {
  if (!svc || !svc.songs.length) return null;
  return el("div.panel.sun-songs", el("h2", icon("music"), " Today’s songs"),
    el("ol", svc.songs.map((x) => el("li", el("a", { href: songLink(x.title), target: "_blank", rel: "noopener", title: `Listen to ${x.title}` }, icon("play"), " ", x.title)))));
}

// The morning plan (if you made one) and a word to get into a spirit of worship.
function morning(cid, today) {
  const box = el("div.panel.sun-morning");
  const prep = prepFor(today);
  const v = el("span", "…");
  prepVerse(prep).then((t) => { v.textContent = t ? `“${t}”` : ""; });
  const planLine = el("p.sun-plan-line");
  api(`/v1/sunday/plan?day=${today}`).then((r) => {
    const p = r.plan;
    if (p && p.going && p.service_at) {
      const [h, m] = p.service_at.split(":").map(Number);
      const svc = new Date(); svc.setHours(h, m, 0, 0);
      const leaveAt = new Date(svc.getTime() - (10 + (p.travel_min || 0)) * 60e3);
      const fmt = (d) => d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
      clear(planLine, icon("clock"), ` Leave at ${fmt(leaveAt)} · service at ${fmt(svc)} `, el("a", { href: `/sunday/plan?day=${today}&church=${cid}` }, "Your plan"));
    } else clear(planLine, icon("clock"), " ", el("a", { href: `/sunday/plan?day=${today}&church=${cid}` }, "Plan your morning: when to leave and the drive time"));
  }).catch(() => {});
  box.append(planLine, el("p.sun-prep", prep[5]), el("blockquote.sp-verse", v, " ", el("cite", prep[0])));
  return box;
}

function actions(cid, d) {
  return el("nav.sun-actions", { "aria-label": "More for Sunday" },
    el("a.btn", { href: churchHref(cid, "prayer") }, icon("pray"), " Ask for prayer"),
    d.giving ? el("a.btn", { href: churchHref(cid, "give") }, icon("gift"), " Give") : null,
    el("a.btn", { href: churchHref(cid) }, icon("church"), " Church page"));
}

// Staff can put today's sermon up in seconds, right from Sunday mode.
function quickAdd(cid, today) {
  const title = el("input", { type: "text", maxlength: 160, required: true, placeholder: "Sermon title" });
  const passages = el("input", { type: "text", maxlength: 300, placeholder: "Passages, like John 3:1-21; Romans 5:1-11" });
  const speaker = el("input", { type: "text", maxlength: 120, placeholder: "Speaker (optional)" });
  const msg = el("p.auth-msg", { role: "status" });
  return el("form.auth-form.sun-add", { onsubmit: async (e) => {
    e.preventDefault(); msg.textContent = "";
    try {
      await api(`/v1/churches/${cid}/sermons`, { method: "POST", body: { title: title.value, passages: passages.value, speaker: speaker.value, preached_on: today } });
      go(`/sunday?church=${cid}`, { replace: true });
    } catch (err) { msg.className = "auth-msg error"; msg.textContent = err.message; }
  } }, title, passages, speaker, el("button.primary", { type: "submit" }, "Add today’s sermon"), msg);
}
