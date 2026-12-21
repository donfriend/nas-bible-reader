// Devotionals: a hub, and guided journeys written by Nathan (Friend Family Ministries): "The Turn",
// 31 days in Proverbs, and "Overcoming Anxiety", 7 days. The words come from
// data/devotionals/<id>.json; each day's reading comes from this site's own KJV text. Reading is free for everyone; saving
// progress and what you write needs an account (it syncs as the "devotionals" collection).
import { signedIn } from "../account.js";
import { el, clear, toast } from "../util.js";
import * as data from "../data.js";
import * as store from "../store.js";
import { countReadingDay, refLink } from "../common.js";
import { Listener } from "../everyday.js";
import { shareRow, shareButton, journeyText, progressText, dayText, dailyText, SITE } from "../devoshare.js";
import { groupLibrary, filterLibrary, SECTIONS, inSeason, todayKey, validKey, stepKey, keyLabel, monthName, defaultPart } from "../devolib.js";

// The guided devotionals, in the order the hub shows them, come from data/devotionals/index.json
// (written by Devotional Studio), so a new devotional needs no code change. This list is the fallback.
export const DEVOS = ["the-turn", "overcoming-anxiety"];
const ID = /^[a-z0-9-]{2,60}$/;
// index.json: {"devotionals": [ids], "meta": {id: {title, subtitle, tagline, category, author, days, type}}}.
// "meta" (kept up to date by Devotional Studio) lets the hub show ~25 cards without loading every devotional.
let META = {};
export async function devoList() {
  try {
    const idx = await data.json("devotionals/index.json");
    const raw = Array.isArray(idx) ? idx : idx && (idx.devotionals || idx.order);
    const ids = (Array.isArray(raw) ? raw : []).filter((x) => typeof x === "string" && ID.test(x));
    META = idx && idx.meta && typeof idx.meta === "object" ? idx.meta : {};
    return ids.length ? ids : DEVOS;
  } catch (e) { return DEVOS; }
}
// What the hub needs about one devotional: its index summary when there is one, else the file itself.
async function summary(id) {
  const m = META[id];
  if (m && m.title && (m.type === "daily" || m.days)) return { id, ...m };
  const t = await load(id).catch(() => null);
  if (!t || !t.title) return null;
  if (t.type === "daily") return t;
  return Array.isArray(t.days) && t.days.length ? t : null;
}
const PROVERBS = 20;
let DV = "the-turn", BASE = "/devotionals/the-turn";   // the devotional on screen
const load = (id) => data.json(`devotionals/${id}.json`);
// A day reads either a passage ({label, book, chapter, from, to}) or, in The Turn, a chapter of Proverbs.
export const reading = (d) => d.reading || { label: `Proverbs ${d.chapter}`, book: PROVERBS, chapter: d.chapter };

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
  const ids = await devoList();
  if (p.page === "hub") {
    const all = await Promise.all(ids.map(summary));
    if (!alive()) return {};
    return hub(view, all.filter(Boolean));
  }
  if (!ids.includes(p.slug)) return missing(view);
  DV = p.slug; BASE = `/devotionals/${DV}`;
  const t = await load(DV);
  if (!alive()) return {};
  if (t.type === "daily") return p.page === "turn" ? daily(view, t, p.q, alive) : missing(view);
  if (p.page === "turn") return overview(view, t);
  if (p.page === "begin") return t.introduction ? prose(view, t, t.introduction, { href: `${BASE}/day/1`, label: "Begin Day 1 ›" }) : missing(view);
  if (p.page === "end") return t.closing ? prose(view, t, t.closing, { href: BASE, label: `Back to ${t.title}` }) : missing(view);
  return day(view, t, p.day, p.q);
}
function missing(view) {
  clear(view, el("section.panel", el("h1", "Devotional not found"), el("p", el("a", { href: "/devotionals" }, "All devotionals"))));
  return { title: "Not found" };
}

// ---------------------------------------------------------------- progress
function progress(t) {
  const rows = store.devoDays(DV);
  const done = new Set(rows.filter((r) => r.done).map((r) => r.day));
  const total = Array.isArray(t.days) ? t.days.length : +t.days || 0;
  let next = null;
  for (let n = 1; n <= total; n++) if (!done.has(n)) { next = n; break; }
  return { done, count: done.size, total, next };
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
  for (const [from, label] of Object.entries(t.parts || {})) if (n >= +from) name = label;
  return name;
}
const startHref = (t) => t.introduction ? `${BASE}/begin` : `${BASE}/day/1`;
const finishHref = (t) => t.closing ? `${BASE}/end` : BASE;
function ref(text) {
  // "Mark 10:13,16" links to its first verse; the label keeps the whole reference.
  const r = data.parseReference(String(text).replace(/(\d)\s*,[\d,\s\u2013-]*$/, "$1"));
  return r && r.verse ? refLink(text, r.book, r.chapter, r.verse, r.verseEnd) : text;
}
function verseCard(kind, label, v) {
  return el(`figure.turn-card.${kind}`,
    el("figcaption", label),
    el("blockquote", el("p", `“${v.text}”`)),
    el("p.turn-ref", ref(v.ref)));
}

// ---------------------------------------------------------------- hub
// Sections: Featured (Nathan's own; The Turn keeps its big card), Topics, Seasons, Bible journeys, Classics.
// Seasonal journeys also show in a small "In season" strip at the top when their time of year comes round.
const isDaily = (t) => t.type === "daily";
function bigCard(t) {
  DV = t.id; BASE = `/devotionals/${t.id}`;
  const pr = progress(t), started = pr.count > 0, base = BASE;
  const go1 = pr.next ? `${base}/day/${pr.next}` : base;
  return el("article.panel.devos-card.featured",
    el("p.devo-kicker", t.tagline),
    el("h2", el("a", { href: base }, t.title)),
    el("p.devos-sub", t.subtitle),
    el("p", t.lede),
    started ? bar(pr) : null,
    el("p.devos-actions",
      el("a.btn.primary", { href: started ? go1 : startHref(t) }, !started ? "Begin the journey" : pr.next ? `Continue: Day ${pr.next}` : t.closing ? "Read the closing" : "See all days"),
      el("a.btn", { href: base }, `All ${pr.total} days`)),
    shareButton(() => journeyText(t), "Share"),
    el("p.hint.devos-by", "By ", t.author));
}
function miniCard(t) {
  DV = t.id; BASE = `/devotionals/${t.id}`;
  const base = BASE;
  if (isDaily(t)) {
    return el("article.panel.devos-mini",
      el("p.devo-kicker", t.tagline || "Every day"),
      el("h3", el("a", { href: base }, t.title)),
      t.subtitle ? el("p.devos-mini-sub", t.subtitle) : null,
      el("p.devos-mini-foot", el("span.hint", t.author, t.year ? `, ${t.year}` : ""), shareButton(() => journeyText(t), `Share ${t.title}`, { compact: true }), el("a.btn.small", { href: base }, "Today’s reading")));
  }
  const pr = progress(t), started = pr.count > 0;
  return el("article.panel.devos-mini",
    el("p.devo-kicker", t.tagline || `${pr.total} days`),
    el("h3", el("a", { href: base }, t.title)),
    t.subtitle ? el("p.devos-mini-sub", t.subtitle) : null,
    started ? el("progress.devos-mini-bar", { max: pr.total, value: pr.count, "aria-label": `${pr.count} of ${pr.total} days complete` }) : null,
    el("p.devos-mini-foot",
      el("span.hint", started ? `${pr.count} of ${pr.total} days` : `${pr.total} days`),
      shareButton(() => journeyText(t), `Share ${t.title}`, { compact: true }),
      el("a.btn.small", { href: started && pr.next ? `${base}/day/${pr.next}` : started ? base : startHref(t) }, !started ? "Start" : pr.next ? `Day ${pr.next}` : "Done ✓")));
}
function spurgeonCard() {
  return el("article.panel.devos-mini",
    el("p.devo-kicker", "Every morning and evening"),
    el("h3", el("a", { href: "/devotional" }, "Spurgeon’s Morning and Evening")),
    el("p.devos-mini-sub", "A short reading to begin and end each day."),
    el("p.devos-mini-foot", el("span.hint", "Charles H. Spurgeon, 1865"),
      shareButton(() => ({ title: "Spurgeon’s Morning and Evening", text: "Spurgeon’s Morning and Evening: a short reading to begin and end each day.", url: `${SITE}/devotional` }), "Share Spurgeon’s Morning and Evening", { compact: true }),
      el("a.btn.small", { href: "/devotional" }, "Today’s reading")));
}
// Spurgeon's Morning and Evening has its own page; for search it's one more classic.
const SPURGEON = { id: "spurgeon", category: "Classics", title: "Spurgeon’s Morning and Evening", tagline: "Every morning and evening",
  author: "Charles H. Spurgeon", tags: ["daily", "classic", "morning and evening", "spurgeon"], lede: "A short reading to begin and end each day." };
function hub(view, list) {
  const season = list.filter((t) => inSeason(t));
  const results = el("div.devos-results", { "aria-live": "polite" });
  let query = "", section = "All";
  const chips = el("div.devos-chips", { role: "group", "aria-label": "Show" }, ["All", ...SECTIONS].map((name) =>
    el("button.devos-chip", { type: "button", "aria-pressed": String(name === "All"), "data-section": name, onclick: () => {
      section = name;
      chips.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.section === name)));
      paint();
    } }, name)));
  const box = el("input.devos-search", { type: "search", placeholder: "Search devotionals: worry, grief, Christmas, Psalms…", "aria-label": "Search devotionals",
    autocomplete: "off", oninput: () => { query = box.value; paint(); } });
  const card = (t) => (t.id === "spurgeon" ? spurgeonCard() : miniCard(t));
  function grouped() {
    const sections = groupLibrary(list);
    if (!sections.some((s) => s.name === "Classics")) sections.push({ name: "Classics", items: [] });
    return sections.map((sec) => {
      if (sec.name === "Featured") {
        const [first, ...rest] = sec.items;
        return el("section.devos-section", { "aria-label": "Featured" },
          el("div.devos-grid", first ? (first.id === "the-turn" || !rest.length ? bigCard(first) : miniCard(first)) : null,
            rest.length ? el("div.devos-stack", rest.map(miniCard)) : null));
      }
      const items = sec.items.map(miniCard);
      if (sec.name === "Classics") items.push(spurgeonCard());
      return el("section.devos-section", el("h2.devos-sechead", sec.name), el("div.devos-minis", items));
    });
  }
  function paint() {
    if (!query.trim() && section === "All") { clear(results, grouped()); return; }
    const found = filterLibrary([...list, SPURGEON], query, section);
    if (!found.length) {
      clear(results, el("div.panel.devos-none", el("p", "No devotionals match", query.trim() ? ` “${query.trim()}”` : "", "."),
        el("button", { type: "button", onclick: () => { box.value = ""; query = ""; section = "All";
          chips.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.section === "All"))); paint(); box.focus(); } }, "Clear search")));
      return;
    }
    clear(results, el("p.hint.devos-count", `${found.length} devotional${found.length === 1 ? "" : "s"}`), el("div.devos-minis", found.map(card)));
  }
  clear(view, el("section.devos",
    el("header.devos-head",
      el("h1", "Devotionals"),
      el("p.hint", "Guided journeys and daily readings to keep you in the Word.")),
    el("div.devos-find", box, chips),
    season.length ? el("div.devos-season", el("span.devo-kicker", "In season"),
      season.map((t) => el("a.btn", { href: `/devotionals/${t.id}` }, t.title))) : null,
    results));
  paint();
  return { title: "Devotionals" };
}

// ---------------------------------------------------------------- classic daily readings
// A "daily" devotional: data/devotionals/<id>.json describes it; data/devotionals/<id>/MM.json holds the month,
// {"DD": entry}. An entry is a part ({title?, verse?{ref,text}, paragraphs?[], passages?[{ref,text}]}) or,
// with morning and evening readings, {"morning": part, "evening": part}.
async function daily(view, t, q, alive) {
  const want = q.get("date"), key = validKey(want) ? want : todayKey();
  const [mm, dd] = key.split("-");
  const month = await data.json(`devotionals/${t.id}/${mm}.json`).catch(() => null);
  if (!alive()) return {};
  const entry = month && month[dd];
  const parts = entry ? (entry.morning || entry.evening ? ["morning", "evening"].filter((k) => entry[k]) : [null]) : [];
  let part = q.get("part");
  if (!parts.includes(part)) part = defaultPart(parts);
  const href = (k, pt) => `${BASE}?date=${k}${pt ? `&part=${pt}` : ""}`;
  const picker = el("form.daily-pick", { onsubmit: (e) => {
    e.preventDefault();
    const m = String(+e.target.m.value).padStart(2, "0"), d = String(+e.target.d.value).padStart(2, "0");
    if (validKey(`${m}-${d}`)) location.assign(href(`${m}-${d}`, part));
  } },
    el("label.sr-only", { for: "dm" }, "Month"),
    el("select", { id: "dm", name: "m" }, Array.from({ length: 12 }, (_, i) => el("option", { value: i + 1, selected: i + 1 === +mm }, monthName(i + 1)))),
    el("label.sr-only", { for: "dd" }, "Day"),
    el("select", { id: "dd", name: "d" }, Array.from({ length: 31 }, (_, i) => el("option", { value: i + 1, selected: i + 1 === +dd }, String(i + 1)))),
    el("button", { type: "submit" }, "Go"));
  const show = (p) => {
    const x = p ? entry[p] : entry;
    if (!x) return el("p", "There’s no reading for this day.");
    return el("article.panel.daily-entry",
      x.title ? el("h2", x.title) : null,
      x.verse ? el("figure.turn-card.key", el("blockquote", el("p", `“${x.verse.text}”`)), el("p.turn-ref", ref(x.verse.ref))) : null,
      (x.paragraphs || []).map((para) => el("p", para)),
      x.passages && x.passages.length ? el("div.daily-passages", x.passages.map((v) => el("p", el("span.daily-text", v.text), " ", el("span.daily-ref", ref(v.ref))))) : null);
  };
  clear(view, el("section.turn.daily",
    el("p.turn-crumbs", el("a", { href: "/devotionals" }, "← Devotionals")),
    el("header.turn-hero",
      el("p.devo-kicker", t.tagline || "Every day"),
      el("h1", t.title),
      t.subtitle ? el("p.turn-sub", t.subtitle) : null,
      el("p.hint", "By ", t.author, t.year ? `, ${t.year}` : "")),
    el("nav.daily-nav", { "aria-label": "Choose a day" },
      el("a.btn", { href: href(stepKey(key, -1), part), rel: "prev" }, "‹ Previous"),
      el("strong.daily-date", keyLabel(key)),
      el("a.btn", { href: href(stepKey(key, 1), part), rel: "next" }, "Next ›")),
    picker,
    key !== todayKey() ? el("p.daily-today", el("a", { href: href(todayKey()) }, "Back to today")) : null,
    parts.length > 1 ? el("div.daily-tabs", { role: "tablist" }, parts.map((p) =>
      el("a.daily-tab", { href: href(key, p), role: "tab", "aria-selected": String(p === part), "aria-current": p === part ? "page" : null },
        p === "morning" ? "Morning" : "Evening"))) : null,
    entry ? show(part) : el("p.panel", "This reading couldn’t be loaded. Check your connection and try again."),
    entry ? shareButton(() => dailyText(t, key, parts.length > 1 ? part : null, `${keyLabel(key)}${parts.length > 1 ? (part === "evening" ? ", evening" : ", morning") : ""}`), "Share this reading") : null,
    t.source ? el("p.hint.turn-credit", t.source) : null));
  return { title: `${t.title}: ${keyLabel(key)}` };
}

// ---------------------------------------------------------------- The Turn: overview
function overview(view, t) {
  const pr = progress(t), me = signedIn();
  const days = [];
  const parts = t.parts || { 1: "The days" };
  for (const [from, label] of Object.entries(parts)) {
    const keys = Object.keys(parts).map(Number), i = keys.indexOf(+from), to = i + 1 < keys.length ? keys[i + 1] - 1 : t.days.length;
    days.push(el("h2.turn-part", label));
    days.push(el("ol.turn-days", { start: from }, t.days.filter((d) => d.day >= +from && d.day <= to).map((d) =>
      el("li", { class: pr.done.has(d.day) ? "is-done" : pr.next === d.day && pr.count ? "is-next" : null },
        el("a", { href: `${BASE}/day/${d.day}` },
          el("span.turn-num", { "aria-hidden": "true" }, pr.done.has(d.day) ? "✓" : String(d.day)),
          el("span.turn-dtext", el("strong", d.title), el("span", d.theme)),
          el("span.turn-ch", reading(d).label))))));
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
        el("a.btn.primary", { href: pr.count ? (pr.next ? `${BASE}/day/${pr.next}` : finishHref(t)) : startHref(t) },
          !pr.count ? "Begin here" : pr.next ? `Continue: Day ${pr.next}` : t.closing ? "Read the closing" : "Start again"),
        t.introduction ? el("a.btn", { href: `${BASE}/begin` }, t.introduction.title) : null),
      shareRow(() => journeyText(t), "Share this devotional"),
      me && pr.count ? el("div.devo-share-progress", el("span.hint", "Your progress"), shareRow(() => progressText(t, progress(t).count), "Share my progress")) : null,
      me ? null : joinNote("your progress and notes")),
    t.why ? el("section.panel.turn-why",
      el("h2", "Why this journey"),
      el("p", t.why.intro), el("p", t.why.call),
      el("dl.turn-pillars", t.why.pillars.map(([h, d]) => el("div", el("dt", h), el("dd", d))))) : null,
    el("section.turn-list", days),
    t.closing ? el("p.turn-closing-link", el("a.btn", { href: `${BASE}/end` }, `After Day ${t.days.length}: ${t.closing.title}`)) : null,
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
    clear(view, el("section.panel", el("h1", "Day not found"), el("p", el("a", { href: BASE }, `All ${t.days.length} days`))));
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
      toast(n < t.days.length ? `Day ${n} complete. Day ${n + 1} is ready when you are.` : `All ${t.days.length} days complete. Well done.`);
    }
  }

  const dots = el("ol.turn-dots", { "aria-label": `The ${t.days.length} days` });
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
    const r = reading(d);
    const listen = el("button.turn-listen", { type: "button", hidden: true, "aria-pressed": "false" }, "▶ Listen");
    const verses = el("div.verses.turn-verses", el("p.hint", "Loading ", r.label, "…"));
    box.append(el("div.turn-readbar", el("h2", r.label), listen), verses);
    let ch = await data.chapter("kjv", r.book, r.chapter);
    if (!box.isConnected) return;
    if (r.from) ch = ch.filter(([v]) => v >= r.from && v <= (r.to || r.from));
    if (!ch.length) { clear(verses, el("p", "This passage couldn’t be loaded. ", el("a", { href: `/read/${r.book}/${r.chapter}` }, "Read it in the reader"), ".")); return; }
    const nodes = ch.map(([v, text]) => el("span.verse", { dataset: { v: String(v) }, id: `pv${v}` }, el("sup.vn", String(v)), el("span.vtext", text), " "));
    clear(verses, nodes);
    const recorded = { book: r.book, chapter: r.chapter };
    if (Listener.available(recorded)) {
      listener = new Listener(nodes, (node) => node.querySelector(".vtext").textContent.trim(), listen, null, recorded);
      listen.hidden = false;
    }
  }

  function fill(box) {
    const key = STEPS[step - 1][0];
    box.append(el("h2.turn-stitle", el("span", `Step ${step} of ${STEPS.length}`), STEPS[step - 1][1]));
    if (key === "pray1") {
      box.append(el("p.turn-prayer", d.openingPrayer || t.openingPrayer));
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
          : el("p.devos-actions.center", t.closing ? el("a.btn", { href: `${BASE}/end` }, `Read the closing: ${t.closing.title} ›`) : el("a.btn", { href: BASE }, `Back to ${t.title}`)));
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
      el("p.devo-kicker", partOf(t, n) ? `Day ${n} of ${t.days.length} · ${partOf(t, n)}` : `Day ${n} of ${t.days.length}`),
      el("h1", d.title),
      el("p.turn-theme", d.theme),
      el("div.turn-track", dots, count)),
    el("div.turn-cards", verseCard("key", "Today’s verse", d.keyVerse), verseCard("jesus", "The words of Jesus", d.jesus)),
    narr,
    el("div.panel.turn-guide", stepper, body, el("div.turn-stepnav", back, next)),
    el("nav.turn-daynav", { "aria-label": "Other days" },
      n > 1 ? el("a.btn", { href: `${BASE}/day/${n - 1}`, rel: "prev" }, `‹ Day ${n - 1}`) : t.introduction ? el("a.btn", { href: `${BASE}/begin` }, `‹ ${t.introduction.title}`) : null,
      el("a.btn", { href: BASE }, "All days"),
      n < t.days.length ? el("a.btn", { href: `${BASE}/day/${n + 1}`, rel: "next" }, `Day ${n + 1} ›`) : t.closing ? el("a.btn", { href: `${BASE}/end` }, `${t.closing.title} ›`) : null),
    shareRow(() => dayText(t, d, !!rec.done), "Share this day"),
    el("p.hint.turn-credit", "Scripture quotations are from the King James Version.")));
  paintDots(); paintComplete(); show(step, true);
  return { title: `Day ${n}: ${d.title} · ${t.title}`, cleanup() { if (listener) listener.stop(); if (narr) narr.querySelector("audio").pause(); } };
}
