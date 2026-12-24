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
  // From a "reacted to your story" notification: open your story.
  if (mine && new URLSearchParams(location.search).get("story") === "mine") { history.replaceState(history.state, "", location.pathname); view([mine], 0, () => row(box, me)); }
}

// The viewer: one person after another, each of their stories in turn.
function view(people, start, done) {
  let pi = start, si = Math.max(0, people[start].stories.findIndex((s) => !s.seen)), timer = null, t0 = 0, left = STEP, paused = false, pressAt = 0, loading = false;
  const opener = document.activeElement;
  const bars = el("div.sv-bars"), who = el("div.sv-who"), stage = el("div.sv-stage"), foot = el("div.sv-foot");
  // Leaving by a link: take the viewer and its keys away without redrawing (the page is changing).
  const leave = () => { clearTimeout(timer); wrap.remove(); document.documentElement.classList.remove("xm-open"); document.removeEventListener("keydown", key); };
  const close = () => { leave(); done && done(); if (opener && opener.isConnected && opener.focus) opener.focus(); };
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
  const barNow = () => bars.querySelector(".sv-bar.is-on span");
  const run = (ms) => {
    clearTimeout(timer); t0 = Date.now(); left = ms; timer = setTimeout(next, ms);
    const bar = barNow(); if (bar) bar.style.animationPlayState = "running";
  };
  const hold = (on) => {
    const bar = barNow();
    if (on && !paused) { paused = true; if (!loading) { clearTimeout(timer); left -= Date.now() - t0; } if (bar) bar.style.animationPlayState = "paused"; }
    else if (!on && paused) { paused = false; if (!loading) run(left); }
  };
  // A quick tap moves on (left third back, the rest forward); pressing and holding pauses, and letting go
  // carries on from where it was, without skipping.
  prevZone.addEventListener("click", () => { if (Date.now() - pressAt < 300) prev(); });
  nextZone.addEventListener("click", () => { if (Date.now() - pressAt < 300) next(); });
  for (const z of [prevZone, nextZone]) {
    z.addEventListener("pointerdown", () => { pressAt = Date.now(); hold(true); });
    z.addEventListener("pointerup", () => hold(false)); z.addEventListener("pointerleave", () => hold(false)); z.addEventListener("pointercancel", () => hold(false));
    z.addEventListener("contextmenu", (e) => e.preventDefault());
  }
  const key = (e) => { if (e.key === "Escape") close(); if (e.key === "ArrowRight") next(); if (e.key === "ArrowLeft") prev(); };
  document.addEventListener("keydown", key);
  function show() {
    // Someone with nothing left to show (deleted, reported or gone) is skipped.
    if (!people[pi] || !people[pi].stories.length) {
      people.splice(pi, 1);
      if (!people.length) return close();
      if (pi >= people.length) pi = people.length - 1;
      si = 0;
    }
    if (si < 0) si = 0;
    const p = people[pi], s = p.stories[si];
    clear(bars, p.stories.map((x, i) => {
      const fill = el("span");
      if (i === si) fill.style.animationDuration = `${STEP}ms`;
      return el(`span.sv-bar${i < si ? ".is-done" : i === si ? ".is-on" : ""}`, fill);
    }));
    const mins = Math.max(0, Math.round((Date.now() - Date.parse(s.at)) / 60000));
    clear(who, avatar(p), el("strong", p.me ? "Your story" : p.name), el("span", mins < 1 ? "now" : mins < 60 ? `${mins}m` : mins >= 1440 ? "1d" : `${Math.round(mins / 60)}h`));
    // A picture starts its time once it has loaded; one that's gone (taken down, or its day is up) is skipped.
    let img = null;
    if (s.photo) {
      img = el("img", { src: API + s.photo, alt: s.body || `${p.name}'s story` });
      loading = !img.complete;
      if (loading) {
        const mine = s;
        img.addEventListener("load", () => { if (p.stories[si] !== mine) return; loading = false; if (!paused) run(STEP); }, { once: true });
        img.addEventListener("error", () => { if (p.stories[si] !== mine) return; loading = false; toast("That story isn't there any more."); p.stories.splice(si, 1); si--; next(); }, { once: true });
      }
    } else loading = false;
    clear(stage, s.photo
      ? el(`figure.sv-photo${s.composed ? ".is-composed" : ""}`, img, s.body && !s.composed ? el("figcaption", s.body) : null)
      : el(`div.sv-text.bg-${s.bg}`, el("p", s.body)),
      s.video ? el("button.sv-link.sv-watch", { type: "button", onclick: async () => {
        leave();
        const ev = await import("./everyday.js");
        ev.overviewSheet(s.video_title || "Video", { parts: [{ id: s.video, title: s.video_title || "Video" }], title: s.video_title || "Video",
          credit: "A video on YouTube, shared by a friend.", url: `https://www.youtube.com/watch?v=${s.video}`, linkText: "Open on YouTube" });
      } }, icon("play"), " Watch") : null,
      s.link ? el("a.sv-link", { href: s.link, onclick: leave }, icon("link"), ` ${s.link_title || "Open"}`) : null);
    if (p.me) {
      clear(foot, el("button.sv-views", { type: "button", onclick: () => { hold(true); viewersSheet(s, () => hold(false)); } }, icon("people"), ` Seen by ${s.views || 0}`,
          s.reactions ? el("span.sv-react-count", ` · ❤️ ${s.reactions}`) : null),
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
      // Reply (sent as a message) and a quick reaction, like other apps. Typing pauses the story.
      const reply = el("input.sv-reply", { type: "text", maxlength: 1000, placeholder: `Reply to ${p.name.split(" ")[0]}…`, "aria-label": `Reply to ${p.name}`, enterkeyhint: "send",
        onfocus: () => hold(true), onblur: () => { if (!reply.value.trim()) hold(false); } });
      const sendReply = async () => {
        const text = reply.value.trim();
        if (!text) return;
        try { await api(`/v1/messages/${encodeURIComponent(p.handle)}`, { method: "POST", body: { body: `Replied to your story: ${text}` } }); reply.value = ""; reply.blur(); toast("Sent"); hold(false); }
        catch (e) { toast(e.message); }
      };
      const sendBtn = el("button.sv-send", { type: "submit", "aria-label": "Send reply" });
      sendBtn.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false" fill="currentColor"><path d="M3.4 20.4 21 12 3.4 3.6l-.01 6.53L15 12 3.39 13.87z"/></svg>';
      const replyForm = el("form.sv-reply-form", { onsubmit: (e) => { e.preventDefault(); sendReply(); } }, reply,
        sendBtn);
      const reacts = el("div.sv-reacts", { role: "group", "aria-label": "React" }, [["love", "❤️", "Love"], ["amen", "🙏", "Amen"], ["praise", "🙌", "Praise God"]].map(([k, e, label]) =>
        el("button.sv-react", { type: "button", "aria-label": label, title: label, "aria-pressed": String(s.reaction === k), onclick: async (ev) => {
          const was = s.reaction, kind = was === k ? null : k;
          s.reaction = kind;
          reacts.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === ev.currentTarget && !!kind)));
          if (kind) { const pop = el("span.sv-pop", { "aria-hidden": "true" }, e); stage.appendChild(pop); setTimeout(() => pop.remove(), 900); }
          try { await api(`/v1/stories/${s.id}/react`, { method: "POST", body: { kind } }); }
          catch (err) { s.reaction = was; toast(err.message); }
        } }, e)));
      clear(foot, el("div.sv-respond", replyForm, reacts),
        el("div.sv-more",
        el("a.sv-act", { href: `/u/${p.handle}`, onclick: leave }, "Profile"),
        el("button.sv-act", { type: "button", onclick: async () => {
          hold(true);
          if (!window.confirm(`Report this story? It will be hidden right away and our team will look at it.`)) { hold(false); return; }
          try { await api(`/v1/stories/${s.id}/report`, { method: "POST", body: {} }); toast("Thanks. It's hidden while we look."); }
          catch (e) { toast(e.message); hold(false); return; }
          // Gone from your view straight away, as it is for everyone.
          p.stories.splice(si, 1); paused = false;
          if (!p.stories.length) { people.splice(pi, 1); if (pi >= people.length) return close(); si = Math.max(0, people[pi].stories.findIndex((x) => !x.seen)); show(); }
          else { if (si >= p.stories.length) { si = p.stories.length - 1; } show(); }
        } }, "Report")));
    }
    if (!s.seen) { s.seen = true; api(`/v1/stories/${s.id}/seen`, { method: "POST", body: {} }).catch(() => {}); }
    paused = false;
    if (loading) { clearTimeout(timer); const bar = barNow(); if (bar) bar.style.animationPlayState = "paused"; }
    else run(STEP);
  }
  show();
  wrap.querySelector(".sv-close").focus();
}

// Your story's viewers, and who reacted.
async function viewersSheet(s, after) {
  const { sheet } = await import("./everyday.js");
  const box = sheet(`Seen by ${s.views || 0}`);
  box.wrap = box.body.closest(".xmodal");
  box.wrap.classList.add("sv-viewers");
  const list = el("ul.sv-viewer-list", el("li.hint", "Loading…"));
  box.body.appendChild(list);
  const x = box.wrap.querySelector(".xm-close"), back = box.wrap.querySelector(".xmodal-backdrop");
  // The story stays open underneath: keep the page from scrolling, and carry on when this closes.
  for (const b of [x, back]) if (b) b.addEventListener("click", () => { document.documentElement.classList.add("xm-open"); if (after) after(); }, { once: true });
  try {
    const r = await api(`/v1/stories/${s.id}/viewers`);
    const R = { love: "❤️", amen: "🙏", praise: "🙌" };
    clear(list, r.viewers.length ? r.viewers.map((v) => el("li.sv-viewer", avatar(v), el("span", el("strong", v.name), el("span.hint", "@" + v.handle)), v.reaction ? el("span.sv-viewer-r", { "aria-label": v.reaction }, R[v.reaction] || "") : null))
      : el("li.hint", "Nobody has seen it yet."));
  } catch (e) { clear(list, el("li.hint", e.message)); }
}

// Add a story: the full-screen editor (photo or background, text, verse, emoji), in storyeditor.js.
export async function create(done, preset = {}) {
  const ed = await import("./storyeditor.js");
  return ed.open(done, preset);
}
