// "For you": things mixed into the Community feed as people scroll, chosen from how they use the app
// (books they read, talks they play, studies they open, Lamp check-ins, plans they follow) plus
// popular posts, friends' prayer requests and people they may know from the server.
// Nothing about their reading leaves the device; the choosing happens here.
import { el, clear, icon, toast, prefs, todayISO } from "./util.js";
import * as data from "./data.js";
import * as store from "./store.js";
import { api } from "./account.js";
import { avatar } from "./avatar.js";
import { weights, top } from "./interests.js";

const MOOD_PLAN = { anxious: "anxiety-7", sad: "grief-10", tired: "rest-7", lonely: "hope-10", discouraged: "hope-10", unsure: "prayer-14",
  guilty: "forgiveness-7", angry: "forgiveness-7", tempted: "fruit-spirit-9", grateful: "gratitude-7", joyful: "gratitude-7", hopeful: "identity-10" };
const BOOK_PLAN = { 1: "genesis-50", 19: "psalms-30", 20: "proverbs-31", 23: "isaiah-33", 41: "mark-16", 42: "luke-24", 43: "john-21", 44: "acts-28", 45: "romans-16" };
const PRAYER_PROMPTS = [
  ["Pray for your church", "Take a minute to pray for your pastor and the people you worship with this week."],
  ["Pray for someone far away", "Think of a friend or family member you haven't seen in a while, and pray for them by name."],
  ["Thank God for three things", "Before you scroll on, name three good things from today and thank God for them."],
  ["Pray for your neighbours", "Ask God to bless the people who live closest to you, and to show you one way to help."],
  ["Bring a worry to God", "What's weighing on you right now? Hand it to God in a sentence or two. He cares for you."],
  ["Pray for the hurting", "Pray for someone you know who is sick, grieving or struggling today."],
  ["Pray for your family", "Pray for each person in your home by name, and for peace between you."],
];

// A small, steady shuffle: the same person sees the same order all day, a fresh one tomorrow.
function rng(seed) { let s = 0; for (const ch of seed) s = (s * 31 + ch.charCodeAt(0)) >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

export async function create({ postCard, refresh, lampCard, shownIds = new Set() }) {
  const today = todayISO(), rand = rng(today + (prefs.get("interests", "").length));
  const w = weights();
  const lamp = await import("./path.js").catch(() => null);
  const moods = lamp ? lamp.todaysMoods() : [];
  const moodW = (ms) => (ms || []).reduce((n, m) => n + (w["mood:" + m] || 0) + (moods.includes(m) ? 3 : 0), 0);
  const pool = [];
  const add = (kind, weight, build) => pool.push({ kind, weight: Math.max(0.1, weight), build });

  // --- from the server: popular posts, friends' prayer requests, people you may know ---
  let ex = { popular: [], prayers: [], people: [] };
  try { ex = await api("/v1/feed/extras"); } catch (e) { /* the feed still works without them */ }
  ex.prayers.forEach((p) => add("prayer", 6, () => shownIds.has(p.id) ? null : (shownIds.add(p.id), labelled("Your friend asked for prayer", "pray", postCard(p, refresh)))));
  ex.popular.forEach((p, i) => add("popular", 4 - i * 0.3, () => shownIds.has(p.id) ? null : (shownIds.add(p.id), labelled("Popular in Gather Bible", "sparkle", postCard(p, refresh)))));
  if (ex.people.length) add("people", 3, () => peopleCard(ex.people));

  // --- your plans: today's reading, and a plan that fits ---
  let plans = null;
  try { const pm = await import("./plans.js"); await pm.load(); plans = pm; } catch (e) { /* offline */ }
  if (plans) {
    for (const p of plans.catalog().plans) {
      const st = store.planState(p.id); if (!st) continue;
      const s = plans.status(p.id, st.start_date, st.days_done, today);
      if (s.finished || !s.next_day) continue;
      const day = plans.schedule(p.id)[s.next_day - 1];
      add("plan-today", 8, () => card("Your reading plan", "plans", el("h3", p.title),
        el("p", plans.dayTitle(p.id, s.next_day) ? el("strong", plans.dayTitle(p.id, s.next_day) + " · ") : null, `Day ${s.next_day}: ${plans.describe(day)}`),
        el("a.btn.small", { href: `/plans/${p.id}#today` }, icon("read"), " Read today's")));
    }
    const ideas = new Map();
    moods.forEach((m) => MOOD_PLAN[m] && ideas.set(MOOD_PLAN[m], 4));
    top("mood", 3).forEach(([m, x]) => MOOD_PLAN[m] && ideas.set(MOOD_PLAN[m], (ideas.get(MOOD_PLAN[m]) || 0) + x));
    top("book", 4).forEach(([b, x]) => BOOK_PLAN[b] && ideas.set(BOOK_PLAN[b], (ideas.get(BOOK_PLAN[b]) || 0) + x));
    const m = +today.slice(5, 7);
    ideas.set(m === 12 ? "advent-25" : m === 1 ? "new-year-7" : m <= 4 && m >= 2 ? "lent-40" : "start-here", 1.5);
    ideas.set("life-of-jesus-40", 1);
    [...ideas].filter(([id]) => plans.plan(id) && !store.planState(id)).sort((a, b) => b[1] - a[1]).slice(0, 3).forEach(([id, x]) => {
      const p = plans.plan(id);
      add("plan-idea", 1.5 + x, () => card("A reading plan for you", "plans", el("h3", p.title), el("p.cm-mix-sub", `${p.days.length} days · about ${p.minutes} min a day`), el("p", p.desc),
        el("a.btn.small", { href: `/plans/${p.id}` }, "Take a look")));
    });
  }

  // --- talks you'd like ---
  try {
    const t = await data.json("talks.json");
    const scored = t.episodes.filter((e) => e.audio).map((e) => [e, (w["show:" + e.show] || 0) + (e.cats || []).reduce((n, c) => n + (w["cat:" + c] || 0), 0) + moodW(e.moods) + rand() * 1.5]);
    scored.sort((a, b) => b[1] - a[1]).slice(0, 4).forEach(([e, x]) => add("talk", 2 + Math.min(4, x), () => talkCard(t, e)));
  } catch (e) { /* offline */ }

  // --- a Bible study ---
  try {
    const lib = await data.json("studies.json");
    const aud = top("audience", 1)[0];
    const fresh = lib.studies.filter((s) => !w["study:" + s.id]);
    const pick = (aud && fresh.find((s) => s.audience === aud[0])) || fresh[Math.floor(rand() * fresh.length)];
    if (pick) add("study", 2.5 + (aud ? 1.5 : 0), () => card("A Bible study", "study", el("h3", pick.title), el("p", pick.about), el("a.btn.small", { href: `/studies/${pick.id}` }, "Open the study")));
  } catch (e) { /* offline */ }

  // --- verses: one for how you're feeling, and some from books you've been reading ---
  if (lamp) moods.slice(0, 2).forEach((id) => { const m = lamp.moodById(id); if (m) add("verse", 4, () => verseCard(`For when you're ${m.label.toLowerCase()}`, m.ref)); });
  try {
    const list = await data.votd(), fav = new Set(top("book", 5).map(([b]) => +b));
    const mine = list.filter((x) => fav.has(x[1]));
    const pickFrom = mine.length ? mine : list;
    for (let i = 0; i < 3; i++) { const v = pickFrom[Math.floor(rand() * pickFrom.length)]; add("verse", mine.length ? 3 : 2, () => verseCard(mine.length ? `From ${data.bookName(v[1])}` : "A verse for today", v[0], v)); }
  } catch (e) { /* offline */ }

  // --- a little fun, and a nudge to pray ---
  try {
    const tq = await data.json("trivia.json");
    const easy = tq.questions.filter((q) => q.level === "easy" || rand() < 0.4);
    for (let i = 0; i < 3; i++) { const q = easy[Math.floor(rand() * easy.length)]; add("trivia", 2.5, () => triviaCard(q, rand)); }
  } catch (e) { /* offline */ }
  for (let i = 0; i < 2; i++) { const [h, b] = PRAYER_PROMPTS[Math.floor(rand() * PRAYER_PROMPTS.length)]; add("pray", 1.5, () => card("A moment to pray", "pray", el("h3", h), el("p", b), el("a.btn.small", { href: "/prayer" }, "Open my prayer list"))); }
  if (lampCard) add("lamp", 2, lampCard);

  // Draw by weight, never the same kind twice in a row, and each thing only once.
  let last = "";
  const seen = new Set();
  return async function next() {
    const options = pool.filter((x) => !seen.has(x) && x.kind !== last);
    if (!options.length) return null;
    // Things for today (your plan, a friend's prayer request) come first.
    const urgent = options.find((x) => x.kind === "plan-today" || (x.kind === "prayer" && !last));
    let pick = urgent;
    if (!pick) { const total = options.reduce((n, x) => n + x.weight, 0); let r = rand() * total; pick = options.find((x) => (r -= x.weight) <= 0) || options[0]; }
    seen.add(pick); last = pick.kind;
    try { return (await pick.build()) || next(); } catch (e) { return next(); }
  };
}

function card(kicker, ic, ...body) {
  return el("section.panel.cm-mix", el("p.cm-mix-kicker", icon(ic), " ", kicker), body);
}
function labelled(text, ic, node) {
  return el("div.cm-mix-wrap", el("p.cm-mix-label", icon(ic), " ", text), node);
}

async function verseCard(kicker, label, row) {
  let b, c, v, v2;
  if (row) [, b, c, v, v2] = row;
  else { const r = data.parseReference(label.replace(/[–—]/g, "-")); if (!r) return null; b = r.book; c = r.chapter; v = r.verse || 1; v2 = r.verseEnd || v; }
  const code = prefs.get("translation", "web");
  const vs = await data.verses(data.meta().translations[code] && !data.isLicensed(code) ? code : "web", b, c, v, v2 || v);
  if (!vs.length) return null;
  return el("section.panel.cm-mix.cm-mix-verse", el("p.cm-mix-kicker", icon("sparkle"), " ", kicker),
    el("p.cm-mix-quote", `“${vs.map((x) => x[1]).join(" ").trim().replace(/^[“"‘]+|[”"’]+$/g, "")}”`),
    el("p.cm-mix-ref", el("a", { href: `/read/${b}/${c}#v${v}${v2 > v ? "-" + v2 : ""}` }, data.formatRef(b, c, v, v2 > v ? v2 : undefined))));
}

function talkCard(t, e) {
  const show = t.shows[e.show] || { title: "Talks" };
  const mins = Math.max(1, Math.round((e.seconds || 60) / 60));
  return card(show.title, "talks", el("h3", e.title), el("p.cm-mix-sub", `${e.ref ? e.ref + " · " : ""}${mins} min`),
    el("button.btn.small", { type: "button", onclick: () => import("./miniplayer.js").then((mp) => mp.play({ src: e.audio, title: `${show.title}: ${e.title}`, href: `/talks#${e.id}` })) }, icon("play"), " Listen"));
}

function triviaCard(q, rand) {
  const opts = [q.answer, ...q.wrong].map((x) => [x, rand()]).sort((a, b) => a[1] - b[1]).map((x) => x[0]);
  const why = el("p.cm-mix-why", { hidden: true }, q.why, " ", el("span.cm-mix-sub", q.ref));
  const box = el("div.cm-trivia", opts.map((o) => el("button.btn.small", { type: "button", onclick: (ev) => {
    box.querySelectorAll("button").forEach((b) => { b.disabled = true; if (b.textContent === q.answer) b.classList.add("is-right"); });
    if (o !== q.answer) ev.currentTarget.classList.add("is-wrong");
    toast(o === q.answer ? "That's right!" : `It was ${q.answer}`); why.hidden = false;
  } }, o)));
  return card("Bible trivia", "question", el("h3", q.q), box, why);
}

function peopleCard(people) {
  return card("People you may know", "people", el("div.cm-mix-people", people.slice(0, 4).map((u) => {
    const add = el("button.btn.small", { type: "button", onclick: async () => {
      add.disabled = true;
      try { await api("/v1/friends/request", { method: "POST", body: { handle: u.handle } }); clear(add, "Request sent"); }
      catch (e) { toast(e.message); add.disabled = false; }
    } }, "Add friend");
    return el("div.cm-mix-person", el("a", { href: `/u/${u.handle}` }, avatar(u)),
      el("div", el("a", { href: `/u/${u.handle}` }, el("strong", u.name)), el("p.cm-mix-sub", `${u.mutual} mutual friend${u.mutual === 1 ? "" : "s"}`)), add);
  })));
}
