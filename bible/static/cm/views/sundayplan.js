// Plan your Sunday: which church, which service, how long you need to get ready and how far away it is.
// From that, when to get up and when to leave, with a reminder for each, the morning's songs to listen
// to, and a word to help you come ready to worship.
import { el, clear, toast, icon } from "../util.js";
import { api } from "../account.js";
import { go } from "../main.js";
import * as data from "../data.js";
import { localDay, timeLabel, ensurePush } from "../alarms.js";

// Short words for a Sunday morning, to come ready to worship. One a week, in turn: [ref, book, chapter, verse, last verse, words].
export const PREP = [
  ["Psalm 118:24", 19, 118, 24, null, "Before the rush starts, give the day to God. Put on a song you love while you get ready."],
  ["Psalm 122:1", 19, 122, 1, null, "Sunday mornings get hectic. Go gently with the people getting ready beside you. Worship starts before you reach the door."],
  ["Ephesians 4:32", 49, 4, 32, null, "If someone’s running late or a word comes out sharp, be quick to forgive. Arrive with nothing between you."],
  ["Psalm 100:4", 19, 100, 4, null, "On the way, name three things you’re thankful for. Come in with thanks already in your mouth."],
  ["Colossians 3:16", 51, 3, 16, null, "Pray for your pastor as they get ready to preach, and for one person you’ll see this morning."],
  ["Hebrews 10:24–25", 58, 10, 24, 25, "Look for someone to encourage today. You’re not only going to receive; you’re going to give."],
  ["Psalm 46:10", 19, 46, 10, null, "Running late? Breathe. God isn’t hurried, and he’s glad you’re coming."]];
export function prepFor(day) {
  const n = Math.floor(Date.parse(day + "T12:00:00Z") / (7 * 864e5));
  return PREP[((n % PREP.length) + PREP.length) % PREP.length];
}
export async function prepVerse(p) {
  const code = data.meta() && (data.meta().translations || {}).web ? "web" : "kjv";
  const vs = await data.chapter(code, p[1], p[2]).catch(() => []);
  return vs.filter(([n]) => n >= p[3] && n <= (p[4] || p[3])).map(([, t]) => t).join(" ");
}
export const songLink = (title) => `https://www.youtube.com/results?search_query=${encodeURIComponent(`${title} worship`)}`;

// "Sundays 9:00 and 10:30 AM" -> ["09:00", "10:30"]
export function serviceTimes(text) {
  const out = [];
  for (const m of String(text || "").matchAll(/\b(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?/gi)) {
    let h = +m[1]; const mm = m[2] ? +m[2] : 0, ap = (m[3] || "").toLowerCase();
    if (!m[2] && !ap) continue;                       // a bare number isn't a time
    if (h > 23 || mm > 59) continue;
    if (ap.startsWith("p") && h < 12) h += 12;
    if (ap.startsWith("a") && h === 12) h = 0;
    if (!ap && h < 7) h += 12;                         // "6:00" on a church sign is evening
    out.push(`${String(h).padStart(2, "0")}:${String(mm).padStart(2, "0")}`);
  }
  return [...new Set(out)].sort();
}

// Straight-line distance, turned into a rough drive time (roads wind; towns are slower than highways).
export function driveMinutes(a, b) {
  const R = 6371, rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const km = 2 * R * Math.asin(Math.sqrt(Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2)) * 1.3;
  const kmh = km < 5 ? 30 : km < 25 ? 45 : 65;
  return Math.max(3, Math.round((km / kmh) * 60) + 3);
}
const minus = (hhmm, m) => { const [h, mm] = hhmm.split(":").map(Number); let t = h * 60 + mm - m; t = ((t % 1440) + 1440) % 1440; return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`; };
const mapsLink = (c) => /iPhone|iPad|Mac/.test(navigator.userAgent)
  ? `https://maps.apple.com/?daddr=${c.lat},${c.lng}` : `https://www.google.com/maps/dir/?api=1&destination=${c.lat},${c.lng}`;
export const EARLY = 10;     // minutes to find a seat and settle

export function nextSunday(d = new Date()) {
  const x = new Date(d); x.setDate(x.getDate() + ((7 - x.getDay()) % 7)); return localDay(x);
}

export async function render(view, { q }, _id, alive) {
  if (!data.meta()) await data.loadMeta();
  let day = q.get("day") || "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < localDay()) day = nextSunday();
  const dayLabel = day === localDay() ? "this morning" : day === localDay(new Date(Date.now() + 864e5)) ? "tomorrow" : new Date(day + "T12:00:00").toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
  const [mine, saved] = await Promise.all([api("/v1/churches").catch(() => ({ churches: [] })), api(`/v1/sunday/plan?day=${day}`).catch(() => ({}))]);
  if (!alive()) return {};
  const churches = (mine.churches || []).filter((c) => c.status === "active" || !c.status);
  if (!churches.length) {
    clear(view, el("section.sp", el("h1", "Plan your Sunday"), el("div.panel", el("p", "Join your church in Gather Bible and we’ll help you plan Sunday mornings."), el("a.btn.primary", { href: "/churches" }, icon("church"), " Find your church"))));
    return { title: "Plan your Sunday" };
  }
  const p = Object.assign({ church: null, going: true, service_at: null, ready_min: 60, travel_min: null }, saved.plan || {});
  if (!churches.some((c) => +c.id === +p.church)) p.church = churches.length === 1 ? churches[0].id : null;
  if (q.get("church") && churches.some((c) => +c.id === +q.get("church"))) p.church = +q.get("church");

  const box = el("div.sp-body");
  let info = null, timer = null;
  const save = () => { if (p.going && !p.church) return; clearTimeout(timer); timer = setTimeout(() => api("/v1/sunday/plan", { method: "POST", body: { day, ...p } }).catch((e) => toast(e.message)), 400); };

  const paint = async (loadChurch) => {
    if (loadChurch && p.church) {
      info = await api(`/v1/churches/${p.church}/sunday?date=${day}`).catch(() => null);
      if (!info) info = { church: null, service: null };
      const times = info.church ? serviceTimes(info.church.service_times) : [];
      if (info && info.service && info.service.starts_at) {
        const d = new Date(info.service.starts_at);
        times.unshift(`${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`);
      }
      info.times = [...new Set(times)].sort();
      if (!p.service_at && info.times.length) p.service_at = info.times[0];
    }
    clear(box);
    if (!p.going) {
      box.append(el("div.panel.sp-off", el("p", "Okay, not this week. Rest well."), el("button", { type: "button", onclick: () => { p.going = true; save(); paint(true); } }, "Actually, I’m going")));
      return;
    }
    if (!p.church) return box.append(el("p.hint", "Pick your church above."));
    const c = info && info.church;
    // Service time
    const custom = el("input", { type: "time", step: 300, value: p.service_at || "10:00", "aria-label": "Service time", onchange: () => { p.service_at = custom.value; save(); paint(); } });
    box.append(el("section.panel.sp-step", el("h2", icon("clock"), " Which service?"),
      el("div.sp-chips", (info && info.times || []).map((t) => el("button.al-chip", { type: "button", "aria-pressed": String(p.service_at === t), onclick: () => { p.service_at = t; save(); paint(); } }, timeLabel(t))),
        el("label.sp-custom", el("span.hint", (info && info.times.length) ? "or" : "Service starts at"), custom))));
    // How far
    const far = el("div.sp-far");
    const setTravel = (m) => { p.travel_min = m; save(); paint(); };
    const locate = () => {
      if (!c || c.lat == null || !navigator.geolocation) return;
      far.textContent = "Finding where you are…";
      navigator.geolocation.getCurrentPosition((pos) => setTravel(driveMinutes({ lat: pos.coords.latitude, lng: pos.coords.longitude }, c)),
        () => { toast("We couldn’t get your location. Set the drive time yourself."); paint(); }, { maximumAge: 10 * 60e3, timeout: 12000 });
    };
    const step = (d) => () => setTravel(Math.max(0, Math.min(300, (p.travel_min || 15) + d)));
    far.append(
      el("div.sp-travel", el("button", { type: "button", "aria-label": "Five minutes less", onclick: step(-5) }, "−"),
        el("strong", p.travel_min != null ? `${p.travel_min} min` : "—"), el("button", { type: "button", "aria-label": "Five minutes more", onclick: step(5) }, "+")),
      c && c.lat != null ? el("button.linkbtn", { type: "button", onclick: locate }, icon("pin"), p.travel_min != null ? " Work it out again from here" : " Work it out from where I am") : null,
      c && c.lat != null ? el("a.linkbtn", { href: mapsLink(c), target: "_blank", rel: "noopener" }, icon("link"), " Directions with live traffic") : null);
    box.append(el("section.panel.sp-step", el("h2", icon("pin"), " How far is it?"), c && c.address ? el("p.hint", c.address) : null, far,
      el("p.hint", "A rough estimate from the distance. Check traffic before you leave.")));
    // How long to get ready
    box.append(el("section.panel.sp-step", el("h2", icon("people"), " Time to get ready"),
      el("div.sp-chips", [30, 45, 60, 75, 90, 120].map((m) => el("button.al-chip", { type: "button", "aria-pressed": String(p.ready_min === m), onclick: () => { p.ready_min = m; save(); paint(); } }, m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60}` : `${m / 60} hour${m > 60 ? "s" : ""}`))),
      el("p.hint", "Kids to dress, breakfast, finding shoes: be generous.")));
    // The plan
    if (p.service_at) {
      const arrive = minus(p.service_at, EARLY), leave = minus(arrive, p.travel_min || 0), wake = minus(leave, p.ready_min || 60);
      const setAlarm = async (kind, at, title, body, btn) => {
        btn.disabled = true;
        try {
          await ensurePush();
          await api("/v1/alarms", { method: "POST", body: { kind, title, body, url: "/sunday", time: at, days: 0, date: day, tz: Intl.DateTimeFormat().resolvedOptions().timeZone } });
          btn.textContent = "✓ Set"; toast(`Reminder set for ${timeLabel(at)}`);
        } catch (e) { toast(e.message); btn.disabled = false; }
      };
      const prep = prepFor(day);
      const wakeBtn = el("button.primary", { type: "button", onclick: () => setAlarm("sunday_wake", wake, `Good morning. Church at ${timeLabel(p.service_at)}`, prep[5], wakeBtn) }, icon("bell"), ` Wake me at ${timeLabel(wake)}`);
      const leaveBtn = el("button", { type: "button", onclick: () => setAlarm("sunday_leave", leave, "Time to head to church", `${p.travel_min || "A few"} minutes to ${c ? c.name : "church"}. Service at ${timeLabel(p.service_at)}.`, leaveBtn) }, icon("bell"), ` Remind me to leave at ${timeLabel(leave)}`);
      box.append(el("section.panel.sp-plan",
        el("h2", "Your morning"),
        el("ol.sp-times",
          el("li", el("strong", timeLabel(wake)), el("span", "Get up")),
          el("li", el("strong", timeLabel(leave)), el("span", p.travel_min ? `Leave (${p.travel_min} min away)` : "Leave")),
          el("li", el("strong", timeLabel(arrive)), el("span", "Arrive, find a seat, settle in")),
          el("li", el("strong", timeLabel(p.service_at)), el("span", "Service starts"))),
        el("div.sp-alarms", wakeBtn, leaveBtn)));
    }
    // Come ready to worship
    const prep = prepFor(day);
    const vText = el("span", "…");
    prepVerse(prep).then((t) => { vText.textContent = t ? `“${t}”` : ""; });
    box.append(el("section.panel.sp-prep", el("h2", icon("lamp"), " Come ready to worship"), el("p", prep[5]),
      el("blockquote.sp-verse", vText, " ", el("cite", prep[0]))));
    // The morning's songs
    const songs = info && info.service && info.service.songs || [];
    if (songs.length) box.append(el("section.panel.sp-songs", el("h2", icon("music"), " This morning’s songs"),
      el("p.hint", "Listen while you get ready or on the way."),
      el("ol", songs.map((s) => el("li", el("a", { href: songLink(s.title), target: "_blank", rel: "noopener" }, icon("play"), " ", s.title))))));
    box.append(el("p.sp-go", el("a.btn", { href: `/sunday?church=${p.church}` }, icon("church"), " Open Sunday mode")));
  };

  const pick = el("div.sp-chips.sp-churches", churches.map((c) => el("button.al-chip", { type: "button", "aria-pressed": String(p.going && +p.church === +c.id),
    onclick: () => { p.church = c.id; p.going = true; p.service_at = null; p.travel_min = null; save(); repick(); paint(true); } }, c.name)),
    el("button.al-chip", { type: "button", "aria-pressed": String(!p.going), onclick: () => { p.going = false; save(); repick(); paint(); } }, "Not this week"));
  const repick = () => [...pick.children].forEach((b, i) => b.setAttribute("aria-pressed", String(i < churches.length ? p.going && +p.church === +churches[i].id : !p.going)));

  clear(view, el("section.sp",
    el("header.sp-head", el("p.sun-kicker", icon("church"), " Sunday"), el("h1", `Going to church ${dayLabel}?`)),
    el("section.panel.sp-step", el("h2", churches.length > 1 ? "Which church?" : "Your church"), pick),
    box));
  if (p.church && p.going && !saved.plan) save();
  await paint(true);
  return { title: "Plan your Sunday" };
}
