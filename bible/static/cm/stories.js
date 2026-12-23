// Stories on Home: a row of round faces (yours first), a full-screen viewer that moves through
// each person's stories, and a sheet to add one: a photo, or a few words on a coloured background.
// Friends see a story for 24 hours, then it's gone. Shared with community.css on the desktop app.
import { el, clear, toast, icon } from "./util.js";
import { api, API } from "./account.js";
import { avatar } from "./avatar.js";

export const BACKGROUNDS = { gold: "Gold", sage: "Sage", rust: "Rust", plum: "Plum", night: "Night", sky: "Sky" };
const STEP = 6000;   // how long each story shows

// The row. `me` is your Community profile ({ handle, name, av }); without one there's no row.
export async function row(box, me) {
  if (!me) { box.remove(); return; }
  let d;
  try { d = await api("/v1/stories"); } catch (e) { box.remove(); return; }
  const people = d.people || [];
  const mine = people.find((p) => p.me);
  const others = people.filter((p) => !p.me);
  const face = (p, label, ring, onclick, extra) => el("button.sty-face", { type: "button", onclick, "aria-label": label },
    el(`span.sty-ring${ring ? "." + ring : ""}`, avatar(p), extra || null), el("span.sty-name", p.me ? "Your story" : p.name.split(" ")[0]));
  const add = el("span.sty-add", { "aria-hidden": "true" }, icon("plus"));
  clear(box,
    face({ ...me, me: true }, mine ? "See your story, or add another" : "Add a story", mine ? (mine.unseen ? "new" : "seen") : "", () => {
      if (mine) view([mine, ...others], 0, () => row(box, me)); else create(() => row(box, me));
    }, add),
    others.map((p, i) => face(p, `${p.name}'s story`, p.unseen ? "new" : "seen", () => view(others, i, () => row(box, me)))),
    // Finding people to follow along with, always at the end of the row.
    el("a.sty-face.sty-find", { href: "/community?tab=people&find=1", "aria-label": "Find people" },
      el("span.sty-ring.find", el("span.acct-badge", icon("search"))), el("span.sty-name", "Find people")));
  // Tapping the little plus on your own face always adds one.
  add.addEventListener("click", (e) => { e.stopPropagation(); create(() => row(box, me)); });
  box.hidden = false;
}

// The viewer: one person after another, each of their stories in turn.
function view(people, start, done) {
  let pi = start, si = Math.max(0, people[start].stories.findIndex((s) => !s.seen)), timer = null, t0 = 0, left = STEP, paused = false;
  const bars = el("div.sv-bars"), who = el("div.sv-who"), stage = el("div.sv-stage"), foot = el("div.sv-foot");
  // Leaving by a link: take the viewer and its keys away without redrawing (the page is changing).
  const leave = () => { clearTimeout(timer); wrap.remove(); document.documentElement.classList.remove("xm-open"); document.removeEventListener("keydown", key); };
  const close = () => { leave(); done && done(); };
  const prevZone = el("button.sv-prev", { type: "button", "aria-label": "Previous" }), nextZone = el("button.sv-next", { type: "button", "aria-label": "Next" });
  const wrap = el("div.sv", { role: "dialog", "aria-modal": "true", "aria-label": "Stories" },
    el("div.sv-box", bars, el("div.sv-top", who, el("button.sv-close", { type: "button", "aria-label": "Close", onclick: close }, icon("close"))),
      stage, prevZone, nextZone, foot));
  document.body.appendChild(wrap);
  document.documentElement.classList.add("xm-open");
  const next = () => {
    const p = people[pi];
    if (si < p.stories.length - 1) si++;
    else if (pi < people.length - 1) { pi++; si = Math.max(0, people[pi].stories.findIndex((s) => !s.seen)); }
    else return close();
    show();
  };
  const prev = () => {
    if (si > 0) si--;
    else if (pi > 0) { pi--; si = people[pi].stories.length - 1; }
    show();
  };
  const run = (ms) => { clearTimeout(timer); t0 = Date.now(); left = ms; timer = setTimeout(next, ms); };
  const hold = (on) => {
    const bar = bars.querySelector(".sv-bar.is-on span");
    if (on && !paused) { paused = true; clearTimeout(timer); left -= Date.now() - t0; if (bar) bar.style.animationPlayState = "paused"; }
    else if (!on && paused) { paused = false; if (bar) bar.style.animationPlayState = "running"; run(left); }
  };
  prevZone.addEventListener("click", prev); nextZone.addEventListener("click", next);
  for (const z of [prevZone, nextZone]) {
    z.addEventListener("pointerdown", () => hold(true)); z.addEventListener("pointerup", () => hold(false)); z.addEventListener("pointerleave", () => hold(false));
  }
  const key = (e) => { if (e.key === "Escape") close(); if (e.key === "ArrowRight") next(); if (e.key === "ArrowLeft") prev(); };
  document.addEventListener("keydown", key);
  function show() {
    const p = people[pi], s = p.stories[si];
    clear(bars, p.stories.map((x, i) => {
      const fill = el("span");
      if (i === si) fill.style.animationDuration = `${STEP}ms`;
      return el(`span.sv-bar${i < si ? ".is-done" : i === si ? ".is-on" : ""}`, fill);
    }));
    const ago = Math.max(1, Math.round((Date.now() - Date.parse(s.at)) / 3600000));
    clear(who, avatar(p), el("strong", p.me ? "Your story" : p.name), el("span", ago >= 24 ? "1d" : `${ago}h`));
    clear(stage, s.photo
      ? el(`figure.sv-photo${s.composed ? ".is-composed" : ""}`, el("img", { src: API + s.photo, alt: s.body || `${p.name}'s story` }), s.body && !s.composed ? el("figcaption", s.body) : null)
      : el(`div.sv-text.bg-${s.bg}`, el("p", s.body)),
      s.video ? el("button.sv-link.sv-watch", { type: "button", onclick: async () => {
        leave();
        const ev = await import("./everyday.js");
        ev.overviewSheet(s.video_title || "Video", { parts: [{ id: s.video, title: s.video_title || "Video" }], title: s.video_title || "Video",
          credit: "A video on YouTube, shared by a friend.", url: `https://www.youtube.com/watch?v=${s.video}`, linkText: "Open on YouTube" });
      } }, icon("play"), " Watch") : null,
      s.link ? el("a.sv-link", { href: s.link, onclick: leave }, icon("link"), ` ${s.link_title || "Open"}`) : null);
    if (p.me) {
      clear(foot, el("span.sv-views", icon("people"), ` Seen by ${s.views || 0}`),
        el("button.sv-act", { type: "button", onclick: async () => {
          hold(true);
          if (!window.confirm("Delete this story?")) { hold(false); return; }
          try { await api(`/v1/stories/${s.id}`, { method: "DELETE" }); } catch (e) { toast(e.message); hold(false); return; }
          p.stories.splice(si, 1); toast("Story deleted");
          if (!p.stories.length) { people.splice(pi, 1); if (!people.length) return close(); if (pi >= people.length) return close(); si = 0; }
          else if (si >= p.stories.length) si = p.stories.length - 1;
          show();
        } }, icon("trash"), " Delete"),
        el("button.sv-act", { type: "button", onclick: () => { close(); create(done); } }, icon("plus"), " Add"));
    } else {
      clear(foot, el("a.sv-act", { href: `/u/${p.handle}`, onclick: leave }, "Profile"),
        el("a.sv-act", { href: `/community?tab=messages&with=${p.handle}`, onclick: leave }, icon("mail"), " Message"),
        el("button.sv-act", { type: "button", onclick: async () => {
          hold(true);
          if (!window.confirm(`Report this story? It will be hidden right away and our team will look at it.`)) { hold(false); return; }
          try { await api(`/v1/stories/${s.id}/report`, { method: "POST", body: {} }); toast("Thanks. It's hidden while we look."); } catch (e) { toast(e.message); }
          next();
        } }, "Report"));
    }
    if (!s.seen) { s.seen = true; api(`/v1/stories/${s.id}/seen`, { method: "POST", body: {} }).catch(() => {}); }
    paused = false; run(STEP);
  }
  show();
}

// Add a story: the full-screen editor (photo or background, text, verse, emoji), in storyeditor.js.
export async function create(done, preset = {}) {
  const ed = await import("./storyeditor.js");
  return ed.open(done, preset);
}
