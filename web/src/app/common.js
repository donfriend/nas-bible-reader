// Small pieces several pages share.
import { signedIn } from "./account.js";
import { el, todayISO, dayIndex, prefs } from "./util.js";
import * as data from "./data.js";
import * as store from "./store.js";

export function refLink(label, b, c, v, to) {
  return el("a", { href: `/read/${b}/${c}#v${v}`, dataset: { ref: `${b}/${c}/${v}`, to: String(to || v) } }, label);
}

export function credit(text, url) {
  return el("p.hm-credit", url ? el("a", { href: url, target: "_blank", rel: "noopener noreferrer" }, text) : text);
}

// Note text with references such as "Rom 8:28" or "1 John 4:8-10" turned into links (as the desktop app does).
const REF_RE = /\b((?:[1-3]|I{1,3})\s?[A-Z][a-z]+|[A-Z][a-z]+(?: of [A-Z][a-z]+)?)\.?\s+(\d{1,3})(?::(\d{1,3})(?:\s*[-\u2013]\s*(\d{1,3}))?)?/g;
export function renderNote(text) {
  const frag = document.createDocumentFragment();
  const paras = String(text || "").split(/\n{2,}/);
  for (const para of paras) {
    const p = el("p");
    const lines = para.split("\n");
    lines.forEach((line, li) => {
      let last = 0, m;
      REF_RE.lastIndex = 0;
      while ((m = REF_RE.exec(line))) {
        const ref = data.parseReference(m[0]);
        if (!ref) continue;
        p.appendChild(document.createTextNode(line.slice(last, m.index)));
        p.appendChild(ref.verse ? refLink(m[0], ref.book, ref.chapter, ref.verse, ref.verseEnd)
          : el("a", { href: `/read/${ref.book}/${ref.chapter}` }, m[0]));
        last = m.index + m[0].length;
      }
      p.appendChild(document.createTextNode(line.slice(last)));
      if (li < lines.length - 1) p.appendChild(el("br"));
    });
    frag.appendChild(p);
  }
  return frag;
}

export async function votdToday(date = new Date()) {
  const list = await data.votd();
  const [label, b, c, v, v2] = list[dayIndex(date) % list.length];
  const code = prefs.get("translation", "kjv");
  const verses = await data.verses(data.meta().translations[code] ? code : "kjv", b, c, v, v2 || v);
  return { label, b, c, v, v2: v2 || v, text: verses.map((x) => x[1]).join(" "), date: todayISO(date) };
}

export async function votdCard(dismissable) {
  const t = todayISO();
  if (dismissable && prefs.get("votdHidden", "") === t) return null;
  let v;
  try { v = await votdToday(); } catch (e) { return null; }
  const card = el("aside.votd", { "aria-label": "Verse of the day", "data-votd": true },
    el("div.votd-head", el("span.votd-kicker", "Verse of the day"),
      dismissable ? el("button.votd-close", { type: "button", "aria-label": "Hide the verse of the day until tomorrow",
        onclick: () => { card.hidden = true; prefs.set("votdHidden", t); } }, "×") : null),
    el("p.votd-text", `“${v.text}”`),
    el("p.votd-ref", refLink(v.label, v.b, v.c, v.v, v.v2)));
  return card;
}

// Count today towards the reading streak. Returns true the first time each day.
export function countReadingDay(kind = "read") {
  if (!signedIn()) return false;
  try { return store.markDay(todayISO(), kind); } catch (e) { return false; }
}

export function streakBox() {
  const s = store.streak(todayISO());
  if (!s.total) return null;
  const fmt = (d) => new Date(d + "T12:00:00").toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  return el("div.streak", { "aria-label": "Reading streak" },
    el("div.streak-nums",
      el("p", el("strong.streak-big", String(s.current)), ` day${s.current === 1 ? "" : "s"} in a row`,
        s.current && !s.today ? el("span.hint", " · read today to keep it going") : null),
      el("p.hint", `Best ${s.best} · ${s.total} day${s.total === 1 ? "" : "s"} in all. A day counts when you read a chapter, tick off a plan day or finish the devotional.`)),
    el("div.streak-cal", { role: "img", "aria-label": `Reading days over the last ${s.weeks.length} weeks` },
      s.weeks.map((w) => el("span.streak-week", w.map((d) =>
        el("span", { class: "streak-day" + (d.read ? " is-read" : "") + (d.future ? " is-future" : ""), title: fmt(d.date) + (d.read ? " · read" : "") }))))));
}
