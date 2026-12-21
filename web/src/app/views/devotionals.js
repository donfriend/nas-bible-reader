// Devotionals: a hub, and "The Turn", a 31-day guided journey through Proverbs written by
// Nathan (Friend Family Ministries). The words come from data/devotionals/the-turn.json; the
// chapter itself is read from this site's own KJV text. Reading is free for everyone; saving
// progress and what you write needs an account (it syncs as the "devotionals" collection).
import { signedIn } from "../account.js";
import { el, clear, toast } from "../util.js";
import * as data from "../data.js";
import * as store from "../store.js";
import { countReadingDay, refLink } from "../common.js";
import { Listener } from "../everyday.js";
import { shareRow, journeyText, progressText, dayText } from "../devoshare.js";

const DV = "the-turn", BASE = "/devotionals/the-turn", PROVERBS = 20;
const load = () => data.json(`devotionals/${DV}.json`);

// The guided steps of a day. Today's verse and Jesus' words sit above the steps, always in view.
const STEPS = [
  ["pray1", "Begin with prayer", "Pray"],
  ["read", "Read the chapter", "Read"],
  ["reflect", "Reflection", "Reflect"],
  ["write", "Think and write", "Write"],
  ["turn", "Today’s turn", "Turn"],
  ["pray2", "Pray", "Pray"],
];

export async function render(view, p, id, alive) {
  const t = await load();
  if (!alive()) return {};
  if (p.page === "hub") return hub(view, t);
  if (p.page === "turn") return overview(view, t);
  if (p.page === "begin") return prose(view, t, t.introduction, { href: `${BASE}/day/1`, label: "Begin Day 1 ›" });
  if (p.page === "end") return prose(view, t, t.closing, { href: BASE, label: "Back to The Turn" });
  return day(view, t, p.day, p.q);
}

// ---------------------------------------------------------------- progress
function progress(t) {
  const rows = store.devoDays(DV);
  const done = new Set(rows.filter((r) => r.done).map((r) => r.day));
  const next = t.days.find((d) => !done.has(d.day));
  return { done, count: done.size, total: t.days.length, next: next ? next.day : null };
}
function bar(pr, label = true) {
  return el("div.turn-progress",
    el("progress", { max: pr.total, value: pr.count, "aria-label": `${pr.count} of ${pr.total} days complete` }, `${pr.count}/${pr.total}`),
    label ? el("p.hint", pr.count === pr.total ? `All ${pr.total} days complete. Well done.` : `${pr.count} of ${pr.total} days complete`) : null);
}
const nextPath = () => encodeURIComponent(location.pathname + location.search);
const joinNote = (what) => el("p.turn-join", el("a", { href: `/signup?next=${nextPath()}` }, "Create a free account"), ` to save ${what}. `,
  el("a", { href: `/signin?next=${nextPath()}` }, "Sign in"));
function partOf(t, n) {
  let name = "";
  for (const [from, label] of Object.entries(t.parts)) if (n >= +from) name = label;
  return name;
}
function ref(text) {
  const r = data.parseReference(text);
  return r && r.verse ? refLink(text, r.book, r.chapter, r.verse, r.verseEnd) : text;
}
function verseCard(kind, label, v) {
  return el(`figure.turn-card.${kind}`,
    el("figcaption", label),
    el("blockquote", el("p", `“${v.text}”`)),
    el("p.turn-ref", ref(v.ref)));
}

// ---------------------------------------------------------------- hub
function hub(view, t) {
  const pr = progress(t);
  const started = pr.count > 0;
  const go1 = pr.next ? `${BASE}/day/${pr.next}` : BASE;
  clear(view, el("section.devos",
    el("header.devos-head",
      el("h1", "Devotionals"),
      el("p.hint", "Guided journeys and daily readings to keep you in the Word.")),
    el("div.devos-grid",
      el("article.panel.devos-card.featured",
        el("p.devo-kicker", t.tagline),
        el("h2", el("a", { href: BASE }, t.title)),
        el("p.devos-sub", t.subtitle),
        el("p", t.lede),
        started ? bar(pr) : null,
        el("p.devos-actions",
          el("a.btn.primary", { href: started ? go1 : `${BASE}/begin` }, !started ? "Begin the journey" : pr.next ? `Continue: Day ${pr.next}` : "Read the closing"),
          el("a.btn", { href: BASE }, "All 31 days")),
        shareRow(() => journeyText(t), "Share this devotional"),
        el("p.hint.devos-by", "By ", t.author)),
      el("article.panel.devos-card",
        el("p.devo-kicker", "Every morning and evening"),
        el("h2", el("a", { href: "/devotional" }, "Spurgeon’s Morning and Evening")),
        el("p", "Charles Spurgeon’s classic: a short reading to begin and end each day, with the day’s verse."),
        el("p.devos-actions", el("a.btn.primary", { href: "/devotional" }, "Read today’s"), el("a.btn", { href: "/devotional#evening" }, "Tonight’s reading"))))));
  return { title: "Devotionals" };
}

// ---------------------------------------------------------------- The Turn: overview
function overview(view, t) {
  const pr = progress(t), me = signedIn();
  const days = [];
  for (const [from, label] of Object.entries(t.parts)) {
    const keys = Object.keys(t.parts).map(Number), i = keys.indexOf(+from), to = i + 1 < keys.length ? keys[i + 1] - 1 : t.days.length;
    days.push(el("h2.turn-part", label));
    days.push(el("ol.turn-days", { start: from }, t.days.filter((d) => d.day >= +from && d.day <= to).map((d) =>
      el("li", { class: pr.done.has(d.day) ? "is-done" : pr.next === d.day && pr.count ? "is-next" : null },
        el("a", { href: `${BASE}/day/${d.day}` },
          el("span.turn-num", { "aria-hidden": "true" }, pr.done.has(d.day) ? "✓" : String(d.day)),
          el("span.turn-dtext", el("strong", d.title), el("span", d.theme)),
          el("span.turn-ch", `Proverbs ${d.chapter}`))))));
  }
  clear(view, el("section.turn",
    el("p.turn-crumbs", el("a", { href: "/devotionals" }, "← Devotionals")),
    el("header.turn-hero",
      el("p.devo-kicker", t.tagline),
      el("h1", t.title),
      el("p.turn-sub", t.subtitle),
      el("p.turn-lede", t.lede),
      el("p.hint", t.source),
      me ? bar(pr) : null,
      el("p.devos-actions",
        el("a.btn.primary", { href: pr.count ? (pr.next ? `${BASE}/day/${pr.next}` : `${BASE}/end`) : `${BASE}/begin` },
          !pr.count ? "Begin here" : pr.next ? `Continue: Day ${pr.next}` : "Read the closing"),
        el("a.btn", { href: `${BASE}/begin` }, t.introduction.title)),
      shareRow(() => journeyText(t), "Share this devotional"),
      me && pr.count ? el("div.devo-share-progress", el("span.hint", "Your progress"), shareRow(() => progressText(t, progress(t).count), "Share my progress")) : null,
      me ? null : joinNote("your progress and notes")),
    el("section.panel.turn-why",
      el("h2", "Why this journey"),
      el("p", t.why.intro), el("p", t.why.call),
      el("dl.turn-pillars", t.why.pillars.map(([h, d]) => el("div", el("dt", h), el("dd", d))))),
    el("section.turn-list", days),
    el("p.turn-closing-link", el("a.btn", { href: `${BASE}/end` }, `After Day 31: ${t.closing.title}`)),
    el("p.hint.turn-credit", "Scripture quotations are from the King James Version.")));
  return { title: t.title };
}

// ---------------------------------------------------------------- introduction and closing
function prose(view, t, part, next) {
  clear(view, el("section.turn.turn-prose",
    el("p.turn-crumbs", el("a", { href: BASE }, `← ${t.title}`)),
    el("article.panel.turn-essay",
      el("p.devo-kicker", t.title),
      el("h1", part.title),
      part.paragraphs.map((x) => el("p", x)),
      el("p.hint", "— ", t.author)),
    el("p.devos-actions.center", el("a.btn.primary", { href: next.href }, next.label))));
  return { title: `${part.title} · ${t.title}` };
}

// ---------------------------------------------------------------- a day
// A day with a recorded narration gets a "Listen" button that opens a plain audio player.
function narration(d) {
  const player = el("audio", { controls: true, preload: "none", src: d.audio, "aria-label": `Narration of Day ${d.day}` });
  const wrap = el("div.turn-audio-player", { hidden: true }, player, d.audioNote ? el("p.hint", d.audioNote) : null);
  const btn = el("button.primary.turn-audio-btn", { type: "button", "aria-expanded": "false", onclick: () => {
    wrap.hidden = false; btn.setAttribute("aria-expanded", "true"); btn.hidden = true;
    player.play().catch(() => {});
  } }, "▶ Listen to today’s devotional");
  return el("section.panel.turn-audio", { "aria-label": "Listen" }, btn, wrap);
}

function day(view, t, n, q) {
  const d = t.days.find((x) => x.day === n);
  if (!d) {
    clear(view, el("section.panel", el("h1", "Day not found"), el("p", el("a", { href: BASE }, "All 31 days"))));
    return { title: "Not found" };
  }
  const me = signedIn();
  let rec = store.devoDay(DV, n) || {};
  const save = (fields) => { if (!me) return null; rec = store.saveDevoDay(DV, n, fields); return rec; };
  const fromQ = +(q.get("step") || 0);
  let step = fromQ >= 1 && fromQ <= STEPS.length ? fromQ : Math.min(rec.step || 1, STEPS.length);
  let listener = null;

  const stepper = el("ol.turn-stepper", { "aria-label": "Steps for today" }, STEPS.map(([key, long, short], i) =>
    el("li", el("button", { type: "button", "data-step": i + 1 }, el("span.turn-snum", String(i + 1)), el("span.turn-slong", long), el("span.turn-sshort", short)))));
  const body = el("div.turn-step", { role: "region", "aria-live": "polite" });
  const back = el("button", { type: "button", onclick: () => show(step - 1) }, "‹ Back");
  const next = el("button.primary", { type: "button", onclick: () => show(step + 1) }, "Next ›");
  const complete = me
    ? el("button.primary.turn-complete", { type: "button", onclick: () => markDone(!rec.done) })
    : joinNote("your progress");
  const shareDone = el("div.devo-share-done", { hidden: true },
    el("span.hint", "Nice work. Want to tell someone?"), shareRow(() => dayText(t, d, true), "Share my progress"));
  const paintComplete = () => {
    if (!me) return;
    shareDone.hidden = !rec.done;
    complete.textContent = rec.done ? "✓ Day complete" : "Mark day complete";
    complete.classList.toggle("is-done", !!rec.done);
    complete.setAttribute("aria-pressed", String(!!rec.done));
  };
  function markDone(on) {
    save({ done: on });
    paintComplete(); paintDots();
    if (on) {
      countReadingDay("devotional");
      toast(n < t.days.length ? `Day ${n} complete. Day ${n + 1} is ready when you are.` : "All 31 days complete. Well done.");
    }
  }

  const dots = el("ol.turn-dots", { "aria-label": "The 31 days" });
  function paintDots() {
    const p2 = progress(t);
    clear(dots, t.days.map((x) => el("li", el("a", {
      href: `${BASE}/day/${x.day}`, "aria-label": `Day ${x.day}${p2.done.has(x.day) ? ", complete" : ""}`,
      class: [p2.done.has(x.day) ? "done" : "", x.day === n ? "here" : ""].join(" ").trim() || null,
      "aria-current": x.day === n ? "page" : null, title: `Day ${x.day}: ${x.title}`,
    }))));
    count.textContent = `${p2.count} of ${p2.total} days complete`;
  }
  const count = el("span.hint");

  function writeBox(field, label, placeholder) {
    const box = el("textarea", { rows: 6, maxlength: store.MAX_NOTE, placeholder, disabled: !me, "aria-label": label });
    box.value = rec[field] || "";
    const saved = el("span.hint.turn-saved", { "aria-live": "polite" });
    let timer = null;
    box.addEventListener("input", () => {
      clearTimeout(timer); saved.textContent = "";
      timer = setTimeout(() => { save({ [field]: box.value }); saved.textContent = "Saved"; }, 600);
    });
    box.addEventListener("blur", () => { if (timer) { clearTimeout(timer); timer = null; save({ [field]: box.value }); saved.textContent = "Saved"; } });
    return el("div.turn-write", box, me ? saved : joinNote("what you write"));
  }

  async function readStep(box) {
    const listen = el("button.turn-listen", { type: "button", hidden: true, "aria-pressed": "false" }, "▶ Listen");
    const verses = el("div.verses.turn-verses", el("p.hint", "Loading Proverbs ", String(d.chapter), "…"));
    box.append(el("div.turn-readbar", el("h2", `Proverbs ${d.chapter}`), listen), verses);
    const ch = await data.chapter("kjv", PROVERBS, d.chapter);
    if (!box.isConnected) return;
    if (!ch.length) { clear(verses, el("p", "This chapter couldn’t be loaded. ", el("a", { href: `/read/${PROVERBS}/${d.chapter}` }, "Read it in the reader"), ".")); return; }
    const nodes = ch.map(([v, text]) => el("span.verse", { dataset: { v: String(v) }, id: `pv${v}` }, el("sup.vn", String(v)), el("span.vtext", text), " "));
    clear(verses, nodes);
    const recorded = { book: PROVERBS, chapter: d.chapter };
    if (Listener.available(recorded)) {
      listener = new Listener(nodes, (node) => node.querySelector(".vtext").textContent.trim(), listen, null, recorded);
      listen.hidden = false;
    }
  }

  function fill(box) {
    const key = STEPS[step - 1][0];
    box.append(el("h2.turn-stitle", el("span", `Step ${step} of ${STEPS.length}`), STEPS[step - 1][1]));
    if (key === "pray1") {
      box.append(el("p.turn-prayer", t.openingPrayer));
    } else if (key === "read") {
      readStep(box);
    } else if (key === "reflect") {
      box.append(el("div.turn-reflection", d.reflection.map((x) => el("p", x))), el("p.hint", "— ", t.author));
    } else if (key === "write") {
      box.append(el("p.turn-question", d.question), writeBox("journal", "Your thoughts", "Write what God is showing you…"));
    } else if (key === "turn") {
      const did = el("input", { type: "checkbox", disabled: !me, onchange: () => save({ did: did.checked }) });
      did.checked = !!rec.did;
      box.append(el("p.turn-the-turn", d.turn), el("p.turn-todo", d.todo),
        writeBox("turn_note", "Your turn", "What will you do today?"),
        el("label.check.turn-did", did, " I did today’s turn"));
    } else if (key === "pray2") {
      box.append(el("p.turn-prayer", d.prayer), el("p.turn-finish", complete), shareDone,
        n < t.days.length ? el("p.devos-actions.center", el("a.btn", { href: `${BASE}/day/${n + 1}` }, `Next: Day ${n + 1}, ${t.days[n].title} ›`))
          : el("p.devos-actions.center", el("a.btn", { href: `${BASE}/end` }, `Read the closing: ${t.closing.title} ›`)));
    }
  }

  function show(s, first) {
    s = Math.max(1, Math.min(STEPS.length, s));
    if (listener) { listener.stop(); listener = null; }
    step = s;
    stepper.querySelectorAll("button").forEach((b) => {
      const k = +b.dataset.step;
      if (k === step) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
      b.classList.toggle("seen", k < step || k <= (rec.step || 0));
    });
    clear(body); fill(body);
    back.disabled = step === 1;
    next.hidden = step === STEPS.length;
    const url = new URL(location.href); url.searchParams.set("step", String(step));
    history.replaceState(history.state, "", url.pathname + url.search);
    if (me && step > (rec.step || 0)) save({ step });
    if (!first) body.scrollIntoView({ block: "start", behavior: "smooth" });
  }
  stepper.addEventListener("click", (e) => { const b = e.target.closest("button[data-step]"); if (b) show(+b.dataset.step); });

  const narr = d.audio ? narration(d) : null;
  clear(view, el("section.turn.turn-day",
    el("p.turn-crumbs", el("a", { href: "/devotionals" }, "Devotionals"), " / ", el("a", { href: BASE }, t.title)),
    el("header.turn-dayhead",
      el("p.devo-kicker", `Day ${n} of ${t.days.length} · ${partOf(t, n)}`),
      el("h1", d.title),
      el("p.turn-theme", d.theme),
      el("div.turn-track", dots, count)),
    el("div.turn-cards", verseCard("key", "Today’s verse", d.keyVerse), verseCard("jesus", "The words of Jesus", d.jesus)),
    narr,
    el("div.panel.turn-guide", stepper, body, el("div.turn-stepnav", back, next)),
    el("nav.turn-daynav", { "aria-label": "Other days" },
      n > 1 ? el("a.btn", { href: `${BASE}/day/${n - 1}`, rel: "prev" }, `‹ Day ${n - 1}`) : el("a.btn", { href: `${BASE}/begin` }, `‹ ${t.introduction.title}`),
      el("a.btn", { href: BASE }, "All days"),
      n < t.days.length ? el("a.btn", { href: `${BASE}/day/${n + 1}`, rel: "next" }, `Day ${n + 1} ›`) : el("a.btn", { href: `${BASE}/end` }, `${t.closing.title} ›`)),
    shareRow(() => dayText(t, d, !!rec.done), "Share this day"),
    el("p.hint.turn-credit", "Scripture quotations are from the King James Version.")));
  paintDots(); paintComplete(); show(step, true);
  return { title: `Day ${n}: ${d.title} · ${t.title}`, cleanup() { if (listener) listener.stop(); if (narr) narr.querySelector("audio").pause(); } };
}
