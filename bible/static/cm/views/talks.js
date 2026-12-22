// Talks: short audio episodes from Good News Talks and A Fair Question, played in the pinned player.
import { el, clear } from "../util.js";
import * as data from "../data.js";
import * as mini from "../miniplayer.js";

const mins = (s) => (s >= 60 ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}` : `0:${String(Math.round(s)).padStart(2, "0")}`);

export async function render(view, p = {}) {
  let t;
  try { t = await data.json("talks.json"); } catch (e) { clear(view, el("section.panel", el("h1", "Talks"), el("p", "Couldn’t load the talks. Check your connection."))); return { title: "Talks" }; }
  const cats = t.categories || [];
  const catById = Object.fromEntries(cats.map((c) => [c.id, c]));
  const row = (ep) => {
    const btn = el("button.talk-play", { type: "button", "aria-label": `Play ${ep.title}`,
      onclick: () => mini.play({ src: ep.audio, title: `${t.shows[ep.show].title}: ${ep.title}`, href: "/talks" }) }, "▶");
    const paint = (st) => { const on = st.src && st.src.endsWith(ep.audio) && st.playing; btn.textContent = on ? "❚❚" : "▶"; btn.classList.toggle("is-on", !!on); };
    mini.watch(paint);
    const c = catById[(ep.cats || [])[0]];
    return el("li.talk", btn, el("div.talk-text", el("strong", ep.title),
      el("span.talk-meta", c ? el("button.talk-cat", { type: "button", onclick: () => pick(c.id) }, el("span", { "aria-hidden": "true" }, c.emoji), " ", c.title) : null,
        el("span.hint", [ep.ref, mins(ep.seconds)].filter(Boolean).join(" · ")))),
      el("button.talk-share", { type: "button", "aria-label": `Share ${ep.title} with friends`, title: "Share with friends", onclick: () => shareTalk(ep) }, "↗"));
  };
  // Category chips: tap one to see only those talks, from both shows.
  const q = p.q && p.q.get ? p.q.get("cat") : null;
  let current = catById[q] ? q : "";
  const count = (id) => t.episodes.filter((e) => (e.cats || []).includes(id)).length;
  const chips = el("div.talk-cats", { role: "group", "aria-label": "Topics" },
    el("button.talk-chip", { type: "button", "data-cat": "", onclick: () => pick("") }, el("span.talk-chip-ic", { "aria-hidden": "true" }, "🎧"), el("span", "All")),
    cats.filter((c) => count(c.id)).map((c) => el("button.talk-chip", { type: "button", "data-cat": c.id, title: c.about, onclick: () => pick(c.id) },
      el("span.talk-chip-ic", { "aria-hidden": "true" }, c.emoji), el("span", c.title), el("span.talk-chip-n", String(count(c.id))))));
  const body = el("div.talk-body");
  function draw() {
    chips.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.cat === current)));
    if (current) {
      const c = catById[current];
      const eps = t.episodes.filter((e) => (e.cats || []).includes(current));
      clear(body, el("section.panel.talk-show", el("h2", el("span", { "aria-hidden": "true" }, c.emoji + " "), c.title, el("span.hint.talk-count", ` · ${eps.length} talks`)),
        el("p.hint", c.about), el("ol.talk-list", eps.map(row))));
      return;
    }
    clear(body, Object.entries(t.shows).map(([id, show]) => {
      const eps = t.episodes.filter((e) => e.show === id);
      if (!eps.length) return null;
      const list = el("ol.talk-list", eps.slice(0, 8).map(row));
      const more = eps.length > 8 ? el("button.talk-more", { type: "button", onclick: () => { list.append(...eps.slice(8).map(row)); more.remove(); } }, `Show all ${eps.length} episodes`) : null;
      return el("section.panel.talk-show", el("h2", show.title, el("span.hint.talk-count", ` · ${eps.length} episodes`)), el("p.hint", show.about), list, more);
    }));
  }
  function pick(id) {
    current = current === id ? "" : id;
    history.replaceState(history.state, "", current ? `/talks?cat=${current}` : "/talks");
    draw();
    const b = chips.querySelector(`[data-cat="${current}"]`);
    if (b && b.scrollIntoView) b.scrollIntoView({ block: "nearest", inline: "center" });
  }
  clear(view, el("div.talks",
    el("header.photo-hero.talks-hero", { "data-photo": "together" },
      el("div.photo-hero-text", el("p.lamp-kicker", "Listen"), el("h1", "Talks"), el("p", "Short, honest conversations about Jesus and the questions people ask. Listen anywhere."))),
    chips, body));
  draw();
  return { title: "Talks" };
}

// Share a talk to Community: the post shows it as a picture card with a play button.
async function shareTalk(ep) {
  const [{ sheet }, cm, { signedIn }] = await Promise.all([import("../everyday.js"), import("./community.js"), import("../account.js")]);
  if (!signedIn()) { location.href = "/signin?next=/talks"; return; }
  const s = sheet("Share this talk");
  s.body.appendChild(cm.composer(() => s.close(), { kind: "text", body: `https://gatherbible.app/talks#${ep.id}` }));
}
