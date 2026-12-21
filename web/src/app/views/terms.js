// Terms and disclosures: plain words, from data/terms.json (the desktop app shows the same text).
import { el, clear } from "../util.js";
import * as data from "../data.js";
import { block, inline } from "../help.js";

export async function render(view, p, id, alive) {
  const t = await data.json("terms.json");
  if (!alive()) return {};
  clear(view, el("article.panel.legal.terms-page",
    el("h1", t.title),
    el("p.hint", "The Holy Bible, from Friend Family Ministries · Last updated " + t.updated),
    el("p", inline(t.intro)),
    t.sections.map((s) => el("section.help-sec", { id: s.id }, el("h2", s.title), s.blocks.map(block)))));
  return { title: t.title, handlesHash: true };
}
