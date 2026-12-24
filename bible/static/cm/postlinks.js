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
  if (/^\/community/.test(pathname)) { const id = (/[?&]post=(\d+)/.exec(p) || [])[1]; return id ? { kind: "post", id: +id } : { kind: "community" }; }
  if (/^\/talks\/?$/.test(pathname)) return { kind: "talk", id: (/^([a-z]+-\d+)$/.exec(hash) || [])[1] || null };
  if (/^\/lamp/.test(pathname)) return { kind: "lamp" };
  m = /^\/studies\/([a-z0-9-]+)(?:\/(\d{1,2}))?\/?$/.exec(pathname);
  if (m) return { kind: "study", id: m[1], session: m[2] ? +m[2] : null };
  return { kind: "page" };
}

const ICON = { study: "📚", "devo-day": "🌅", devo: "🌅", devos: "🌅", verse: "📖", community: "👥", talk: "🎧", lamp: "🪔", page: "✦" };
const KICKER = { study: "Bible study", "devo-day": "Devotional", devo: "Devotional", devos: "Devotionals", verse: "Verse", community: "Community", talk: "Talk", lamp: "Lamp", page: "Gather Bible" };
const PHOTOS = ["morning", "afternoon", "evening", "night", "still", "path", "dock", "snow", "coast", "olive", "church", "window"];
const VERSE_PHOTOS = ["window", "olive", "path", "dock", "coast", "journal", "morning", "still"];
// The same picture for the same link every time.
export function photoFor(path) {
  const k = pathKind(path);
  if (k.kind === "talk") return "cafe";
  if (k.kind === "community") return "gathering";
  if (k.kind === "lamp") return "evening";
  let h = 0; for (const ch of String(path)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const list = k.kind === "verse" ? VERSE_PHOTOS : PHOTOS;
  return list[h % list.length];
}

// Titles, looked up from the site's own data (cached by data.json).
export async function describe(path) {
  const k = pathKind(path);
  try {
    if (k.kind === "devo" || k.kind === "devo-day") {
      const t = await data.json(`devotionals/${k.id}.json`);
      const days = (t.days || []).length;
      if (k.kind === "devo-day") {
        const d = (t.days || []).find((x) => x.day === k.day);
        return { title: d ? d.title : `Day ${k.day}`, sub: `${t.title} · Day ${k.day} of ${days}`, text: d ? (d.theme || d.question || "") : t.subtitle || "",
          meta: [d && typeof d.reading === "string" ? d.reading : d && d.reading && d.reading.ref, d && d.audio ? "🔊 Audio" : null].filter((x) => typeof x === "string" && x.trim()) };
      }
      return { title: t.title, sub: t.subtitle || t.tagline || "Devotional", text: t.lede || "", meta: [days ? `${days} days` : null, (t.days || []).some((x) => x.audio) ? "🔊 Audio" : null].filter(Boolean) };
    }
    if (k.kind === "devos") return { title: "Devotionals", sub: "Guided journeys and daily readings", text: "Journeys for hard seasons, classic daily readings and more." };
    if (k.kind === "verse") {
      if (!data.meta()) await data.loadMeta();
      let text = "";
      try { const vs = await data.verses("kjv", k.book, k.chapter, k.verse || 1, k.verse ? k.verse : 3); text = vs.map((x) => x[1]).join(" "); } catch (e) { /* offline */ }
      return { title: data.formatRef(k.book, k.chapter, k.verse), sub: "Read it in Gather Bible", quote: text };
    }
    if (k.kind === "talk") {
      const t = await data.json("talks.json");
      const ep = k.id && t.episodes.find((e) => e.id === k.id);
      if (ep) return { title: ep.title, sub: t.shows[ep.show].title, text: t.shows[ep.show].about, meta: [ep.ref, `${Math.floor(ep.seconds / 60)}:${String(ep.seconds % 60).padStart(2, "0")}`].filter(Boolean), audio: ep.audio };
      return { title: "Talks", sub: "Short conversations about Jesus", text: "Good News Talks and A Fair Question, to listen to anywhere." };
    }
    if (k.kind === "study") {
      const lib = await data.contentFile("studies.json");
      const st = (lib.studies || []).find((x) => x.id === k.id);
      if (st) {
        const who = ((lib.audiences || []).find((a) => a[0] === st.audience) || [, ""])[1];
        const ses = k.session && st.sessions[k.session - 1];
        return ses ? { title: ses.title, sub: `${st.title} · Session ${k.session} of ${st.sessions.length}`, text: ses.intro || "", meta: [ses.ref].filter(Boolean) }
          : { title: st.title, sub: [who, `${st.sessions.length} sessions`].filter(Boolean).join(" · "), text: st.about || "" };
      }
    }
    if (k.kind === "lamp") return { title: "Lamp", sub: "A path through Scripture that fits you", text: "Five quick questions, a word for how you feel today, and help when you don’t know which way to go." };
    if (k.kind === "community") return { title: "Community", sub: "Friends and church, together", text: "Share verses, pray for each other and grow together." };
  } catch (e) { /* fall through */ }
  return { title: "Gather Bible", sub: path === "/" ? "gatherbible.app" : "Open in Gather Bible" };
}

// A shared link as a picture card: a photo with what it is, then a line or two about it.
export function linkCard(path, onRemove) {
  const k = pathKind(path);
  if (k.kind === "post") return sharedPost(path, k.id, onRemove);
  const title = el("strong.cm-link-title", "…"), sub = el("span.cm-link-sub"), body = el("span.cm-link-body"), meta = el("span.cm-link-meta");
  const card = el("a.cm-link.cm-link-rich", { href: path },
    el("span.cm-link-art", { "data-photo": photoFor(path), "aria-hidden": "true" },
      el("span.cm-link-kicker", el("span", ICON[k.kind] || "✦"), KICKER[k.kind] || "Gather Bible")),
    el("span.cm-link-text", title, sub, body, meta));
  describe(path).then((d) => {
    title.textContent = d.title; sub.textContent = d.sub || ""; sub.hidden = !d.sub;
    if (d.quote) body.append(el("q", d.quote.length > 180 ? d.quote.slice(0, 177).trim() + "…" : d.quote));
    else if (d.text) body.textContent = d.text.length > 160 ? d.text.slice(0, 157).trim() + "…" : d.text;
    body.hidden = !d.quote && !d.text;
    (d.meta || []).forEach((m) => meta.append(el("span.cm-link-chip", m)));
    meta.hidden = !(d.meta || []).length;
    if (d.audio) {
      const play = el("button.cm-link-play", { type: "button", "aria-label": `Play ${d.title}`, onclick: (e) => { e.preventDefault(); e.stopPropagation();
        import("./miniplayer.js").then((mp) => mp.play({ src: d.audio, title: `${d.sub}: ${d.title}`, href: "/talks" })).catch(() => {}); } }, "▶");
      card.querySelector(".cm-link-art").append(play);
    }
  });
  if (!onRemove) return card;
  return el("div.cm-link-wrap", card, el("button.cm-link-x", { type: "button", "aria-label": "Remove link", onclick: onRemove }, "×"));
}

// Links to other sites: "https://…", or a plain address like google.com or www.example.org/page.
const EXT = /(^|[\s(])((?:https?:\/\/[^\s<>"]+)|(?:www\.)?(?:[a-z0-9-]+\.)+(?:com|org|net|io|app|co|edu|gov|us|uk|ca|au|church|tv|me|info|bible|ly|be|gl|news|blog|page|link|so|fm)(?:\/[^\s<>"]*)?)(?=$|[\s)])/gi;
// Pure: the first outside link in some text, and the text with that link taken out when it's at the very
// end (or is all there is), as Facebook does once the preview shows. Our own links are left to splitLinks.
export function firstExternal(text) {
  const t = String(text || "");
  for (const m of t.matchAll(EXT)) {
    let url = m[2].replace(/[.,;:!?]+$/, "");
    if (/gatherbible\.app|nas-bible-reader\.pages\.dev/i.test(url)) continue;
    if (/@/.test(url) || (m.index > 0 && t[m.index + m[1].length - 1] === "@")) continue;
    const full = /^https?:\/\//i.test(url) ? url : "https://" + url;
    const start = m.index + m[1].length, end = start + url.length;
    const atEnd = !t.slice(end).replace(/[.,;:!?]/g, "").trim();
    return { url: full, text: atEnd ? t.slice(0, start).trim() : t };
  }
  return null;
}

// A preview of a page on another site: its picture, title, a line and the site, from /v1/unfurl.
const previews = new Map();
export function extCard(url, onRemove) {
  const art = el("span.cm-ext-art", { hidden: true }), title = el("strong.cm-link-title", url.replace(/^https?:\/\/(www\.)?/i, "").slice(0, 80)),
    desc = el("span.cm-link-body", { hidden: true }), site = el("span.cm-ext-site", (() => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch (e) { return ""; } })());
  const card = el("a.cm-link.cm-ext", { href: url, target: "_blank", rel: "noopener noreferrer nofollow ugc" }, art, el("span.cm-link-text", site, title, desc));
  if (!previews.has(url)) previews.set(url, import("./account.js").then((a) => a.api(`/v1/unfurl?url=${encodeURIComponent(url)}`)).catch(() => null));
  previews.get(url).then((d) => {
    if (!d) return;
    if (d.title) title.textContent = d.title;
    if (d.site) site.textContent = d.site;
    if (d.description) { desc.textContent = d.description; desc.hidden = false; }
    if (d.image) import("./account.js").then((a) => {
      const img = el("img", { src: `${a.API}/v1/unfurl/img?u=${encodeURIComponent(d.url)}`, alt: "", loading: "lazy", decoding: "async" });
      img.addEventListener("load", () => { art.hidden = false; card.classList.add("has-art"); }, { once: true });
      art.appendChild(img);
    });
  });
  if (!onRemove) return card;
  return el("div.cm-link-wrap", card, el("button.cm-link-x", { type: "button", "aria-label": "Remove preview", onclick: onRemove }, "×"));
}

// A shared post: the original, small, inside the new one (as far as the reader may see it).
function sharedPost(path, id, onRemove) {
  const box = el("a.cm-shared", { href: path }, el("span.hint", "Loading the shared post…"));
  import("./account.js").then((a) => a.api(`/v1/posts/${id}`)).then(async ({ post: o }) => {
    const { avatar } = await import("./avatar.js");
    const who = o.team && o.church ? `${o.team.name} · ${o.church.name}` : o.author.name;
    const text = String(o.body || "");
    const photo = ((o.data && o.data.photos) || [])[0];
    box.replaceChildren(...[
      el("span.cm-shared-head", avatar(o.author), el("strong", who), o.kind === "prayer" ? el("span.hint", " · Prayer request") : null),
      text ? el("span.cm-shared-text", text.length > 280 ? text.slice(0, 277).trim() + "…" : text) : null,
      photo ? el("img.cm-shared-photo", { src: `${(await import("./account.js")).API}/v1/posts/photo/${photo}`, alt: "", loading: "lazy" }) : null].filter(Boolean));
  }).catch(() => box.replaceChildren(el("span.hint", "This post isn't available. It may have been deleted, or it's only shared with some people.")));
  if (!onRemove) return box;
  return el("div.cm-link-wrap", box, el("button.cm-link-x", { type: "button", "aria-label": "Remove", onclick: onRemove }, "×"));
}

// A post or comment's text with our links tidied away, and their cards; the first outside link gets a preview.
export function tidy(text, paraTag = "p.cm-body", { previews: showPreview = true } = {}) {
  const { text: t0, links } = splitLinks(text);
  const ext = showPreview ? firstExternal(t0) : null;
  const t = ext ? ext.text : t0;
  return [t ? el(paraTag, withMentions(t)) : null, links.length ? el("div.cm-links", links.map((p) => linkCard(p))) : null,
    ext ? el("div.cm-links", extCard(ext.url)) : null];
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
