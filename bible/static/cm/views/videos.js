// Videos: BibleProject's animated videos, played from their YouTube channel as they ask, with their
// credit under every player. Book overviews, Bible themes, word studies and How to Read the Bible.
import { el, clear, icon } from "../util.js";
import * as data from "../data.js";
import { overviewSheet } from "../everyday.js";

const GROUPS = [["themes", "Bible themes", "Big ideas traced through the whole story of the Bible."],
  ["words", "Word studies", "Key Hebrew and Greek words, and what they meant to the first readers."],
  ["howto", "How to read the Bible", "What the Bible is, how its stories, poems and letters work, and how to read them well."],
  ["books", "Books of the Bible", "An overview of every book: its shape, its flow and its main ideas."]];

export const thumb = (id) => `https://i.ytimg.com/vi/${encodeURIComponent(id)}/mqdefault.jpg`;

// Opens one video in the player sheet, with BibleProject's credit under it.
export function play(lib, v) { overviewSheet(v.title, { parts: [{ id: v.id, title: v.title }], credit: lib.credit, url: lib.url, title: v.title }); }

export function card(lib, v, sub) {
  return el("button.vd-card", { type: "button", onclick: () => play(lib, v), "aria-label": `Play ${v.title}` },
    el("span.vd-thumb", el("img", { src: thumb(v.id), alt: "", loading: "lazy", onerror: (e) => e.currentTarget.remove() }), el("span.vd-play", icon("play")), v.length ? el("span.vd-len", v.length) : null),
    el("span.vd-title", v.title), sub ? el("span.vd-sub", sub) : null);
}

// Videos that fit a topic or doctrine page.
export async function forTopic({ name, doctrine } = {}) {
  const lib = await data.videoLibrary();
  const n = String(name || "").toLowerCase().replace(/[^a-z ]/g, "").trim();
  const out = [];
  for (const g of ["themes", "words", "howto"]) for (const v of lib[g] || []) {
    if (doctrine && (v.doctrines || []).includes(doctrine)) out.push(v);
    else if (n && (v.topics || []).some((k) => n === k || n === k + "s" || n.startsWith(k + " ") || n === "the " + k)) out.push(v);
  }
  return { lib, list: [...new Map(out.map((v) => [v.id, v])).values()].slice(0, 6) };
}

export function watchSection(lib, list) {
  if (!list.length) return null;
  return el("section.vd-watch", el("h2", icon("video"), " Watch"),
    el("div.vd-row", list.map((v) => card(lib, v, "BibleProject"))),
    el("p.hint.video-credit", lib.credit));
}

export async function render(view, p) {
  const lib = await data.videoLibrary();
  const meta = data.meta();
  const q = ((p.q && p.q.get("q")) || "").trim().toLowerCase();
  const books = Object.entries(lib.books || {}).map(([b, parts]) => ({ id: parts[0].id, title: meta.books[b - 1], book: +b, parts }));
  const input = el("input.vd-search", { type: "search", placeholder: "Search videos, e.g. hope, temple, Psalms", value: q, "aria-label": "Search videos" });
  const body = el("div.vd-body");
  const draw = () => {
    const s = input.value.trim().toLowerCase();
    const hit = (v) => !s || v.title.toLowerCase().includes(s) || (v.topics || []).some((k) => k.includes(s));
    clear(body, GROUPS.map(([g, title, about]) => {
      const list = g === "books" ? books.filter(hit) : (lib[g] || []).filter(hit);
      if (!list.length) return null;
      return el("section.vd-group", el("h2", title), el("p.hint", about),
        el("div.vd-grid", list.map((v) => g === "books"
          ? el("button.vd-card", { type: "button", onclick: () => overviewSheet(v.title, { parts: v.parts, credit: lib.credit, url: lib.url }) },
              el("span.vd-thumb", el("img", { src: thumb(v.id), alt: "", loading: "lazy", onerror: (e) => e.currentTarget.remove() }), el("span.vd-play", icon("play")), v.parts.length > 1 ? el("span.vd-len", `${v.parts.length} parts`) : null),
              el("span.vd-title", `${v.title} overview`))
          : card(lib, v))));
    }));
    if (!body.children.length || ![...body.children].some(Boolean)) body.append(el("p.hint", "No videos match. Try a shorter word."));
  };
  input.addEventListener("input", () => { draw(); history.replaceState(null, "", input.value.trim() ? `/videos?q=${encodeURIComponent(input.value.trim())}` : "/videos"); });
  draw();
  clear(view, el("div.vd-page",
    el("header.vd-head", el("h1", "Videos"), el("p.hint", "Short animated videos from BibleProject that walk through the Bible's books, big themes and key words."), input),
    body,
    el("p.hint.video-credit", lib.credit, " ", el("a", { href: lib.url, target: "_blank", rel: "noopener" }, "bibleproject.com"))));
  return { title: "Videos" };
}
