// Talks: short audio episodes, grouped by show and by topic, with search. Played in the pinned player.
import { el, clear, icon } from "../util.js";
import * as data from "../data.js";
import * as mini from "../miniplayer.js";

const mins = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
// A line icon for each topic; any new topic falls back to headphones.
const CAT_ICON = { start: "sparkle", grace: "gift", jesus: "cross", doubt: "question", bible: "read", peace: "leaf", grief: "drop",
  identity: "me", habits: "shield", church: "church", prayer: "pray", purpose: "compass", hope: "anchor", love: "heart" };
const CAT_PHOTO = { start: "path", grace: "morning", jesus: "olive", doubt: "question", bible: "window", peace: "dock", grief: "still",
  identity: "journal", habits: "night", church: "church", prayer: "prayer", purpose: "afternoon", hope: "evening", love: "gathering" };
const SHOW_PHOTO = { "good-news-talks": "cafe", "fair-question": "show-fair-question", "grief-notes": "dock" };
const SHOW_MARK = { "good-news-talks": "/img/mark-good-news-talks.webp", "fair-question": "/img/mark-fair-question.webp" };
const PHOTOS = ["path", "dock", "olive", "coast", "church", "snow", "window", "journal"];
const norm = (x) => String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9: ]+/g, " ");

export async function render(view, p = {}) {
  let t;
  try { t = await data.json("talks.json"); } catch (e) { clear(view, el("section.panel", el("h1", "Talks"), el("p", "Couldn’t load the talks. Check your connection."))); return { title: "Talks" }; }
  const cats = t.categories || [];
  const catById = Object.fromEntries(cats.map((c) => [c.id, c]));
  const showIds = Object.keys(t.shows).filter((id) => t.episodes.some((e) => e.show === id));
  // Words each talk can be found by: its title, verse, show, topics and moods.
  const hay = new Map(t.episodes.map((e) => [e, norm([e.title, e.ref, t.shows[e.show] && t.shows[e.show].title,
    ...(e.cats || []).map((c) => catById[c] ? `${catById[c].title} ${catById[c].about}` : c), ...(e.moods || []), e.about].join(" "))]));

  const row = (ep) => {
    const btn = el("button.talk-play", { type: "button", "aria-label": `Play ${ep.title}`,
      onclick: () => { import("../interests.js").then((i) => { i.bump("show", ep.show, 2); (ep.cats || []).forEach((c) => i.bump("cat", c)); (ep.moods || []).forEach((m) => i.bump("mood", m)); }).catch(() => {}); import("../partner.js").then((m) => m.count("talk", ep.id, "play")).catch(() => {}); return mini.play({ src: ep.audio, title: `${t.shows[ep.show].title}: ${ep.title}`, href: `/talks#${ep.id}` }); } }, icon("play"));
    const paint = (st) => { const on = st.src && st.src.endsWith(ep.audio) && st.playing; clear(btn, icon(on ? "pause" : "play")); btn.classList.toggle("is-on", !!on); };
    mini.watch(paint);
    const c = catById[(ep.cats || [])[0]];
    return el("li.talk", { id: ep.id }, btn, el("div.talk-text", el("strong", ep.title),
      el("span.talk-meta", c ? el("button.talk-cat", { type: "button", onclick: () => open({ cat: c.id }) }, icon(CAT_ICON[c.id] || "talks"), c.title) : null,
        el("span.hint", [ep.ref, mins(ep.seconds)].filter(Boolean).join(" · ")),
        ep.partner ? el("a.talk-from", { href: `/partners/${ep.partner.slug}` }, "From ", ep.partner.name) : null)),
      el("button.talk-share", { type: "button", "aria-label": `Share ${ep.title} with friends`, title: "Share with friends", onclick: () => shareTalk(ep) }, icon("send")));
  };
  const showTile = (id, i) => {
    const n = t.episodes.filter((e) => e.show === id).length;
    return el("button.tk-show", { type: "button", "data-photo": SHOW_PHOTO[id] || PHOTOS[i % PHOTOS.length], onclick: () => open({ show: id }) },
      el("span.tk-show-text", SHOW_MARK[id] ? el("img.tk-mark", { src: SHOW_MARK[id], alt: "", width: 44, height: 44 }) : null, el("span.tk-kicker", "Show"), el("strong", t.shows[id].title), el("span.tk-show-about", t.shows[id].about)),
      el("span.tk-show-n", icon("talks"), `${n} episodes`));
  };
  const catTile = (c) => {
    const n = t.episodes.filter((e) => (e.cats || []).includes(c.id)).length;
    return n ? el("button.tk-cat", { type: "button", title: c.about, "data-photo": CAT_PHOTO[c.id] || PHOTOS[cats.indexOf(c) % PHOTOS.length], onclick: () => open({ cat: c.id }) },
      el("span.tk-cat-ic", icon(CAT_ICON[c.id] || "talks")), el("strong", c.title), el("span.tk-cat-n", `${n} talk${n === 1 ? "" : "s"}`)) : null;
  };

  const input = el("input.tk-search-in", { type: "search", placeholder: "Search talks by name, topic or verse", "aria-label": "Search talks", autocomplete: "off" });
  const clearBtn = el("button.tk-search-x", { type: "button", "aria-label": "Clear search", hidden: true, onclick: () => { input.value = ""; open({}); input.focus(); } }, icon("close"));
  const body = el("div.tk-body");
  let timer;
  input.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(() => open({ q: input.value }, true), 150); });

  function draw(st) {
    clearBtn.hidden = !st.q;
    if (st.q && st.q.trim()) {
      const words = norm(st.q).split(" ").filter(Boolean);
      const eps = t.episodes.filter((e) => words.every((w) => hay.get(e).includes(w)));
      const topicHits = cats.filter((c) => words.every((w) => norm(`${c.title} ${c.about}`).includes(w)));
      clear(body, topicHits.length ? el("div.tk-grid.tk-grid-cats", topicHits.map(catTile)) : null,
        el("section.panel.talk-show", el("h2", eps.length ? `${eps.length} talk${eps.length === 1 ? "" : "s"}` : "No talks found"),
          eps.length ? el("ol.talk-list", eps.map(row)) : el("p.hint", "Try another word, a topic like “prayer” or “anxiety”, or a book like “John”.")));
      return;
    }
    if (st.show || st.cat) {
      const c = st.cat && catById[st.cat], sh = st.show && t.shows[st.show];
      const eps = t.episodes.filter((e) => (c ? (e.cats || []).includes(c.id) : e.show === st.show));
      clear(body, el("button.tk-back", { type: "button", onclick: () => open({}) }, icon("back"), "All talks"),
        el("section.panel.talk-show",
          el("div.tk-head", c ? el("span.tk-cat-ic", icon(CAT_ICON[c.id] || "talks")) : null,
            el("div", el("h2", c ? c.title : sh.title, el("span.hint.talk-count", ` · ${eps.length}`)), el("p.hint", c ? c.about : sh.about))),
          el("ol.talk-list", eps.map(row))));
      return;
    }
    clear(body,
      el("h2.tk-title", "Shows"),
      el("div.tk-grid.tk-grid-shows", showIds.map(showTile)),
      el("h2.tk-title", "Topics"),
      el("div.tk-grid.tk-grid-cats", cats.map(catTile)));
  }
  // The page's state lives in the address, so Back and shared links work.
  function open(st, typing) {
    const qs = st.q ? `?q=${encodeURIComponent(st.q)}` : st.cat ? `?cat=${st.cat}` : st.show ? `?show=${st.show}` : "";
    history[typing ? "replaceState" : "pushState"](history.state, "", `/talks${qs}`);
    if (!typing) input.value = st.q || "";
    draw(st);
    if (!typing) window.scrollTo({ top: Math.min(window.scrollY, body.offsetTop - 90) });
  }
  const get = (k) => (p.q && p.q.get ? p.q.get(k) : new URLSearchParams(location.search).get(k));
  const start = { q: get("q") || "", cat: catById[get("cat")] ? get("cat") : "", show: t.shows[get("show")] ? get("show") : "" };
  // A shared link like /talks#gnt-183 opens that talk's show and scrolls to it.
  const hashEp = t.episodes.find((e) => `#${e.id}` === location.hash);
  if (hashEp && !start.q && !start.cat) start.show = hashEp.show;
  input.value = start.q;

  clear(view, el("div.talks",
    el("header.photo-hero.talks-hero", { "data-photo": "path" },
      el("div.photo-hero-text", el("p.lamp-kicker", "Listen"), el("h1", "Talks"), el("p", "Short, honest conversations about Jesus and the questions people ask. Listen anywhere."))),
    el("label.tk-search", icon("search"), input, clearBtn),
    body));
  draw(start);
  if (hashEp) {
    const li = document.getElementById(hashEp.id);
    if (li) { li.classList.add("is-hit"); setTimeout(() => li.scrollIntoView({ block: "center" }), 50); }
  }
  return { title: "Talks" };
}

// Share a talk to Community: the post shows it as a picture card with a play button.
async function shareTalk(ep) {
  const [{ sheet }, cm, { signedIn }] = await Promise.all([import("../everyday.js"), import("./community.js"), import("../account.js")]);
  if (!signedIn()) { location.href = "/signin?next=/talks"; return; }
  const s = sheet("Share this talk");
  s.body.appendChild(cm.composer(() => s.close(), { kind: "text", body: `https://gatherbible.app/talks#${ep.id}` }));
}
