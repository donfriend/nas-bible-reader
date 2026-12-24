// Guided tours: dim the page, light up one thing at a time, and explain it on a small card.
// A tour is a list of steps { target, title, text, go? }. `target` is a CSS selector (or a list of them,
// the first one found wins); a step whose target never appears is skipped, and a step with no target
// shows its card in the middle. `go` opens another page first. Finished tours are remembered on this
// device, so they're offered once; any tour can be run again from the Studio Guide or the church menu.
import { el } from "./util.js";
import { go as navigate } from "./main.js";

const KEY = "nbr.toursDone";
const done = () => { try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch (e) { return {}; } };
export const finished = (id) => !!done()[id];
function markDone(id) { try { const d = done(); d[id] = Date.now(); localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { /* private mode */ } }

const reduced = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const phone = () => window.matchMedia("(max-width: 640px)").matches;
const visible = (n) => { if (!n) return false; const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(n).visibility !== "hidden"; };

function find(target) {
  for (const sel of [].concat(target || [])) {
    for (const n of document.querySelectorAll(sel)) if (visible(n)) return n;
  }
  return null;
}
// Wait up to `ms` for the target to show up (pages draw a moment after they open).
function waitFor(target, ms = 2500) {
  return new Promise((res) => {
    const t0 = Date.now();
    const tick = () => { const n = find(target); if (n || Date.now() - t0 > ms) res(n); else setTimeout(tick, 120); };
    tick();
  });
}

let running = null;

// Start a tour. Resolves when it's closed (finished or skipped).
export function start(tour) {
  if (running) running.stop(false);
  return new Promise((resolve) => {
    const steps = tour.steps;
    let i = 0, n = null, alive = true;
    const back = el("div.tour-dim", { "aria-hidden": "true" });
    const spot = el("div.tour-spot", { "aria-hidden": "true" });
    const count = el("p.tour-count");
    const title = el("h2.tour-title", { id: "tour-title" });
    const text = el("p.tour-text", { id: "tour-text" });
    const prev = el("button.btn.small", { type: "button" }, "Back");
    const next = el("button.primary.small", { type: "button" }, "Next");
    const skip = el("button.linkbtn.tour-skip", { type: "button" }, "Skip tour");
    const live = el("p.tour-live", { "aria-live": "polite", role: "status" });
    const card = el("div.tour-card", { role: "dialog", "aria-modal": "true", "aria-labelledby": "tour-title", "aria-describedby": "tour-text", tabindex: "-1" },
      el("div.tour-card-top", count, skip), title, text, el("div.tour-acts", prev, next), live);
    const root = el("div.tour", { "data-tour": tour.id }, back, spot, card);
    if (reduced()) root.classList.add("is-still");
    const before = document.activeElement;
    document.body.appendChild(root);

    const place = () => {
      if (!alive) return;
      const docked = phone();
      root.classList.toggle("is-docked", docked);
      if (!n || !visible(n)) {
        spot.hidden = true; back.classList.add("is-full");
        card.style.left = card.style.top = ""; card.classList.add("is-center");
        return;
      }
      back.classList.remove("is-full"); card.classList.remove("is-center"); spot.hidden = false;
      const r = n.getBoundingClientRect(), pad = 6;
      Object.assign(spot.style, { left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px` });
      if (docked) { card.style.left = card.style.top = ""; return; }
      const cw = card.offsetWidth || 340, ch = card.offsetHeight || 180, vw = innerWidth, vh = innerHeight, gap = 14;
      let left = Math.min(Math.max(12, r.left), vw - cw - 12), top;
      if (r.bottom + gap + ch < vh) top = r.bottom + gap;
      else if (r.top - gap - ch > 0) top = r.top - gap - ch;
      else { top = Math.min(Math.max(12, r.top), vh - ch - 12); left = r.right + gap + cw < vw ? r.right + gap : Math.max(12, r.left - gap - cw); }
      card.style.left = `${left}px`; card.style.top = `${top}px`;
    };

    async function show(k, dir = 1) {
      if (k < 0) k = 0;
      if (k >= steps.length) return stop(true);
      i = k;
      const s = steps[i];
      if (s.go && location.pathname + location.search !== s.go) { navigate(s.go); await new Promise((r) => setTimeout(r, 350)); }
      n = s.target ? await waitFor(s.target, s.wait || 2500) : null;
      if (!alive) return;
      if (s.target && !n && !s.optional) {   // not on this screen for this person: move on
        if (dir > 0 ? i < steps.length - 1 : i > 0) return show(i + dir, dir);
        if (dir > 0) return stop(true);
      }
      if (n) {
        n.scrollIntoView({ block: "center", inline: "nearest", behavior: reduced() ? "auto" : "smooth" });
        await new Promise((r) => setTimeout(r, reduced() ? 0 : 260));
      }
      count.textContent = `${i + 1} of ${steps.length}`;
      title.textContent = s.title;
      text.textContent = s.text;
      prev.hidden = i === 0;
      next.textContent = i === steps.length - 1 ? "Done" : "Next";
      live.textContent = `Step ${i + 1} of ${steps.length}: ${s.title}`;
      place();
      next.focus({ preventScroll: true });
    }

    function stop(completed) {
      if (!alive) return;
      alive = false; running = null;
      removeEventListener("resize", place); removeEventListener("scroll", place, true);
      document.removeEventListener("keydown", key, true);
      root.remove();
      if (completed || tour.markOnSkip !== false) markDone(tour.id);
      if (before && before.focus && document.contains(before)) before.focus({ preventScroll: true });
      resolve(completed);
    }
    const key = (e) => {
      if (e.key === "Escape") { e.preventDefault(); stop(false); }
      else if (e.key === "ArrowRight" && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) { e.preventDefault(); show(i + 1, 1); }
      else if (e.key === "ArrowLeft" && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) { e.preventDefault(); if (i > 0) show(i - 1, -1); }
      else if (e.key === "Tab") {   // keep focus on the card while it's open
        const f = [...card.querySelectorAll("button:not([hidden])")];
        if (!f.length) return;
        const at = f.indexOf(document.activeElement);
        if (e.shiftKey && at <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && at === f.length - 1) { e.preventDefault(); f[0].focus(); }
      }
    };
    next.addEventListener("click", () => show(i + 1, 1));
    prev.addEventListener("click", () => show(i - 1, -1));
    skip.addEventListener("click", () => stop(false));
    back.addEventListener("click", () => stop(false));
    addEventListener("resize", place); addEventListener("scroll", place, true);
    document.addEventListener("keydown", key, true);
    running = { stop };
    show(0);
  });
}

// Offer a tour once (the first time someone lands somewhere), with a small card they can say no to.
export function offer(tour, { title, text } = {}) {
  if (finished(tour.id) || document.querySelector(".tour, .tour-offer")) return;
  const card = el("div.tour-offer", { role: "dialog", "aria-label": title || tour.name },
    el("p.tour-offer-title", title || tour.name), el("p.tour-offer-text", text || "A quick look around, one step at a time."),
    el("div.tour-acts",
      el("button.btn.small", { type: "button", onclick: () => { markDone(tour.id); card.remove(); } }, "Not now"),
      el("button.primary.small", { type: "button", onclick: () => { card.remove(); start(tour); } }, "Show me")));
  document.body.appendChild(card);
}

// ------------------------------------------------------------------ the tours

export const STUDIO_TOUR = {
  id: "studio", name: "Studio tour",
  steps: [
    { title: "Welcome to the Studio", text: "This is where the Gather Bible team runs everything: what we publish, the people we serve, churches, and the team itself. You'll only see the parts your role can use." },
    { target: [".sd-nav", ".sd-drop-btn"], title: "The Studio menu", text: "Everything lives here, grouped into Content, Partners, Community and Team. On a phone it's one button at the top that opens as a menu." },
    { target: ".sd-you", title: "Your role", text: "This shows your role. Admins can do everything; editors look after content; moderators look after Community; viewers can see the overview; partners write drafts for their own organization." },
    { target: [".sd-link[href='/studio?tab=overview']"], title: "Overview", text: "How Gather Bible is doing at a glance: people, reading and Community, with charts." },
    { target: [".sd-link[href='/studio?tab=devotionals']"], title: "Content", text: "Devotionals, Bible studies, talks and reading plans are written and published here. Everything starts as a draft, and nobody sees it until it's published." },
    { target: [".sd-link[href='/studio?tab=moderation']"], title: "Moderation", text: "Reports from people, posts the kindness check caught, removed posts and paused people. Moderators decide what stays." },
    { target: [".sd-link[href='/studio?tab=church-pages']"], title: "Church pages", text: "Set up pages for churches near a town, then hand each one to its pastor with a one-time QR code." },
    { target: [".sd-link[href='/studio?tab=team']"], title: "Team & roles", text: "Add people to the Studio and choose what each one can do." },
    { target: [".sd-link[href='/studio?tab=guide']"], title: "The Guide", text: "Every feature, explained step by step, with a Show me link for each. You can run this tour again from there any time." },
  ],
};

// The church page tour, for a church's admins: the church menu and what each tool is for.
export function churchTour(churchId) {
  const base = `/community?tab=church&church=${churchId}`;
  const tab = (k) => `.cl-nav a[href*='view=${k}']`;
  return {
    id: "church", name: "Your church page tour",
    steps: [
      { go: base, target: ".ch-head", title: "Your church's page", text: "This is your church on Gather Bible. Members see its news, events, prayer wall and more. Invite shares its link; Manage opens its settings and join requests. Tap the name to switch churches." },
      { target: ".cl-nav", title: "The church menu", text: "Home has what's coming up and your church's posts. Prayer, Events, Groups and Sermons are next, and More has the rest." },
      { target: tab("prayer"), title: "Prayer wall", text: "Members share requests and pray for each other. You can mark prayers answered." },
      { target: tab("events"), title: "Events and sign-ups", text: "Add services and gatherings. Turn on sign-ups to set spots, a waitlist, a deadline and questions, and download who's coming." },
      { target: tab("groups"), title: "Small groups", text: "Groups with leaders, a meeting time and place. Leaders take attendance each time they meet." },
      { target: ".cl-more", title: "More", text: "Reading plans, serving, the serving schedule and run sheets, the set list, the people directory, kids check-in, giving and teams." },
      { title: "You're set", text: "Start with an event or a post, then share your invite link. You can run this tour again from More." },
    ],
  };
}

// The short app tour behind "Take the tour" on How to use.
export const APP_TOUR = {
  id: "app", name: "Quick tour",
  steps: [
    { target: [".top .modes", ".top"], title: "Bible, Lamp and Community", text: "Switch between reading the Bible, Lamp (a guide that fits how you're doing) and Community with your friends and church." },
    { target: [".mainnav"], title: "Get around", text: "Home, Read, Daily devotionals, Talks and Studies are always one tap away." },
    { target: [".top .qs-btn", ".top [href='/search']"], title: "Search", text: "Find any verse, word or topic." },
    { target: [".top .acct", ".top .acct-btn", ".top .me-badge"], title: "Your things", text: "Your profile, notes, prayer list, plans and settings are under your picture." },
  ],
};
