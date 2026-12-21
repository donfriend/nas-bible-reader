// How to use The Holy Bible: the guide from data/help.json, with a table of contents.
import { el, clear } from "../util.js";
import * as data from "../data.js";
import { block, inline } from "../help.js";

export async function render(view, p, id, alive) {
  const h = await data.json("help.json");
  if (!alive()) return {};
  clear(view, el("article.panel.legal.help-page",
    el("h1", h.title),
    el("p", inline(h.intro)),
    el("p.help-tour", el("button.primary", { type: "button", "data-tour-start": "" }, "Take the tour"), " ",
      el("a", { href: "/terms" }, "Terms and disclosures")),
    el("nav.help-toc", { "aria-label": "Contents" }, el("h2", "Contents"),
      el("ol", h.sections.map((s) => el("li", el("a", { href: `#${s.id}` }, s.title))))),
    h.sections.map((s) => el("section.help-sec", { id: s.id },
      el("h2", s.title), s.blocks.map(block),
      el("p.help-top", el("a", { href: "#main" }, "Back to top"))))));
  return { title: "How to use", handlesHash: true };
}
