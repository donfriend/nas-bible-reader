// Community posts: links to this site, and reactions.
//
// Links to this site inside Community posts and comments. Instead of the raw address, a post
// shows a small card under its text: what the link points to (a devotional and its day, a verse,
// a page of the app) with an icon, and tapping it opens the page here. Links to other sites stay
// as plain text. The address stays in the post's text, so older posts and older apps still work.
import { el } from "./util.js";
import * as data from "./data.js";
import { withMentions } from "./mentions.js";

export const SITE = "https://gatherbible.app";
// Links to the earlier address still count, so older posts keep their cards.
const OWN = /https?:\/\/(?:www\.)?(?:gatherbible\.app|nas-bible-reader\.pages\.dev)(\/[A-Za-z0-9\-._~/?#=&%:+]*)?/g;

// Pure: the text without our own links, and the paths they pointed to (in order, no repeats).
export function splitLinks(text) {
  const links = [], urls = [];
  const rest = String(text || "").replace(OWN, (m, path) => {
    const tail = /[.,;:!?)]+$/.exec(path || "");   // a full stop after a link belongs to the sentence
    const p = (path || "/").slice(0, tail ? -tail[0].length : undefined) || "/";
    if (!links.includes(p)) { links.push(p); urls.push(SITE + (p === "/" ? "" : p)); }
    return tail ? tail[0] : "";
  });
  const clean = rest.split("\n").map((l) => l.replace(/[ \t]+$/, "")).join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return { text: clean, links, urls };
}

// Pure: what kind of page a path is, before any titles are looked up.
export function pathKind(path) {
  const [p, hash = ""] = String(path).split("#");
  const [pathname] = p.split("?");
  let m = /^\/devotionals\/([a-z0-9-]+)\/day\/(\d{1,3})\/?$/.exec(pathname);
  if (m) return { kind: "devo-day", id: m[1], day: +m[2] };
  m = /^\/devotionals\/([a-z0-9-]+)\/?$/.exec(pathname);
  if (m) return { kind: "devo", id: m[1] };
  if (/^\/devotionals?\/?$/.test(pathname)) return { kind: "devos" };
  m = /^\/read\/(\d{1,2})\/(\d{1,3})\/?$/.exec(pathname);
  if (m) { const v = /^v(\d{1,3})/.exec(hash); return { kind: "verse", book: +m[1], chapter: +m[2], verse: v ? +v[1] : null }; }
  if (/^\/community/.test(pathname)) return { kind: "community" };
  return { kind: "page" };
}

const ICON = { "devo-day": "☀", devo: "☀", devos: "☀", verse: "📖", community: "👥", page: "✦" };

// Titles, looked up from the site's own data (cached by data.json).
export async function describe(path) {
  const k = pathKind(path);
  try {
    if (k.kind === "devo" || k.kind === "devo-day") {
      const t = await data.json(`devotionals/${k.id}.json`);
      if (k.kind === "devo-day") {
        const d = (t.days || []).find((x) => x.day === k.day);
        return { title: t.title, sub: d ? `Day ${k.day}: ${d.title}` : `Day ${k.day}` };
      }
      return { title: t.title, sub: t.tagline || t.subtitle || "Devotional" };
    }
    if (k.kind === "devos") return { title: "Devotionals", sub: "Guided journeys and daily readings" };
    if (k.kind === "verse") {
      if (!data.meta()) await data.loadMeta();
      return { title: data.formatRef(k.book, k.chapter, k.verse), sub: "Read in Gather Bible" };
    }
    if (k.kind === "community") return { title: "Community", sub: "Open in Gather Bible" };
  } catch (e) { /* fall through */ }
  return { title: "Open in Gather Bible", sub: path === "/" ? "gatherbible.app" : "" };
}

export function linkCard(path, onRemove) {
  const k = pathKind(path);
  const title = el("strong", "…"), sub = el("span.cm-link-sub");
  const card = el("a.cm-link", { href: path }, el("span.cm-link-icon", { "aria-hidden": "true" }, ICON[k.kind]), el("span.cm-link-text", title, sub));
  describe(path).then((d) => { title.textContent = d.title; sub.textContent = d.sub || ""; sub.hidden = !d.sub; });
  if (!onRemove) return card;
  return el("div.cm-link-wrap", card, el("button.cm-link-x", { type: "button", "aria-label": "Remove link", onclick: onRemove }, "×"));
}

// A post or comment's text with our links tidied away, and their cards.
export function tidy(text, paraTag = "p.cm-body") {
  const { text: t, links } = splitLinks(text);
  return [t ? el(paraTag, withMentions(t)) : null, links.length ? el("div.cm-links", links.map((p) => linkCard(p))) : null];
}

// Reactions: one of these per person per post (choosing another switches it). "I prayed" is
// separate, on prayer requests. Older posts' "Amen" shows as 🙏.
export const REACTIONS = [["amen", "🙏", "Amen"], ["love", "❤️", "Love"], ["praise", "🙌", "Praise God"], ["encouraged", "💪", "Encouraged"]];

// Older API answers had only amens/prayed/reacted; make the newer shape from them.
export function reactionState(p) {
  const counts = { amen: 0, love: 0, praise: 0, encouraged: 0, prayed: 0, ...(p.counts || { amen: p.amens || 0, prayed: p.prayed || 0 }) };
  const reacted = p.reacted || [];
  const reaction = p.reaction !== undefined ? p.reaction : (REACTIONS.find(([k]) => reacted.includes(k)) || [null])[0];
  return { counts, reaction, prayed: reacted.includes("prayed") };
}
