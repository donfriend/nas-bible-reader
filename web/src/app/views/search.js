// Scripture search, entirely in the browser: the index is built from text/<code>/all.json on first use.
import { el, clear, prefs } from "../util.js";
import * as data from "../data.js";
import { tokens } from "../search.js";
import { go } from "../main.js";

const MODES = { all: "All of these words, any form", phrase: "Exact phrase", any: "Any of these words", prefix: "Words starting with" };
const PER_PAGE = 50;

export async function render(view, p, id, alive) {
  const meta = data.meta();
  const q = (p.q.get("q") || "").trim().slice(0, 200);
  const mode = MODES[p.q.get("mode")] ? p.q.get("mode") : "all";
  const scope = ["ot", "nt"].includes(p.q.get("scope")) ? p.q.get("scope") : "";
  const book = Math.min(66, Math.max(0, parseInt(p.q.get("book"), 10) || 0));
  const page = Math.max(1, parseInt(p.q.get("page"), 10) || 1);
  let code = prefs.get("translation", "kjv");
  if (!meta.translations[code]) code = "kjv";

  const url = (o) => {
    const s = new URLSearchParams({ q, ...(mode !== "all" ? { mode } : {}), ...(scope ? { scope } : {}), ...(book ? { book } : {}), ...o });
    for (const [k, v] of [...s]) if (!v || v === "0") s.delete(k);
    return "/search?" + s.toString();
  };

  const input = el("input", { type: "search", name: "q", value: q, placeholder: "Words, a phrase, or a reference", "aria-label": "Search terms", required: true });
  const scopeSel = el("select", { name: "scope", "aria-label": "Testament" },
    el("option", { value: "" }, "Whole Bible"), el("option", { value: "ot", selected: scope === "ot" }, "Old Testament"),
    el("option", { value: "nt", selected: scope === "nt" }, "New Testament"));
  const bookSel = el("select", { name: "book", "aria-label": "Book" }, el("option", { value: "" }, "Any book"),
    meta.books.map((b, i) => el("option", { value: i + 1, selected: i + 1 === book }, b)));
  const modeSel = el("select", { name: "mode" }, Object.entries(MODES).map(([k, v]) => el("option", { value: k, selected: k === mode }, v)));
  const form = el("form.searchform", { role: "search", onsubmit: (e) => {
    e.preventDefault();
    const s = new URLSearchParams({ q: input.value.trim() });
    if (modeSel.value !== "all") s.set("mode", modeSel.value);
    if (scopeSel.value) s.set("scope", scopeSel.value);
    if (bookSel.value) s.set("book", bookSel.value);
    go("/search?" + s);
  } }, input, scopeSel, bookSel, el("button.primary", { type: "submit" }, "Search"),
    el("details.search-more", { open: mode !== "all" }, el("summary", "More options"), el("label", "Match ", modeSel)));

  if (!q) setTimeout(() => input.focus(), 0);   // the search box lives here now (no box in the header)
  const main = el("div.split-main");
  clear(view, el("h1.page-title", "Scripture search"),
    el("div.split",
      el("section.panel.split-aside", form,
        el("p.hint", `Searching the ${meta.translations[code][0]}. Every form of a word is found: `, el("em", "go"), " also finds ",
          el("em", "went"), ", ", el("em", "goeth"), " and ", el("em", "gone"), ". Put words in \"quotes\" for an exact phrase. Change the translation from the reader.")),
      main));
  if (!q) input.focus();

  const ref = q ? data.parseReference(q) : null;
  if (ref) main.appendChild(el("p.panel.refhint", "Looking for a passage? ",
    el("a", { href: `/read/${ref.book}/${ref.chapter}${ref.verse ? "#v" + ref.verse : ""}` }, `Open ${data.formatRef(ref.book, ref.chapter, ref.verse, ref.verseEnd)} →`)));
  if (!q) {
    main.appendChild(el("section.panel", el("p.empty", "Type words, a phrase or a reference like “Romans 8” to search the Bible.")));
    return { title: "Search" };
  }

  const results = el("section.panel.results", el("p.hint", "Loading the search index…"));
  main.appendChild(results);
  const index = await data.searchIndex(code);
  if (!alive()) return {};
  const res = index.search(q, { mode, book, testament: scope, wordforms: meta.wordforms, otLast: meta.ot_last });
  const total = res.ids.length, pages = Math.max(1, Math.ceil(total / PER_PAGE));
  const shown = res.ids.slice((page - 1) * PER_PAGE, page * PER_PAGE);

  const byBook = new Map();
  if (!book) for (const i of index.search(q, { mode, testament: scope, wordforms: meta.wordforms, otLast: meta.ot_last }).ids) {
    const b = index.refs[i][0]; byBook.set(b, (byBook.get(b) || 0) + 1);
  }

  clear(results, el("h2", `${total.toLocaleString()} verse${total === 1 ? "" : "s"} found`),
    res.note ? el("p.hint", res.note) : null,
    byBook.size > 1 ? el("details.bybook", el("summary", "By book"),
      el("ul", [...byBook].map(([b, n]) => el("li", el("a", { href: url({ book: b, page: "" }) }, meta.books[b - 1]), " ", el("span.count", String(n)))))) : null,
    shown.length ? shown.map((i) => {
      const [b, c, v] = index.refs[i];
      return el("div.result", el("a.rref", { href: `/read/${b}/${c}#v${v}` }, data.formatRef(b, c, v)), el("p", marked(index.text[i], res.match)));
    }) : el("p", "No verses matched. Try “Any of these words” or “Words starting with”."),
    pages > 1 ? el("nav.pager", { "aria-label": "Result pages" },
      page > 1 ? el("a.btn", { href: url({ page: page - 1 }) }, "← Previous") : el("span"),
      el("span", `Page ${page} of ${pages}`),
      page < pages ? el("a.btn", { href: url({ page: page + 1 }) }, "Next →") : null) : null);
  return { title: "Search: " + q, gotoValue: q };
}

// Verse text with the matched words wrapped in <mark>, built as DOM.
function marked(text, match) {
  const frag = document.createDocumentFragment();
  let last = 0;
  for (const m of text.matchAll(/[\p{L}\p{N}]+/gu)) {
    const w = tokens(m[0])[0];
    if (w && match(w)) {
      frag.appendChild(document.createTextNode(text.slice(last, m.index)));
      frag.appendChild(el("mark", m[0]));
      last = m.index + m[0].length;
    }
  }
  frag.appendChild(document.createTextNode(text.slice(last)));
  return frag;
}
