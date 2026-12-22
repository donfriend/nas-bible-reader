// Lamp: "Thy word is a lamp unto my feet." The guided side of Gather Bible.
//   /lamp            your path (the next step), how you're feeling today, today's practice, Which way?
//   /lamp/start      the two-minute start: where you are with the Bible, then three questions
//   /lamp/circle     your wisdom circle: trusted friends you can ask when something isn't clear
//   /lamp/ask/{id}   one question to your circle, and the answers
import { el, clear, toast, prefs, icon } from "../util.js";
import * as data from "../data.js";
import { api, signedIn } from "../account.js";
import { go } from "../main.js";
import * as lamp from "../path.js";

const H1 = (t, sub) => [el("p.lamp-kicker", "Lamp"), el("h1.page-title.lamp-title", t), sub ? el("p.lamp-sub", sub) : null];

// Your path follows you: saved with your account, fetched once per visit.
let pulled = false;
async function pull() {
  if (!signedIn()) return;
  lamp.onSave((p) => api("/v1/lamp", { method: "POST", body: { lamp: p } }).catch(() => {}));
  if (pulled) return;
  pulled = true;
  try {
    const r = await api("/v1/lamp");
    if (r && r.lamp) lamp.adopt(r.lamp);
    else if (lamp.profile()) api("/v1/lamp", { method: "POST", body: { lamp: lamp.profile() } }).catch(() => {});
  } catch (e) { pulled = false; }
}

export async function render(view, p) {
  await pull();
  if (p.page === "start") return start(view, p.q);
  if (p.page === "circle") return circlePage(view);
  if (p.page === "ask") return askPage(view, p.id);
  return home(view);
}

async function meta() {
  try { const idx = await data.json("devotionals/index.json"); return (idx && idx.meta) || {}; } catch (e) { return {}; }
}

// =====================================================================  start
// Four questions, one per screen, with a progress bar and Back; then your path, and its first day.
function start(view, q) {
  let level = q.get("level") || null;
  const answers = [];
  const TOTAL = 1 + lamp.QUIZ.length;
  const box = el("section.panel.lamp-start");
  clear(view, el("div.lamp.lamp-quiz", ...H1("Let’s find your path", "Four quick questions, about two minutes. There are no wrong answers."), box));
  const bar = (n) => el("div.lamp-qbar", { role: "progressbar", "aria-valuemin": "1", "aria-valuemax": String(TOTAL), "aria-valuenow": String(n), "aria-label": `Question ${n} of ${TOTAL}` },
    Array.from({ length: TOTAL }, (_, k) => el("span", { "data-on": k < n ? "1" : null })));
  const head = (n) => el("div.lamp-qhead", el("p.lamp-step", `Question ${n} of ${TOTAL}`), bar(n));
  const back = (fn, label = "Back") => el("button.lamp-back", { type: "button", onclick: fn }, icon("back"), label);
  const step = async (n) => {
    if (n === 0) {
      clear(box, head(1), el("h2", "Where are you with the Bible?"),
        el("div.lamp-choices", Object.entries(lamp.LEVELS).map(([k, v]) =>
          el("button.lamp-choice", { type: "button", "aria-pressed": String(level === k), onclick: () => { level = k; step(1); } }, el("strong", v.label), el("span", v.sub)))),
        back(() => go("/lamp"), "Not now"));
    } else if (n <= lamp.QUIZ.length) {
      const item = lamp.QUIZ[n - 1];
      clear(box, head(n + 1), el("h2", item.q),
        el("div.lamp-choices", item.a.map(([st, label]) =>
          el("button.lamp-choice", { type: "button", "aria-pressed": String(answers[n - 1] === st), onclick: () => { answers[n - 1] = st; step(n + 1); } }, el("strong", label)))),
        back(() => step(n - 1)));
    } else {
      const style = lamp.scoreQuiz(answers);
      lamp.save({ level, style });
      const L = lamp.LEVELS[level], S = lamp.STYLES[style];
      const M = await meta();
      const first = L.path.find((id) => M[id]);
      clear(box, el("div.lamp-result",
        el("span.lamp-result-ic", icon("check")),
        el("p.lamp-step", "Your path is ready"),
        el("h2", `${L.name}, as a ${S.name}`),
        el("p", S.line),
        el("ol.lamp-how",
          el("li", el("strong", "One step a day. "), first ? `You’ll begin with ${M[first].title}, ${M[first].days} short days.` : "Each journey is a few short days."),
          el("li", el("strong", "A practice that fits you. "), "Each day ends with something to do in the way you connect with God."),
          el("li", el("strong", "Help along the way. "), "Tell Lamp how you feel any day for a word from Scripture.")),
        el("div.lamp-actions",
          first ? el("a.btn.primary.lamp-big", { href: `/devotionals/${first}/day/1` }, "Begin Day 1", icon("chev")) : null,
          el("a.btn", { href: "/lamp" }, "See my path")),
        el("button.linkish.lamp-redo", { type: "button", onclick: () => { answers.length = 0; step(0); } }, "Answer again")));
    }
    // Move focus to the new question (for screen readers and keyboards) without making a choice look picked.
    const h = box.querySelector("h2"); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
  };
  step(level && lamp.LEVELS[level] ? 1 : 0);
  return { title: "Lamp: find your path" };
}

// =====================================================================  home
async function home(view) {
  const prof = lamp.profile();
  if (!prof) {
    // Words for how you feel work without a path too (from the check-in or picked here).
    const moodBox0 = el("section.panel.lamp-moods");
    clear(view, el("div.lamp",
      el("header.lamp-intro",
        ...H1("Lamp lights your next step.", "“Thy word is a lamp unto my feet.” Whether you’re brand new or have read the Bible for years, Lamp gives you one clear step each day, in a way that fits you."),
        el("ol.lamp-how.lamp-how-intro",
          el("li", el("strong", "Answer four questions"), el("span", "Where you are with the Bible, and how you connect with God.")),
          el("li", el("strong", "Get a path that fits you"), el("span", "A few short journeys, in the right order for you.")),
          el("li", el("strong", "Take one step a day"), el("span", "A reading, a prayer and a practice. Lamp remembers where you are."))),
        el("div.lamp-actions", el("a.btn.primary.lamp-big", { href: "/lamp/start" }, "Find my path", icon("chev")),
          el("span.hint", signedIn() ? "Two minutes. Free." : "Two minutes. Free. No account needed to start."))),
      moodBox0,
      moreInLamp(false)));
    drawMoods(moodBox0, await meta(), "Not ready for a path? Tell Lamp how you are, and get a word from Scripture for today.");
    return { title: "Lamp" };
  }
  const M = await meta();
  const L = lamp.LEVELS[prof.level] || lamp.LEVELS.new, S = lamp.STYLES[prof.style] || lamp.STYLES.think;
  const next = lamp.nextStep(prof, M);
  const pathBox = el("section.panel.lamp-path");
  const moodBox = el("section.panel.lamp-moods");
  const sw = switcher(prof, () => home(view));
  sw.hidden = true;
  const chip = el("button.lamp-profile-btn", { type: "button", "aria-expanded": "false", "aria-controls": "lamp-switch", onclick: (e) => {
    sw.hidden = !sw.hidden; e.currentTarget.setAttribute("aria-expanded", String(!sw.hidden)); if (!sw.hidden) sw.querySelector("button")?.focus(); } },
    el("span.lamp-profile-label", "Your path"), el("span", L.name), el("span.lamp-dot", "·"), el("span", S.name), el("span.lamp-edit", icon("edit"), "Change"));
  sw.id = "lamp-switch";
  clear(view, el("div.lamp",
    el("header.lamp-head.photo-hero.is-short", { "data-photo": "lamp" },
      el("div.photo-hero-text", el("p.lamp-kicker", "Lamp"), el("h1", greeting())), chip),
    sw, pathBox, moodBox, moreInLamp(true)));

  // Your next step leads: the journey, the day, one button, then today's practice under it.
  const list = L.path.filter((id) => M[id]);
  const pct = next && next.id ? Math.round(100 * (next.done || 0) / (next.days || 1)) : 100;
  const practiceBox = el("div.lamp-practice");
  clear(pathBox,
    next && next.id ? el("div.lamp-next",
      el("p.lamp-step", `Your next step · journey ${next.index + 1} of ${next.of}`),
      el("h2", next.done ? `Day ${next.day}: ${M[next.id].title}` : M[next.id].title),
      el("p.hint", M[next.id].subtitle || ""),
      el("div.lamp-progress", { role: "progressbar", "aria-valuenow": String(pct), "aria-valuemin": "0", "aria-valuemax": "100", "aria-label": "Progress on this journey" }, el("span", { "data-pct": String(Math.min(100, Math.round(pct / 10) * 10)) })),
      el("p.lamp-progress-label", next.done ? `${next.done} of ${next.days} days done` : `${next.days} short days`),
      el("a.btn.primary.lamp-big", { href: `/devotionals/${next.id}/day/${next.day}` }, next.done ? `Continue with Day ${next.day}` : "Begin Day 1", icon("chev")),
      signedIn() || document.querySelector("[data-acct]") ? null : el("p.hint", "Journeys save your progress, so they need a free account. ", el("a", { href: "/signin?next=/lamp" }, "Create one or sign in"), "."))
      : !list.length ? el("div.lamp-next", el("h2", "Your path is on its way"), el("p.hint", "Your path’s journeys load when you’re online. Meanwhile, every journey is in Devotionals."),
        el("div.lamp-actions", el("a.btn.primary", { href: "/devotionals" }, "All journeys")))
      : el("div.lamp-next", el("span.lamp-result-ic", icon("check")), el("h2", "You finished your path. Well done!"),
        el("p.hint", "Choose a new path, or pick any journey you like."),
        el("div.lamp-actions", el("a.btn.primary", { href: "/lamp/start" }, "Choose a new path"), el("a.btn", { href: "/devotionals" }, "All journeys"))),
    practiceBox,
    el("details.lamp-route", { open: window.innerWidth >= 1100 ? "" : null },
      el("summary", el("span", "Your whole path"), el("span.hint", `${list.filter((id) => lamp.progressOf(id, M[id].days).finished).length} of ${list.length} journeys done`)),
      el("ol.lamp-steps", { "aria-label": "Journeys on your path" }, list.map((id, i) => {
        const pr = lamp.progressOf(id, M[id].days);
        const state = pr.finished ? "done" : next && next.id === id ? "next" : "later";
        return el("li", el("a.lamp-steptile", { href: `/devotionals/${id}`, "data-state": state },
          el("span.lamp-stepnum", pr.finished ? icon("check") : String(i + 1)), el("span.lamp-steptitle", M[id].title),
          el("span.lamp-stepmeta", pr.finished ? "Done" : state === "next" ? (pr.done ? `Now · ${pr.done}/${M[id].days} days` : "Up next") : pr.done ? `${pr.done}/${M[id].days} days` : `${M[id].days} days`)));
      }))));

  // How are you today? (several at once)
  drawMoods(moodBox, M);

  // Today's practice, shaped by how you connect
  const cur = next && next.id ? await data.json(`devotionals/${next.id}.json`).catch(() => null) : null;
  const d = cur && cur.days ? cur.days.find((x) => x.day === next.day) : null;
  const pr = lamp.practice(prof.style, d, d && d.keyVerse ? refHref(d.keyVerse.ref) : "", next && next.id ? `/devotionals/${next.id}/day/${next.day}` : "");
  if (pr) {
    clear(practiceBox, el("p.lamp-practice-kicker", icon("sparkle"), `Today’s practice for a ${S.name}`), el("h3", pr.title), el("p", pr.text),
      el("div.lamp-actions", pr.href ? el("a.btn", { href: pr.href }, pr.label || "Open") : null, pr.timer ? timerButton(pr.timer) : null));
  } else practiceBox.remove();
  return { title: "Lamp" };
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning." : h < 17 ? "Good afternoon." : "Good evening.";
}

function refHref(ref) {
  try { const r = data.parseReference(String(ref).replace("–", "-")); return r ? `/read/${r.book}/${r.chapter}${r.verse ? `#v${r.verse}` : ""}` : ""; } catch (e) { return ""; }
}

async function verseText(ref) {
  if (!data.meta()) await data.loadMeta();
  const r = data.parseReference(ref.replace("–", "-"));
  if (!r) return "";
  const t = prefs.get("translation", "kjv") || "kjv";
  const ch = await data.chapter(t, r.book, r.chapter).catch(() => data.chapter("kjv", r.book, r.chapter));
  const from = r.verse || 1, to = r.verseEnd || r.verse || from;
  return ch.filter(([v]) => v >= from && v <= to).map(([, x]) => x).join(" ");
}

function drawMoods(box, M, intro) {
  let picked = new Set(lamp.todaysMoods());
  let editing = !picked.size;
  const SHOWN = 6;
  let more = false;
  const words = el("div.lamp-words");
  const pick = el("div.lamp-pick");
  function drawPick() {
    if (!editing) {
      clear(pick, el("p.lamp-today", "Today: ", el("strong", [...picked].map((id) => lamp.moodById(id).label.toLowerCase()).join(", ")), " ",
        el("button.linkish", { type: "button", onclick: () => { editing = true; drawPick(); } }, "Change")));
      return;
    }
    const list = lamp.MOODS.filter((m, i) => more || i < SHOWN || picked.has(m.id));
    clear(pick, el("div.lamp-chips.lamp-chips-sm", { role: "group", "aria-label": "How are you feeling? Choose any." }, list.map((m) =>
      el("button.lamp-chip", { type: "button", "aria-pressed": String(picked.has(m.id)), onclick: (e) => {
        picked.has(m.id) ? picked.delete(m.id) : picked.add(m.id);
        e.currentTarget.setAttribute("aria-pressed", String(picked.has(m.id)));
        lamp.setMoods([...picked]); fill();
      } }, m.label)),
      more ? null : el("button.lamp-chip.lamp-more", { type: "button", onclick: () => { more = true; drawPick(); } }, "More…"),
      picked.size ? el("button.lamp-chip.lamp-done", { type: "button", onclick: () => { editing = false; more = false; drawPick(); } }, "Done") : null));
  }
  let talks = null;
  data.json("talks.json").then((t) => { talks = t; fill(); }).catch(() => {});
  let fillN = 0;
  async function fill() {
    const n = ++fillN;
    clear(words);
    if (!picked.size) return words.append(el("p.hint", "Pick one or several. Mixed feelings are allowed."));
    for (const id of picked) {
      const m = lamp.moodById(id);
      const text = await verseText(m.ref).catch(() => "");
      if (n !== fillN) return;
      if (!picked.has(id)) continue;
      const more = el("button.linkish.lamp-word-more", { type: "button", "aria-expanded": "false", onclick: () => {
        const open = card.classList.toggle("is-short"); more.textContent = open ? "Read all" : "Show less"; more.setAttribute("aria-expanded", String(!open)); } }, "Read all");
      const card = el("article.lamp-word.is-short",
        el("p.lamp-word-for", el("span.lamp-word-ic", icon(lamp.MOOD_ICON[id] || "sparkle")), `For ${m.label.toLowerCase()}`),
        text ? el("blockquote", "“", text, "”") : null,
        el("p.lamp-word-ref", el("a", { href: refHref(m.ref) }, m.ref), text && text.length > 110 ? more : null));
      // What to do next, as icon buttons rather than links: read the passage, start the journey, listen to a talk.
      const go2 = (href) => (e) => { e.stopPropagation(); go(href); };
      // (Always shown: what to do with this word is the point of it.)
      const acts = el("div.lamp-acts",
        el("button.lamp-act", { type: "button", onclick: go2(refHref(m.ref)) }, el("span.lamp-act-ic", icon("read")), el("span", "Read it")),
        M[m.dv] ? el("button.lamp-act", { type: "button", onclick: go2(`/devotionals/${m.dv}`) }, el("span.lamp-act-ic", icon("devo")), el("span", "Journey"), el("small", M[m.dv].title)) : null);
      const talk = talks && talkFor(talks, id);
      if (talk) acts.append(el("button.lamp-act", { type: "button", onclick: (e) => { e.stopPropagation();
        import("../miniplayer.js").then((mp) => mp.play({ src: talk.audio, title: talk.title, href: "/talks" })); } },
        el("span.lamp-act-ic", icon("talks")), el("span", "Listen"), el("small", talk.title)));
      card.append(acts);
      words.append(card);
    }
  }
  box.classList.add("has-photo");
  clear(box, el("div.card-photo", { "data-photo": "journal", "aria-hidden": "true" }), el("h2", "How are you today?"),
    intro ? el("p.hint.lamp-moods-intro", intro) : null, pick, words);
  drawPick(); fill();
}

function timerButton(secs) {
  const b = el("button", { type: "button" }, "Start a two-minute stillness");
  b.addEventListener("click", () => {
    let left = secs; b.disabled = true;
    const tick = () => { b.textContent = `Be still… ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`; if (left-- <= 0) { clearInterval(t); b.textContent = "Amen."; b.disabled = false; } };
    const t = setInterval(tick, 1000); tick();
  });
  return b;
}

// The rest of Lamp, as a quiet list under the main things.
function moreInLamp(hasPath) {
  const row = (href, ic, title, line) => el("li", el("a.lamp-row", { href }, el("span.lamp-row-ic", icon(ic)),
    el("span.lamp-row-text", el("strong", title), el("span", line)), el("span.lamp-row-go", icon("chev"))));
  return el("section.lamp-more", { "aria-label": "More in Lamp" },
    el("h2.lamp-more-title", "More in Lamp"),
    el("ul.lamp-rows",
      row("/devotionals/which-way", "compass", "Which way?", "A journey for discerning God’s call, step by step"),
      row("/lamp/circle", "people", "Wisdom circle", "Ask a few friends you trust when something isn’t clear"),
      row("/devotionals", "devo", "All journeys", "Every devotional, by topic"),
      hasPath ? row("/talks", "talks", "Talks", "Short, honest answers to listen to") : null));
}
function whichWay() {
  return el("section.panel.lamp-which",
    el("h2", "Which way?"),
    el("p", "Not sure what God is calling you to, or wondering whether a sense of calling is really from Him? Walk through it with Scripture, and ask people you trust."),
    el("div.lamp-actions", el("a.btn.primary", { href: "/devotionals/which-way" }, "Discernment journey"), el("a.btn", { href: "/lamp/circle" }, "Your wisdom circle")));
}

// =====================================================================  wisdom circle
async function circlePage(view) {
  if (!signedIn()) {
    clear(view, el("div.lamp", ...H1("Your wisdom circle", "A few friends you trust, who use Gather Bible, that you can ask when something isn’t clear."),
      el("section.panel", el("p", "The wisdom circle needs a free account, so your friends can answer you."), el("a.btn.primary", { href: "/signin?next=/lamp/circle" }, "Sign in or create an account"))));
    return { title: "Wisdom circle" };
  }
  let d, friends = [];
  try { [d, friends] = await Promise.all([api("/v1/circle"), api("/v1/friends").then((f) => f.friends || []).catch(() => [])]); }
  catch (err) {
    clear(view, el("div.lamp", ...H1("Your wisdom circle"), el("section.panel", el("p.auth-msg.error", err.code === "profile_required" ? "Open Community first to choose your name and @handle." : err.message),
      err.code === "profile_required" ? el("a.btn", { href: "/community" }, "Open Community") : null)));
    return { title: "Wisdom circle" };
  }
  const inCircle = new Set(d.circle.map((x) => x.handle));
  const toggle = (f) => async () => {
    try { await api("/v1/circle/members", { method: "POST", body: { handle: f.handle, on: !inCircle.has(f.handle) } }); go("/lamp/circle", { replace: true }); }
    catch (err) { toast(err.message); }
  };
  const text = el("textarea", { rows: 4, maxlength: 3000, placeholder: "What are you trying to discern? Give enough of the story for them to help.", "aria-label": "Your question" });
  const hasCircle = d.circle.length > 0;
  const askBox = el("section.panel.lamp-ask",
    el("h2", hasCircle ? "Ask your circle" : "Then, ask them"),
    hasCircle ? el("p.hint", `Goes privately to ${d.circle.map((x) => x.name).join(", ")}. Only they and you will see it.`)
      : el("p.hint", "Once you’ve chosen a few people, you can ask them anything you’re trying to discern. Only they will see it."),
    hasCircle ? el("form.cl-reply", { onsubmit: async (e) => {
      e.preventDefault();
      try { const r = await api("/v1/circle/asks", { method: "POST", body: { body: text.value } }); toast(`Sent to ${r.sent_to} ${r.sent_to === 1 ? "person" : "people"}`); go(`/lamp/ask/${r.id}`); }
      catch (err) { toast(err.message); }
    } }, text, el("button.primary", { type: "submit" }, "Ask")) : null);
  const whoBox = el("section.panel.lamp-who",
    el("h2", hasCircle ? `Who’s in your circle (${d.circle.length} of ${d.max})` : "First, choose your circle"),
    el("p.hint", "Choose two to five friends who know God, know Scripture and know you. Only friends on Gather Bible can be in your circle."),
    friends.length ? el("div.lamp-who-list", friends.map((f) => el("div.cm-person", el("strong", f.name), " ", el("span.cm-handle", "@" + f.handle),
      el("div.cm-person-actions", el(inCircle.has(f.handle) ? "button.small.is-in" : "button.small", { type: "button", "aria-pressed": String(inCircle.has(f.handle)), onclick: toggle(f) },
        inCircle.has(f.handle) ? [icon("check"), "In your circle"] : [icon("plus"), "Add"])))))
      : el("div.lamp-empty", el("p", "You don’t have any friends on Gather Bible yet. Add the people you trust in Community first, then come back here."),
        el("a.btn.primary", { href: "/community?tab=people" }, "Find friends")),
    friends.length ? el("p.hint", el("a", { href: "/community?tab=people" }, "Find more friends")) : null,
    d.in_circles_of.length ? el("p.hint", "You’re in the circle of: ", d.in_circles_of.map((x) => x.name).join(", ")) : null);
  clear(view, el("div.lamp", el("p.lamp-crumb", el("a", { href: "/lamp" }, icon("back"), "Lamp")),
    ...H1("Your wisdom circle", "A few friends you trust, to ask when something isn’t clear. “In the multitude of counsellors there is safety.” Proverbs 11:14"),
    ...(hasCircle ? [askBox] : [whoBox, askBox]),
    d.asked_me.length ? el("section.panel", el("h2", "Friends asking you"),
      el("ul.lamp-asks", d.asked_me.map((a) => el("li", el("a", { href: `/lamp/ask/${a.id}` }, el("strong", a.from.name), ": ", a.body.slice(0, 120), a.body.length > 120 ? "…" : ""),
        el("span.hint", a.closed ? " · closed" : a.answered ? " · you answered" : " · waiting for you"))))) : null,
    d.asks.length ? el("section.panel", el("h2", "Your questions"),
      el("ul.lamp-asks", d.asks.map((a) => el("li", el("a", { href: `/lamp/ask/${a.id}` }, a.body.slice(0, 140), a.body.length > 140 ? "…" : ""),
        el("span.hint", ` · ${a.replies} ${a.replies === 1 ? "answer" : "answers"}${a.closed ? " · closed" : ""}`))))) : null,
    hasCircle ? whoBox : null));
  return { title: "Wisdom circle" };
}

async function askPage(view, id) {
  let a;
  try { a = await api(`/v1/circle/asks/${id}`); } catch (err) { clear(view, el("div.lamp", el("p.auth-msg.error", err.message))); return { title: "Wisdom circle" }; }
  const text = el("textarea", { rows: 3, maxlength: 3000, placeholder: a.mine ? "Add more, or respond to an answer" : "Share what you see. Scripture, questions and honest counsel are all welcome.", "aria-label": "Your answer" });
  const outcome = el("textarea", { rows: 2, maxlength: 2000, placeholder: "What did you decide? (optional, they’ll be glad to know)", "aria-label": "What you decided" });
  clear(view, el("div.lamp", el("p.lamp-crumb", el("a", { href: "/lamp/circle" }, icon("back"), "Your wisdom circle")),
    el("section.panel.lamp-question", el("p.hint", a.mine ? "You asked" : `${a.from.name} asked`, " · ", new Date(a.created_at).toLocaleDateString(), a.to.length ? ` · sent to ${a.to.map((x) => x.name).join(", ")}` : ""),
      el("p.cl-body", a.body), a.closed ? el("p.cl-answer", el("strong", "Closed"), a.outcome ? `: ${a.outcome}` : "") : null),
    el("section.panel", el("h2", a.replies.length ? "Counsel" : "No answers yet"),
      el("ul.cl-comments", a.replies.map((r) => el("li", el("strong", r.by.name), " ", el("span.hint", new Date(r.at).toLocaleDateString()), el("p", r.body)))),
      a.closed ? null : el("form.cl-reply", { onsubmit: async (e) => {
        e.preventDefault();
        try { await api(`/v1/circle/asks/${a.id}/replies`, { method: "POST", body: { body: text.value } }); go(location.pathname, { replace: true }); } catch (err) { toast(err.message); }
      } }, text, el("button.primary", { type: "submit" }, a.mine ? "Add" : "Send counsel"))),
    a.mine && !a.closed ? el("section.panel", el("h2", "Close this question"), el("p.hint", "When you’ve decided, close it. Your circle will see what you decided, if you share it."),
      el("form.cl-reply", { onsubmit: async (e) => {
        e.preventDefault();
        try { await api(`/v1/circle/asks/${a.id}/close`, { method: "POST", body: { outcome: outcome.value } }); toast("Closed. Thank God for wise friends!"); go(location.pathname, { replace: true }); } catch (err) { toast(err.message); }
      } }, outcome, el("button", { type: "submit" }, "Close question"))) : null));
  return { title: "Wisdom circle" };
}

// Change where you are or how you connect in one tap, without the questions.
function switcher(prof, redraw) {
  const row = (label, items, key, sub) => el("div.lamp-switch-row", el("span.lamp-switch-label", label),
    el("div.lamp-chips", Object.entries(items).map(([id, x]) => el("button.lamp-chip", { type: "button", "aria-pressed": String(prof[key] === id),
      title: sub ? sub(x) : null,
      onclick: () => { if (prof[key] === id) return; lamp.save({ [key]: id }); toast(`Your path: ${x.name}`); redraw(); } }, x.name))));
  const box = el("section.panel.lamp-switch", { "aria-label": "Change your path" },
    el("h2", "Change your path"),
    el("p.hint", "Your progress on every journey is kept, whatever you choose."),
    row("Where you are with the Bible", lamp.LEVELS, "level", (x) => x.sub), row("How you connect with God", lamp.STYLES, "style", (x) => x.line),
    el("div.lamp-actions",
      el("button.primary", { type: "button", onclick: () => { box.hidden = true; const b = document.querySelector(".lamp-profile-btn"); if (b) { b.setAttribute("aria-expanded", "false"); b.focus(); } } }, "Done"),
      el("a.linkish", { href: "/lamp/start" }, "Answer the questions again")));
  return box;
}

// A talk for a mood: one that fits the mood and, if possible, the topic that mood is about,
// changing each day so it isn't always the same one.
export const MOOD_CATS = { anxious: "peace", sad: "grief", tired: "peace", lonely: "identity", discouraged: "identity", unsure: "purpose",
  guilty: "grace", angry: "love", tempted: "habits", grateful: "grace", joyful: "church", hopeful: "hope" };
export function talkFor(talks, mood) {
  const eps = talks.episodes.filter((e) => (e.moods || []).includes(mood));
  if (!eps.length) return null;
  const cat = MOOD_CATS[mood];
  const best = eps.filter((e) => (e.cats || []).includes(cat));
  const pool = best.length ? best : eps;
  return pool[Math.floor(Date.now() / 86400000) % pool.length];
}
