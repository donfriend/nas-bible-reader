// Home: what a signed-in reader sees at "/". Welcome back, your next Lamp step, where you left
// off reading, the verse of the day, what's new from your church and friends, and your own notes.
import { el, clear, prefs, icon } from "../util.js";
import * as data from "../data.js";
import * as store from "../store.js";
import { api, state } from "../account.js";
import { votdCard } from "../common.js";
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
  const popBox = el("section.home-pop", { hidden: true });
  const remBox = el("div.home-remind");
  // Square tiles, two across on phones and four on computers, each with its own icon.
  const tile = (key, ic, kicker, title, sub, href, extra) => el(`a.home-tile.tile-${key}`, { href },
    el("span.tile-ic", icon(ic)), el("span.tile-kicker", kicker), el("strong.tile-title", title), sub ? el("span.tile-sub", sub) : null, extra || null);
  const tiles = el("section.home-tiles", { "aria-label": "Your day" });
  const hero = el("header.home-hero.home-lead.photo-hero", { "data-photo": photoFor() },
    el("div.photo-hero-text", el("p.home-hello", hello())));
  clear(view, el("div.home",
    hero,
    feedBox, tiles, remBox, popBox, votdBox, newsBox,
    el("section.home-why", el("p.lamp-kicker", "Why we gather"),
      el("p", "The first believers didn’t scroll. They gathered: around the Word, around the table, in prayer, growing wise together."),
      el("a", { href: "/about" }, "Our mission ›"))));

  // Where you left off
  const [b, c] = (prefs.get("last", "") || "43/1").split("/").map(Number);
  const okB = b >= 1 && b <= 66 ? b : 43, okC = c >= 1 && c <= data.chapterCount(okB) ? c : 1;
  const readTile = tile("read", "read", "Keep reading", `Keep reading ${data.bookName(okB)} ${okC}`, prefs.get("last", "") ? "Pick up where you left off" : "Start with John", `/read/${okB}/${okC}`);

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
  // One thing leads: the devotional you're partway through, else your next Lamp step, else your reading.
  const going = devoGoing(M);
  const nx = prof ? lamp.nextStep(prof, M) : null;
  let lead, devo = going ? null : tile("devo", "devo", "Daily", "Devotionals", "Guided days", "/devotionals");
  if (going) lead = { kicker: going.count > 1 ? `Continue · ${going.count} devotionals in progress` : "Continue your devotional", title: M[going.id].title,
    sub: `Day ${going.next} of ${going.total}`, pct: going.pct, href: `/devotionals/${going.id}/day/${going.next}`, go: `Continue · Day ${going.next}`, photo: `/devotionals/${going.id}` };
  else if (nx && nx.id) {
    lead = { kicker: "Your next step with Lamp", title: M[nx.id].title, sub: nx.done ? `Day ${nx.day} of ${nx.days}` : `${nx.days} days`,
      pct: nx.done ? Math.round(100 * nx.done / nx.days) : 0, href: `/devotionals/${nx.id}/day/${nx.day}`, go: nx.done ? `Continue · Day ${nx.day}` : "Begin Day 1", photo: `/devotionals/${nx.id}` };
    if (!moodsNow.length) lampTile = tile("lamp", "lamp", "Lamp", "Lamp", "How are you today?", "/lamp");
  } else {
    lead = { kicker: prefs.get("last", "") ? "Keep reading" : "Start reading", title: `${data.bookName(okB)} ${okC}`, sub: prefs.get("last", "") ? "Pick up where you left off" : "The Gospel of John is a good place to begin",
      href: `/read/${okB}/${okC}`, go: prefs.get("last", "") ? "Keep reading" : "Start reading", photo: null };
  }
  const { photoFor: pic } = await import("../postlinks.js");
  hero.dataset.photo = lead.photo ? pic(lead.photo) : photoFor();
  const bar = el("span"); bar.style.width = `${lead.pct || 0}%`;
  clear(hero, el("div.photo-hero-text",
    el("p.home-hello", hello()),
    el("p.home-lead-kicker", lead.kicker),
    el("h1", lead.title),
    el("p", lead.sub),
    lead.pct ? el("span.home-lead-bar", bar) : null),
    el("a.btn.primary.home-lead-go", { href: lead.href }, lead.go, " ", icon("chev")));
  clear(tiles, ...[talkTile, lampTile, lead.href.startsWith("/read") ? null : readTile, devo,
    tile("prayer", "heart", "Pray", "Prayer list", "Who you’re praying for", "/prayer"),
    tile("notes", "note", "Yours", "My notes", "Notes and highlights", "/study"),
    tile("plans", "plans", "Read through", "Plans", "Reading plans", "/plans")].filter(Boolean));
  talksTile(talkTile);
  remindNudge(remBox);
  import("../checkin.js").then((c) => c.maybeAsk()).catch(() => {});

  votdCard(false).then((card) => card && votdBox.appendChild(card));

  // Community, right here: post something, and the latest from your friends.
  homeFeed(feedBox);
  popularBox(popBox, M);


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
  const ICON = { message: "mail", together_added: "people", together_comment: "people", friend_post: "sparkle", comment: "mail", mention: "people", reaction: "heart", friend_request: "plus", friend_accepted: "people", prayed: "pray",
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

// The devotional you're partway through (the one you touched last), if any.
function devoGoing(M) {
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
  if (!going.length) return null;
  const x = going[0];
  let next = 1; while (x.done.has(next) && next <= x.total) next++;
  return { id: x.id, next, total: x.total, pct: Math.round((x.done.size / x.total) * 100), count: going.length };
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
  // Your picture opens your profile; the rest of the bar opens the composer.
  clear(box, el("div.home-share", el("a.home-share-me", { href: "/me", "aria-label": "Your profile", title: "Your profile" }, avatar(me.profile)),
    el("a.home-share-go-link", { href: "/community?tab=friends&compose=1" }, el("span.home-share-text", "Share something encouraging…"), note)));
  try {
    const d = await api("/v1/feed?scope=friends");
    const day = Date.now() - 86400000;
    const recent = (d.posts || []).filter((p) => Date.parse(p.created_at) > day && p.author && p.author.handle !== me.profile.handle);
    if (recent.length) {
      // Who's been sharing: their faces, then how many posts are new.
      const seen = new Set(), who = recent.map((p) => p.author).filter((a) => !seen.has(a.handle) && seen.add(a.handle)).slice(0, 4);
      clear(note, el("span.home-share-faces", who.map((a) => avatar(a))), `${recent.length} new`);
      note.title = `New from ${who.map((a) => a.name).join(", ")}`;
    }
  } catch (e) { /* fine */ }
}

// Popular right now: the devotionals the most people have been reading these two weeks (totals only).
async function popularBox(box, M) {
  let r;
  try { r = await (await fetch(data.DEVOTIONALS_API + "popular")).json(); } catch (e) { return; }
  const list = (r.devotionals || []).filter((d) => M[d.id]).slice(0, 4);
  if (!list.length) return;
  const { photoFor: pic } = await import("../postlinks.js");
  clear(box, el("h2.home-sec-title", icon("sparkle"), "Popular right now"),
    el("div.home-pop-row", list.map((d) => el("a.home-pop-card", { href: `/devotionals/${d.id}`, "data-photo": pic(`/devotionals/${d.id}`) },
      el("span.home-pop-n", icon("people"), `${d.people} reading`), el("strong", M[d.id].title)))));
  box.hidden = false;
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

// A gentle nudge to turn on the daily reminder, until it's on or you close it.
async function remindNudge(box) {
  if (prefs.get("remindNudgeHidden", "")) return;
  const r = await import("../reminders.js");
  if (!r.supported()) return;
  const st = await r.state();
  if (st.on) return;
  const card = r.panel({ compact: true, onDone: (on) => { if (on) setTimeout(() => box.replaceChildren(), 2500); } });
  card.prepend(el("button.rm-close", { type: "button", "aria-label": "Not now", title: "Not now", onclick: () => { prefs.set("remindNudgeHidden", "1"); box.replaceChildren(); } }, icon("close")));
  box.replaceChildren(card);
}
