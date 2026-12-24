// Our mission: why Gather Bible exists.
import { el, clear } from "../util.js";

export const MISSION = {
  title: "Put down the feed. Pick up the Word. Gather.",
  lines: [
    "The first believers didn’t scroll. They gathered. Day after day they gave themselves to the apostles’ teaching, to fellowship, to breaking bread and to prayer. They met in homes, shared meals, carried each other’s burdens and grew wise together.",
    "Somewhere along the way, a lot of that got traded for feeds built to keep us scrolling, hours spent alone, looking at everything and talking about nothing that lasts.",
    "Gather Bible is our small push back. A place to open God’s Word, talk about it with the people you actually know, pray for one another, and grow in wisdom together. Not to fill time, but to spend it well.",
  ],
  verses: [["Acts 2:42", "/read/44/2#v42"], ["Proverbs 27:17", "/read/20/27#v17"], ["Hebrews 10:24–25", "/read/58/10#v24"], ["Proverbs 13:20", "/read/20/13#v20"]],
};

export async function render(view) {
  clear(view, el("article.about",
    el("header.photo-hero.about-hero", { "data-photo": "gathering" },
      el("div.photo-hero-text", el("p.lamp-kicker", "Our mission"), el("h1", MISSION.title))),
    el("section.panel.about-body",
      MISSION.lines.map((t) => el("p", t)),
      el("p.about-verses", "Read: ", MISSION.verses.map(([r, h], i) => [i ? " · " : "", el("a", { href: h }, r)])),
      el("div.lamp-actions", el("a.btn.primary", { href: "/community" }, "Gather with your people"), el("a.btn", { href: "/read" }, "Open the Bible")),
      el("p.hint", "Lead a church? ", el("a", { href: "/for-churches" }, "See what Gather Bible does for churches"), "."))));
  return { title: "Our mission" };
}
