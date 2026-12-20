// Word study page: one Hebrew or Greek word, its dictionary entry and where it is used.
import { el, clear, prefs, safeDefinition } from "../util.js";
import * as data from "../data.js";
import { refLink } from "../common.js";

const PER_PAGE = 100;

export async function render(view, p, id, alive) {
  const meta = data.meta();
  const e = await data.lexEntry(p.sid);
  if (!alive()) return {};
  if (!e) { clear(view, el("section.panel", el("h1", "Word not found"), el("p", `No dictionary entry for ${p.sid}.`))); return { title: "Not found" }; }
  const hebrew = p.sid[0] === "H";
  let code = prefs.get("translation", "kjv"); if (!meta.translations[code]) code = "kjv";
  const uses = e.uses || [];
  const pages = Math.max(1, Math.ceil(uses.length / PER_PAGE));
  const page = Math.min(pages, Math.max(1, parseInt(p.q.get("page"), 10) || 1));
  const shown = uses.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const chapters = [...new Set(shown.map((u) => `${u[0]}/${u[1]}`))];
  const texts = new Map();
  await Promise.all(chapters.map(async (k) => { const [b, c] = k.split("/").map(Number); texts.set(k, new Map(await data.chapter(code, b, c))); }));
  if (!alive()) return {};
  const credit = el("p.hint", `Verse text: ${meta.translations[code][0]}. Words and lexicon: `,
    el("a", { href: meta.credits.words_url, target: "_blank", rel: "noopener" }, "STEP Bible"), " (Tyndale House Cambridge), ",
    el("a", { href: "https://creativecommons.org/licenses/by/4.0/", target: "_blank", rel: "noopener" }, "CC BY 4.0"), ".");
  clear(view,
    el("section.panel.word-study",
      el("p.devo-kicker", `${hebrew ? "Hebrew" : "Greek"} word study · ${p.sid}`),
      el("h1.word-lemma", el("span", { lang: hebrew ? "he" : "grc", dir: hebrew ? "rtl" : "ltr" }, e.lemma)),
      el("p.word-sub", e.translit ? [el("em", e.translit), " · "] : null, e.gloss),
      el("p.hint", `Used ${e.n.toLocaleString()} time${e.n === 1 ? "" : "s"} in ${e.nv.toLocaleString()} verse${e.nv === 1 ? "" : "s"}.`),
      e.rend && e.rend.length ? [el("h2.ws-h", "How it's translated"), el("p.ws-chips", e.rend.map(([t, n]) => [el("span.ws-chip", t + " ", el("small", String(n))), " "]))] : null,
      e.def ? [el("h2.ws-h", "Dictionary"), el("div.ws-def", safeDefinition(e.def))] : null),
    el("section.panel.word-uses#uses",
      el("h2", "Where it's used", pages > 1 ? [" ", el("span.hint", `(page ${page} of ${pages})`)] : null),
      uses.length < e.nv ? el("p.hint", `Showing the first ${uses.length.toLocaleString()} of ${e.nv.toLocaleString()} verses.`) : null,
      el("ol.ws-list", { start: (page - 1) * PER_PAGE + 1 }, shown.map(([b, c, v, g]) => el("li",
        refLink(data.formatRef(b, c, v), b, c, v), " ", el("span.ws-gloss", `“${g}”`),
        el("p", (texts.get(`${b}/${c}`) || new Map()).get(v) || "")))),
      pages > 1 ? el("nav.pager", { "aria-label": "More uses" },
        page > 1 ? el("a.btn", { href: `/word/${p.sid}?page=${page - 1}#uses` }, "‹ Previous") : el("span"),
        page < pages ? el("a.btn", { href: `/word/${p.sid}?page=${page + 1}#uses` }, "Next ›") : null) : null,
      credit));
  return { title: `${e.lemma || p.sid} · ${e.gloss}` };
}
