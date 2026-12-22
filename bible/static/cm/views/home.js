// Home: what a signed-in reader sees at "/". Welcome back, your next Lamp step, where you left
// off reading, the verse of the day, what's new from your church and friends, and your own notes.
import { el, clear, prefs, icon } from "../util.js";
import * as data from "../data.js";
import * as store from "../store.js";
import { api, state } from "../account.js";
import { votdCard, streakBox } from "../common.js";
import { describe, hrefFor } from "../notify.js";
import * as lamp from "../path.js";
import * as mini from "../miniplayer.js";

function hello() {
  const h = new Date().getHours();
  const part = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  const st = state();
  const name = (st.name || "").trim().split(/\s+/)[0];
  return name ? `${part}, ${name}.` : `${part}.`;
}

// The picture at the top follows the time of day.
function photoFor() {
  const h = new Date().getHours();
  return h < 5 ? "night" : h < 11 ? "morning" : h < 17 ? "afternoon" : h < 21 ? "evening" : "night";
}

export async function render(view) {
  if (!data.meta()) await data.loadMeta();
  const votdBox = el("div.home-votd");
  const newsBox = el("section.panel.home-news");
  const feedBox = el("section.home-feed");
  // Square tiles, two across on phones and four on computers, each with its own icon.
  const tile = (key, ic, kicker, title, sub, href, extra) => el(`a.home-tile.tile-${key}`, { href },
    el("span.tile-ic", icon(ic)), el("span.tile-kicker", kicker), el("strong.tile-title", title), sub ? el("span.tile-sub", sub) : null, extra || null);
  const tiles = el("section.home-tiles", { "aria-label": "Your day" });
  clear(view, el("div.home",
    el("header.home-hero.photo-hero.is-short", { "data-photo": photoFor() },
      el("div.photo-hero-text", el("h1", hello()), el("p", "Welcome back. Here’s your day in Gather Bible."))),
    feedBox, tiles, votdBox, newsBox, el("div.home-streak", streakBox()),
    el("section.home-why", el("p.lamp-kicker", "Why we gather"),
      el("p", "The first believers didn’t scroll. They gathered: around the Word, around the table, in prayer, growing wise together."),
      el("a", { href: "/about" }, "Our mission ›"))));

  // Where you left off
  const [b, c] = (prefs.get("last", "") || "43/1").split("/").map(Number);
  const okB = b >= 1 && b <= 66 ? b : 43, okC = c >= 1 && c <= data.chapterCount(okB) ? c : 1;
  const readTile = tile("read", "read", "Keep reading", `${data.bookName(okB)} ${okC}`, prefs.get("last", "") ? "Pick up where you left off" : "Start with John", `/read/${okB}/${okC}`);

  // Lamp
  const prof = lamp.profile();
  let M = {};
  try { M = ((await data.json("devotionals/index.json")) || {}).meta || {}; } catch (e) { /* offline */ }
  let lampTile;
  if (!prof) lampTile = tile("lamp", "lamp", "Lamp", "Find your path", "Five quick questions", "/lamp/start");
  else {
    const n = lamp.nextStep(prof, M);
    lampTile = n && n.id ? tile("lamp", "lamp", "Lamp · next step", M[n.id].title, n.done ? `Day ${n.day} of ${n.days}` : `${n.days} days`, `/devotionals/${n.id}/day/${n.day}`)
      : tile("lamp", "lamp", "Lamp", "Path complete", "Choose a new one", "/lamp/start");
  }
  const moodsNow = lamp.todaysMoods().map(lamp.moodById).filter(Boolean);
  if (moodsNow.length) {
    const m = moodsNow[0];
    lampTile = tile("lamp", "lamp", "For today", `Feeling ${moodsNow.map((x) => x.label.toLowerCase()).join(" & ")}`, m.ref, "/lamp");
  }
  const talkTile = tile("talks", "talks", "Listen", "Talks", "Short conversations", "/talks");
  clear(tiles, talkTile, lampTile, readTile, devoTile(tile, M),
    tile("prayer", "heart", "Pray", "Prayer list", "Who you’re praying for", "/prayer"),
    tile("notes", "note", "Yours", "My notes", "Notes and highlights", "/study"),
    tile("plans", "plans", "Read through", "Plans", "Reading plans", "/plans"),
    tile("cm", "people", "Gather", "Community", "Friends and church", "/community"));
  talksTile(talkTile);
  import("../checkin.js").then((c) => c.maybeAsk()).catch(() => {});

  votdCard(false).then((card) => card && votdBox.appendChild(card));

  // Community, right here: post something, and the latest from your friends.
  homeFeed(feedBox);


  // What's new: church events, what friends are doing, and what's new in Gather Bible, as one list.
  clear(newsBox, el("div.home-feed-head", el("h2", "What’s new")), el("p.hint", "Loading…"));
  let items = [];
  try { items = ((await api("/v1/notifications")) || {}).items || []; } catch (e) { /* not in Community yet */ }
  let events = [];
  try {
    const ch = ((await api("/v1/churches")) || {}).churches || [];
    const mine = ch.find((x) => x.status === "active");
    if (mine) { const h = await api(`/v1/churches/${mine.id}/home`); events = ((h && h.events) || []).slice(0, 3).map((e) => ({ ...e, church: mine })); }
  } catch (e) { /* no church */ }
  const ago = (iso) => { const m = (Date.now() - Date.parse(iso)) / 60000; return m < 1 ? "just now" : m < 60 ? `${Math.round(m)}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`; };
  const ICON = { message: "mail", friend_post: "sparkle", comment: "mail", mention: "people", reaction: "heart", friend_request: "plus", friend_accepted: "people", prayed: "pray",
    prayer_answered: "check", prayer_update: "pray", church_event: "calendar", event_soon: "calendar", church_request: "church", circle_ask: "lamp", circle_reply: "lamp", circle_closed: "lamp" };
  const day = (iso) => { const d = new Date(iso); return [d.toLocaleDateString(undefined, { month: "short" }), d.getDate()]; };
  const rows = [
    ...events.map((e) => { const [mo, dd] = day(e.starts_at); return el("li.wn-row", el("a", { href: `/community?tab=church&church=${e.church.id}&view=events` },
      el("span.wn-date", el("small", mo), el("b", dd)),
      el("span.wn-main", el("strong", e.title), el("span.hint", [new Date(e.starts_at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }), e.place, e.church.name].filter(Boolean).join(" · "))))); }),
    ...items.filter((n) => !(events.length && (n.type === "church_event" || n.type === "event_soon"))).slice(0, 6 - events.length).map((n) => el(n.unread ? "li.wn-row.unread" : "li.wn-row", el("a", { href: hrefFor(n) },
      el("span.wn-ic", icon(ICON[n.type] || "bell")),
      el("span.wn-main", el("span", describe(n)), el("span.hint", n.at ? ago(n.at) : ""))))),
  ];
  const unread = items.filter((n) => n.unread).length;
  clear(newsBox, el("div.home-feed-head", el("h2", "What’s new", unread ? el("span.wn-count", String(unread)) : null), el("a", { href: "/community" }, "Community ›")),
    rows.length ? el("ul.wn-list", rows) : el("p.hint", "Nothing new yet. Posts, prayers and replies from your friends and church will show up here."),
    !items.length && !events.length ? el("p.hint", "Add friends or join your church in Community to see what they’re sharing.") : null);
  return { title: "Home" };
}

// The Devotionals tile: the journey you're partway through (the one you touched last), else the library.
function devoTile(tile, M) {
  const by = new Map();
  for (const r of store.list("devotionals")) {
    const g = by.get(r.devotional) || { done: new Set(), at: "" };
    if (r.done) g.done.add(r.day);
    if ((r.updated_at || "") > g.at) g.at = r.updated_at || "";
    by.set(r.devotional, g);
  }
  const going = [...by.entries()].map(([id, g]) => ({ id, ...g, total: +(M[id] && M[id].days) || 0 }))
    .filter((x) => M[x.id] && x.total && x.done.size > 0 && x.done.size < x.total)
    .sort((a, b) => (a.at < b.at ? 1 : -1));
  if (!going.length) return tile("devo", "devo", "Daily", "Devotionals", "Guided days", "/devotionals");
  const x = going[0];
  let next = 1; while (x.done.has(next) && next <= x.total) next++;
  const fill = el("span"); fill.style.width = `${Math.round((x.done.size / x.total) * 100)}%`;
  return tile("devo", "devo", going.length > 1 ? `Continue · ${going.length} in progress` : "Continue", M[x.id].title,
    `Day ${next} of ${x.total}`, `/devotionals/${x.id}/day/${next}`, el("span.tile-bar", fill));
}

// One slim "Share something encouraging" bar that opens the Community composer, with a quiet
// count of what friends have shared lately. Not in Community yet: a Join bar instead.
async function homeFeed(box) {
  let me = null;
  try { me = await api("/v1/profile"); } catch (e) { box.remove(); return; }
  if (!me || !me.profile) {
    clear(box, el("a.home-share", { href: "/community" }, el("span.acct-badge", icon("people")),
      el("span.home-share-text", "Join the Community to share with friends and your church"), el("span.home-share-go", "Join ›")));
    return;
  }
  const note = el("span.home-share-note");
  const { avatar } = await import("../avatar.js");
  clear(box, el("a.home-share", { href: "/community?tab=friends&compose=1" }, avatar(me.profile),
    el("span.home-share-text", "Share something encouraging…"), note));
  try {
    const d = await api("/v1/feed?scope=friends");
    const day = Date.now() - 86400000;
    const n = (d.posts || []).filter((p) => Date.parse(p.created_at) > day && p.author && p.author.handle !== me.profile.handle).length;
    if (n) note.textContent = `${n} new`;
  } catch (e) { /* fine */ }
}

// The Listen tile shows today's talk with a play button that plays it right here.
async function talksTile(tileEl) {
  let t;
  try { t = await data.json("talks.json"); } catch (e) { return; }
  const eps = t.episodes;
  if (!eps.length) return;
  const ep = eps[Math.floor(Date.now() / 86400000) % Math.min(eps.length, 20)];
  const b = el("button.talk-play.tile-play", { type: "button", "aria-label": `Play ${ep.title}`, onclick: (e) => {
    e.preventDefault(); e.stopPropagation(); mini.play({ src: ep.audio, title: `${t.shows[ep.show].title}: ${ep.title}`, href: "/talks" }); } }, "▶");
  mini.watch((st) => { const on = st.src && st.src.endsWith(ep.audio) && st.playing; b.textContent = on ? "❚❚" : "▶"; b.classList.toggle("is-on", !!on); });
  tileEl.querySelector(".tile-title").textContent = ep.title;
  tileEl.querySelector(".tile-sub").textContent = t.shows[ep.show].title;
  tileEl.appendChild(b);
}
