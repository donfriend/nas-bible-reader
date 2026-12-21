// Archaeology: every find in the history notes, searchable, with a link to the chapter it lights up.
import { el, clear } from "../util.js";
import * as data from "../data.js";
import { go } from "../main.js";

let cache = null;

export async function render(view, { q }) {
  const meta = data.meta();
  if (!cache) cache = (await (await fetch("/data/finds.json")).json()).finds;
  const text = (q.get("q") || "").trim().toLowerCase();
  const part = q.get("part") || "";
  const input = el("input", { type: "search", value: q.get("q") || "", placeholder: "Search finds, places or books", "aria-label": "Search finds" });
  const partSel = el("select", { "aria-label": "Testament", onchange: () => apply() },
    [["", "Whole Bible"], ["ot", "Old Testament"], ["nt", "New Testament"]].map(([v, l]) => el("option", { value: v, selected: v === part }, l)));
  const apply = () => {
    const s = new URLSearchParams();
    if (input.value.trim()) s.set("q", input.value.trim());
    if (partSel.value) s.set("part", partSel.value);
    go("/finds" + (s.toString() ? "?" + s : ""), { replace: true });
  };
  const hits = cache.filter((f) => {
    if (part === "ot" && f.book > meta.ot_last) return false;
    if (part === "nt" && f.book <= meta.ot_last) return false;
    if (!text) return true;
    return [f.name, f.what, f.where, f.why, f.note, meta.books[f.book - 1]].join(" ").toLowerCase().includes(text);
  });
  const groups = new Map();
  for (const f of hits) { if (!groups.has(f.book)) groups.set(f.book, []); groups.get(f.book).push(f); }

  clear(view,
    el("h1.page-title", "Archaeology"),
    el("p.lede", `${cache.length} discoveries that shed light on the Bible's people, places and events, each linked to the chapter it belongs to.`),
    el("form.finds-search.panel", { onsubmit: (e) => { e.preventDefault(); apply(); } }, input, partSel, el("button.primary", { type: "submit" }, "Search")),
    hits.length ? [...groups].map(([b, list]) => el("section.finds-book",
      el("h2", meta.books[b - 1], el("span.count", ` ${list.length}`)),
      el("div.finds-grid", list.map((f) => el("article.panel.find-card",
        el("h3", "🏛 ", f.name),
        el("p", f.what),
        f.why ? el("p.find-why", el("strong", "Why it matters: "), f.why) : null,
        f.where ? el("p.hint", "📍 ", f.where) : null,
        el("p.find-links", el("a.btn", { href: `/read/${b}/${f.chapter || 1}` },
          `Read ${meta.books[b - 1]}${f.chapter ? " " + f.chapter : ""} →`))))))) : el("section.panel", el("p.empty", "No finds match that search."))),
    el("p.hint", "From the history notes prepared for this app by Claude (Anthropic), with sources listed in each chapter's History. A study aid, not an authority."));
  return { title: "Archaeology", gotoValue: "" };
}
