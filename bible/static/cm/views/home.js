// Home: what a signed-in reader sees at "/". Welcome back, your next Lamp step, where you left
// off reading, the verse of the day, what's new from your church and friends, and your own notes.
import { el, clear, prefs, icon } from "../util.js";
import * as data from "../data.js";
import * as store from "../store.js";
import { api, state } from "../account.js";
import { sundayCard, staying } from "../sundaymode.js";
import { go } from "../main.js";
import { votdCard } from "../common.js";
import { describe, hrefFor } from "../notify.js";
import * as lamp from "../path.js";
import * as mini from "../miniplayer.js";

function hello() {
  const h = new Date().getHours();
  const part = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  const st = state();
  const name = (st.name || "").trim().split(/\s+/)[0];
  return name ? `${part}, ${name[0].toUpperCase()}${name.slice(1)}.` : `${part}.`;
}

// The picture at the top follows the time of day.
function photoFor() {
  const h = new Date().getHours();
  return h < 5 ? "night" : h < 11 ? "morning" : h < 17 ? "afternoon" : h < 21 ? "evening" : "night";
}

export async function render(view) {
  // On a Sunday morning when you've said you're at church, the app opens in Sunday mode.
  const stay = staying();
  if (stay) { go(`/sunday?church=${stay}`, { replace: true }); return {}; }
  if (!data.meta()) await data.loadMeta();
  const votdBox = el("div.home-votd");
  const newsBox = el("section.panel.home-news");
  const shareBox = el("section.home-feed");
  const postsBox = el("section.home-fposts", { hidden: true });
  const popBox = el("section.home-pop", { hidden: true });
  const remBox = el("div.home-remind");
  const watchBox = el("section.vd-watch.home-watch", { hidden: true });
  const storyRow = el("section.sty-row", { "aria-label": "Stories", hidden: true });
  // Shortcuts: one row of round icons.
  const tile = (key, ic, kicker, title, sub, href, extra) => el(`a.home-ic.tile-${key}`, { href, title: sub ? `${title}: ${sub}` : title },
    el("span.tile-ic", icon(ic)), el("span.home-ic-label", kicker), extra || null);
  const icons = el("nav.home-icons", { "aria-label": "Your day" });
  const talkTile = el("a.home-talk", { href: "/talks" }, el("span.tile-ic", icon("talks")),
    el("span.home-talk-text", el("strong.tile-title", "Talks"), el("span.tile-sub", "Short conversations")));
  const hello1 = el("p.home-hello2", hello());
  const pills = el("div.home-pills");
  // Home: a greeting, stories, share something, the verse of the day, the Feed; then your reading and shortcuts.
  // Sundays and Saturday evenings: Sunday mode, or "going to church tomorrow?".
  const sundayBox = el("div.home-sunday", { hidden: true });
  sundayCard(sundayBox);
  // My churches: one tap to each church you're in.
  const churchRow = el("nav.home-churches", { "aria-label": "My churches", hidden: true });
  api("/v1/churches").then((r) => {
    const ch = ((r && r.churches) || []).filter((x) => x.status === "active" || !x.status);
    if (!ch.length) return;
    clear(churchRow, ch.map((c) => el("a.home-church", { href: `/community?tab=church&church=${c.id}` }, el("span.home-church-ic", icon("church")), el("span.home-church-name", c.name))));
    churchRow.hidden = false;
  }).catch(() => {});
  const today = el("div.home-pane", sundayBox, churchRow, shareBox, votdBox, postsBox, pills, icons, talkTile, watchBox, popBox, newsBox, remBox,
    el("section.home-why", el("p.lamp-kicker", "Why we gather"),
      el("p", "The first believers didn’t scroll. They gathered: around the Word, around the table, in prayer, growing wise together."),
      el("a", { href: "/about" }, "Our mission ›")));
  clear(view, el("div.home.home2", hello1, storyRow, today));

  // Your Community profile (none yet: no stories and a Join bar), shared by the panes below.
  const meP = api("/v1/profile").then((r) => (r && r.profile) || null).catch(() => null);
  meP.then((me) => import("../stories.js").then((st) => st.row(storyRow, me))).catch(() => storyRow.remove());

  // Where you left off
  const [b, c] = (prefs.get("last", "") || "43/1").split("/").map(Number);
  const okB = b >= 1 && b <= 66 ? b : 43, okC = c >= 1 && c <= data.chapterCount(okB) ? c : 1;
  const readTile = tile("read", "read", "Read", `${data.bookName(okB)} ${okC}`, prefs.get("last", "") ? "Pick up where you left off" : "Start with John", `/read/${okB}/${okC}`);

  // Lamp
  const prof = lamp.profile();
  let M = {};
  try { M = ((await data.json("devotionals/index.json")) || {}).meta || {}; } catch (e) { /* offline */ }
  let lampTile;
  if (!prof) lampTile = tile("lamp", "lamp", "Lamp", "Find your path", "Five quick questions", "/lamp/start");
  else {
    const n = lamp.nextStep(prof, M);
    lampTile = n && n.id ? tile("lamp", "lamp", "Lamp", M[n.id].title, n.done ? `Day ${n.day} of ${n.days}` : `${n.days} days`, `/devotionals/${n.id}/day/${n.day}`)
      : tile("lamp", "lamp", "Lamp", "Path complete", "Choose a new one", "/lamp/start");
  }
  const moodsNow = lamp.todaysMoods().map(lamp.moodById).filter(Boolean);
  if (moodsNow.length) lampTile = tile("lamp", "lamp", "Lamp", `Feeling ${moodsNow.map((x) => x.label.toLowerCase()).join(" & ")}`, moodsNow[0].ref, "/lamp");
  // One thing leads, as a slim pill: the devotional you're partway through, else your next Lamp step, else your reading.
  const going = devoGoing(M);
  const nx = prof ? lamp.nextStep(prof, M) : null;
  let lead;
  if (going) lead = { label: `Day ${going.next} · ${M[going.id].title}`, title: going.count > 1 ? `${going.count} devotionals in progress` : "Continue your devotional",
    pct: going.pct, href: `/devotionals/${going.id}/day/${going.next}` };
  else if (nx && nx.id) lead = { label: nx.done ? `Day ${nx.day} · ${M[nx.id].title}` : `Begin · ${M[nx.id].title}`, title: "Your next step with Lamp",
    pct: nx.done ? Math.round(100 * nx.done / nx.days) : 0, href: `/devotionals/${nx.id}/day/${nx.day}` };
  else lead = { label: prefs.get("last", "") ? `Keep reading · ${data.bookName(okB)} ${okC}` : `Start reading · John 1`, title: prefs.get("last", "") ? "Pick up where you left off" : "The Gospel of John is a good place to begin",
    href: `/read/${okB}/${okC}`, reading: true };
  const dot = el("span.home-pill-dot");
  if (lead.pct) dot.style.background = `conic-gradient(var(--gold, #c9a24a) ${lead.pct * 3.6}deg, rgba(255,255,255,.25) 0)`;
  clear(pills, el("a.home-pill.home-pill-lead", { href: lead.href, title: lead.title }, dot, el("span", lead.label)),
    // The Bible is always one tap away, whatever leads.
    lead.reading ? null : el("a.home-pill", { href: `/read/${okB}/${okC}`, title: "Read the Bible" }, icon("read"), ` ${data.bookName(okB)} ${okC}`));
  clear(icons, ...[lead.reading ? null : readTile, lampTile,
    going ? null : tile("devo", "devo", "Devotionals", "Devotionals", "Guided days", "/devotionals"),
    tile("prayer", "heart", "Prayer list", "Prayer list", "Who you’re praying for", "/prayer"),
    tile("notes", "note", "My notes", "My notes", "Notes and highlights", "/study"),
    tile("plans", "plans", "Plans", "Plans", "Reading plans", "/plans")].filter(Boolean));
  talksTile(talkTile);
  remindNudge(remBox);
  import("../checkin.js").then((c) => c.maybeAsk()).catch(() => {});

  votdCard(false, { collapsible: true }).then((card) => card && votdBox.appendChild(card));

  // Community, right here: post something, and the latest few from your friends.
  homeFeed(shareBox, meP);
  friendPosts(postsBox, meP);
  popularBox(popBox, M);
  watchRow(watchBox, okB);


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
    if (r.left) continue;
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
async function homeFeed(box, meP) {
  const me = await meP;
  if (!me) {
    clear(box, el("a.home-share", { href: "/community" }, el("span.acct-badge", icon("people")),
      el("span.home-share-text", "Join the Community to share with friends and your church"), el("span.home-share-go", "Join ›")));
    return;
  }
  const { avatar } = await import("../avatar.js");
  clear(box, el("div.home-share", el("a.home-share-me", { href: `/u/${me.handle}`, "aria-label": "Your profile", title: "Your profile" }, avatar(me)),
    el("a.home-share-go-link", { href: "/community?tab=friends&compose=1", onclick: (e) => { e.preventDefault(); openComposer(me); } }, el("span.home-share-text", "Share something encouraging…"))));
}

// "Share something encouraging…" opens the composer right here (full screen on a phone).
async function openComposer(me) {
  const cm = await import("./community.js");
  let c = null;
  // Once it's posted, Home's feed shows it straight away.
  c = cm.composer((r) => document.dispatchEvent(new CustomEvent("gb:posted", { detail: { id: r && r.id } })), { collapsed: true, name: me.name, me, onClose: () => c && c.remove() });
  c.classList.add("cm-floating");
  document.body.appendChild(c);
  c.open();
}

// The newest few posts from friends, right on Home, then a way into the whole feed.
async function friendPosts(box, meP, justPosted) {
  if (!(await meP)) return;
  if (!box._onPosted) {
    box._onPosted = (e) => { if (!box.isConnected) { document.removeEventListener("gb:posted", box._onPosted); return; } friendPosts(box, meP, e.detail && e.detail.id); };
    document.addEventListener("gb:posted", box._onPosted);
  }
  try {
    const [d, cm] = await Promise.all([api("/v1/feed?scope=friends"), import("./community.js")]);
    let posts = d.posts || [];
    // What you just posted goes first (the feed is ranked, so it might not be in the top few yet).
    if (justPosted) {
      const mine = posts.find((p) => p.id === justPosted) || await api(`/v1/posts/${justPosted}`).then((x) => x.post).catch(() => null);
      if (mine) posts = [mine, ...posts.filter((p) => p.id !== justPosted)];
    }
    posts = posts.slice(0, 3);
    if (!posts.length) return;
    const refresh = () => friendPosts(box, meP);
    // A plain heading with a Feed button up top, so the way into the whole feed is never buried.
    clear(box, el("a.home-fposts-head", { href: "/community?tab=friends", "aria-label": "Open your feed" }, el("h2", "Feed"), el("span.home-feed-go", icon("chev"))),
      el("div.cm-feed", posts.map((p) => cm.postCard(p, refresh))));
    box.hidden = false;
  } catch (e) { /* not in Community, or offline */ }
}

// Popular right now: the devotionals the most people have been reading these two weeks (totals only).
// Videos on Home: the overview of the book you're reading, and three more that change each day.
async function watchRow(box, book) {
  try {
    const [v, lib] = await Promise.all([import("./videos.js"), data.videoLibrary()]);
    const pool = [...(lib.themes || []), ...(lib.words || []), ...(lib.howto || [])];
    if (!pool.length) return;
    const day = Math.floor(Date.now() / 86400000), picks = [];
    const yours = ((lib.books || {})[book] || [])[0];
    if (yours) picks.push([yours, `${data.bookName(book)} · what you're reading`]);
    for (let i = 0; picks.length < 4 && i < pool.length; i++) picks.push([pool[(day * 7 + i * 13) % pool.length], "BibleProject"]);
    clear(box, el("div.home-watch-head", el("h2", icon("video"), " Watch"), el("a.home-watch-all", { href: "/videos" }, "All videos ", icon("chev"))),
      el("div.vd-row", picks.map(([x, sub]) => v.card(lib, x, sub))),
      el("p.hint.video-credit", lib.credit));
    box.hidden = false;
  } catch (e) { /* offline: no videos on Home */ }
}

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
