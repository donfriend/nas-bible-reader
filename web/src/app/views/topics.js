// Topics (Torrey and Nave), topic pages and doctrine overviews.
import { el, clear, prefs } from "../util.js";
import * as data from "../data.js";
import { go } from "../main.js";
import { refLink } from "../common.js";

const code = () => { const c = prefs.get("translation", "kjv"); return data.meta().translations[c] ? c : "kjv"; };

// Fill in verse text for up to `limit` chapters' worth of references.
async function texts(refs, limit = 40) {
  const chapters = [...new Set(refs.map((r) => `${r[0]}/${r[1]}`))].slice(0, limit);
  const got = new Map();
  await Promise.all(chapters.map(async (k) => {
    const [b, c] = k.split("/").map(Number);
    got.set(k, new Map(await data.chapter(code(), b, c)));
  }));
  return (b, c, v, v2) => {
    const ch = got.get(`${b}/${c}`); if (!ch) return "";
    const out = []; for (let i = v; i <= (v2 || v); i++) if (ch.has(i)) out.push(ch.get(i));
    return out.join(" ");
  };
}

export async function render(view, p, id, alive) {
  if (p.page === "topic") return topicPage(view, p.id, alive);
  if (p.page === "doctrine") return doctrinePage(view, p.id, alive);
  const meta = data.meta();
  const [idx, docs] = await Promise.all([data.topicIndex(), data.doctrines()]);
  if (!alive()) return {};
  const q = (p.q.get("q") || "").trim().toLowerCase().slice(0, 80);
  const source = ["Torrey", "Nave"].includes(p.q.get("source")) ? p.q.get("source") : "";
  const letters = [...new Set(idx.map((r) => r[4]))].sort();
  const letter = !q && letters.includes(p.q.get("letter")) ? p.q.get("letter") : "";
  const input = el("input#topic-q", { type: "search", name: "q", value: q, placeholder: "Search topics, e.g. faith, prayer, Abraham", autocomplete: "off" });
  const srcSel = el("select", { name: "source", "aria-label": "Which topical Bible" }, el("option", { value: "" }, "Torrey and Nave"),
    el("option", { value: "Torrey", selected: source === "Torrey" }, "Torrey only"), el("option", { value: "Nave", selected: source === "Nave" }, "Nave only"));

  let items = [];
  if (q) {
    const starts = [], has = [];
    for (const r of idx) {
      if (source && r[2] !== source) continue;
      const n = r[1].toLowerCase();
      if (n.startsWith(q)) starts.push(r); else if (n.includes(q)) has.push(r);
    }
    items = starts.concat(has).slice(0, 400);
  } else if (letter) items = idx.filter((r) => r[4] === letter && (!source || r[2] === source));

  clear(view,
    el("section.panel.topics-head", el("h1", "Topics"),
      el("p.hint", `${idx.length.toLocaleString()} Bible topics from Torrey's and Nave's topical Bibles, and overviews of major doctrines.`),
      el("a.ch-chip.ch-dig.topics-finds", { href: "/finds" }, el("span.ch-chip-icon", "🏛"),
        el("span", el("strong", "Archaeology"), el("small", "Discoveries that shed light on the Bible, by book"))),
      el("form.topic-search", { role: "search", onsubmit: (e) => {
        e.preventDefault();
        const s = new URLSearchParams(); if (input.value.trim()) s.set("q", input.value.trim()); if (srcSel.value) s.set("source", srcSel.value);
        go("/topics" + (s.toString() ? "?" + s : ""));
      } }, el("label.sr-only", { for: "topic-q" }, "Search topics"), input, srcSel, el("button.primary", { type: "submit" }, "Search")),
      el("nav.az", { "aria-label": "Topics by letter" }, letters.map((L) =>
        el("a", { href: `/topics?letter=${L}${source ? "&source=" + source : ""}`, "aria-current": L === letter ? "page" : null }, L)))),
    q || letter ? el("section.panel",
      el("h2", q ? `Topics matching “${q}”` : letter, " ", el("span.hint", `(${items.length}${items.length >= 400 ? "+" : ""})`)),
      items.length ? el("ul.topic-list", items.map((r) => el("li", el("a", { href: "/topic/" + r[0] }, r[1]), " ", el("span.topic-src", r[2]))))
        : el("p", "No topics found. Try a shorter word.")) : null,
    el("section.panel", el("h2", "Major doctrines"),
      el("p.hint", "Short overviews with key verses. Where Christian traditions understand a doctrine differently, the overview says so."),
      el("ul.doctrine-grid", docs.map((d) => el("li", el("a", { href: "/doctrine/" + d.id }, el("strong", d.name), el("span", d.text[0].slice(0, 110) + "…")))))),
    el("p.hint.topic-credit", el("a", { href: meta.credits.topics_url, target: "_blank", rel: "noopener" }, meta.credits.topics)));
  return { title: "Topics" };
}

async function topicPage(view, tid, alive) {
  const meta = data.meta();
  const [t, docs] = await Promise.all([data.topic(tid), data.doctrines()]);
  if (!alive()) return {};
  if (!t) { clear(view, el("section.panel", el("h1", "Topic not found"), el("p", el("a", { href: "/topics" }, "All topics")))); return { title: "Not found" }; }
  const allRefs = t.subs.flatMap((s) => s.refs);
  const text = await texts(allRefs);
  if (!alive()) return {};
  const idx = await data.topicIndex();
  const ids = new Map(idx.map((r) => [r[1].toLowerCase() + "|" + r[2], r[0]]));
  const ds = docs.filter((d) => (d.topics || []).includes(tid));
  clear(view, el("section.panel.topic-page",
    el("p.devo-kicker", el("a", { href: "/topics" }, "Topics"), " · ", t.source === "Torrey" ? "Torrey's New Topical Textbook" : "Nave's Topical Bible"),
    el("h1", t.name),
    ds.length ? el("p.topic-doctrines", "Overview: ", ds.map((d, i) => [el("a", { href: "/doctrine/" + d.id }, d.name), i < ds.length - 1 ? ", " : ""])) : null,
    t.see && t.see.length ? el("p.hint", "See also: ", t.see.map((s, i) => {
      const name = typeof s === "string" ? s : s.name;
      const sid = (typeof s === "object" && s.id) || ids.get(String(name).toLowerCase() + "|" + t.source);
      return [sid ? el("a", { href: "/topic/" + sid }, name) : name, i < t.see.length - 1 ? "; " : ""];
    })) : null,
    t.subs.map((s) => el("div", { class: "topic-sub level-" + s.level },
      s.label ? el("h2", s.label) : null,
      s.refs.length ? el("ul.topic-refs", s.refs.map(([b, c, v, v2, label]) => {
        const tx = text(b, c, v, v2);
        return el("li", refLink(label, b, c, v, v2 || v), tx ? [" ", el("span", tx)] : null);
      })) : null)),
    el("p.hint.topic-credit", `Verse text: ${meta.translations[code()][0]}. `, el("a", { href: meta.credits.topics_url, target: "_blank", rel: "noopener" }, meta.credits.topics))));
  return { title: `${t.name} · Topics` };
}

async function doctrinePage(view, did, alive) {
  const meta = data.meta();
  const docs = await data.doctrines();
  const d = docs.find((x) => x.id === did);
  if (!d) { clear(view, el("section.panel", el("h1", "Doctrine not found"), el("p", el("a", { href: "/topics" }, "All topics")))); return { title: "Not found" }; }
  const text = await texts(d.verses);
  const idx = await data.topicIndex();
  if (!alive()) return {};
  const names = new Map(idx.map((r) => [r[0], r]));
  const related = (d.topics || []).map((t) => names.get(t)).filter(Boolean);
  clear(view,
    el("article.panel.doctrine-page",
      el("p.devo-kicker", el("a", { href: "/topics" }, "Topics"), " · Doctrine overview"),
      el("h1", d.name), el("p.hm-label", "Prepared by Claude (Anthropic) · a study aid"),
      d.text.map((x) => el("p", x)),
      el("h2", "Key verses"),
      el("ul.topic-refs", d.verses.map(([b, c, v, v2, label]) => el("li", refLink(label, b, c, v, v2 || v), " ", el("span", text(b, c, v, v2))))),
      related.length ? [el("h2", "Study further"), el("ul.topic-list", related.map((r) => el("li", el("a", { href: "/topic/" + r[0] }, r[1]), " ", el("span.topic-src", r[2]))))] : null,
      el("p.hint.topic-credit", `Verse text: ${meta.translations[code()][0]}.`)),
    el("nav.panel.doctrine-more", { "aria-label": "Other doctrines" }, el("h2", "Other doctrines"),
      el("p", docs.filter((x) => x.id !== d.id).map((x, i, a) => [el("a", { href: "/doctrine/" + x.id }, x.name), i < a.length - 1 ? " · " : ""]))));
  return { title: `${d.name} · Doctrines` };
}
