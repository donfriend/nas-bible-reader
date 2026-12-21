// The reader: one chapter, with verse tools, cross-references, History, original words and topics.
import { welcomeCard } from "../help.js";
import { signedIn } from "../account.js";
import { $, $$, el, clear, toast, prefs, icon } from "../util.js";
import * as data from "../data.js";
import * as store from "../store.js";
import { go, syncDisplay } from "../main.js";
import { shareImage, Listener, overviewSheet, sheet } from "../everyday.js";
import { studySheet } from "../sheets.js";
import { renderNote, votdCard, countReadingDay } from "../common.js";

const INLINE_XREFS = 5;

export async function render(view, p, id, alive) {
  const meta = data.meta();
  if (p.home) {
    const last = (prefs.get("last", "") || "43/1").split("/").map(Number);
    const b = last[0] >= 1 && last[0] <= 66 ? last[0] : 43;
    const c = last[1] >= 1 && last[1] <= data.chapterCount(b) ? last[1] : 1;
    p = { ...p, book: b, chapter: c };
  }
  const { book, chapter } = p;
  // The reader also opens at "/" (the last chapter read), so other tools read the place from here.
  document.body.dataset.book = book; document.body.dataset.chapter = chapter;
  if (!(book >= 1 && book <= 66) || !(chapter >= 1 && chapter <= data.chapterCount(book))) {
    clear(view, el("section.panel", el("h1", "No such chapter"), el("p", el("a.btn", { href: "/" }, "Back to reading"))));
    return { title: "Not found" };
  }
  let code = p.q.get("t") || prefs.get("translation", "kjv");
  if (!meta.translations[code]) code = "kjv";
  if (p.q.get("t")) prefs.set("translation", code);
  let par = p.q.get("p") || "";
  if (!meta.translations[par] || par === code) par = "";

  const [verses, parallel, xrefs] = await Promise.all([
    data.chapter(code, book, chapter), par ? data.chapter(par, book, chapter) : Promise.resolve([]), data.xrefs(book, chapter),
  ]);
  if (!alive()) return {};
  prefs.set("last", `${book}/${chapter}`);
  const parMap = new Map(parallel);
  const name = data.bookName(book), title = `${name} ${chapter}`;
  const marks = store.chapterMarks(book, chapter);
  const qs = (t, pp) => { const s = new URLSearchParams(); if (t !== "kjv" || prefs.get("translation", "kjv") !== "kjv") s.set("t", t); if (pp) s.set("p", pp); const x = s.toString(); return x ? "?" + x : ""; };

  // ---------- read bar ----------
  const bookSel = el("select", { "aria-label": "Book", onchange: () => go(`/read/${bookSel.value}/1${qs(code, par)}`) },
    meta.books.map((b, i) => el("option", { value: i + 1, selected: i + 1 === book }, b)));
  const chSel = el("select", { "aria-label": "Chapter", onchange: () => go(`/read/${book}/${chSel.value}${qs(code, par)}`) },
    Array.from({ length: data.chapterCount(book) }, (_, i) => el("option", { value: i + 1, selected: i + 1 === chapter }, String(i + 1))));
  const tSel = el("select", { id: "t", "aria-label": "Translation", onchange: () => { prefs.set("translation", tSel.value); go(`/read/${book}/${chapter}${qs(tSel.value, par === tSel.value ? "" : par)}`, { replace: true }); } },
    Object.entries(meta.translations).map(([k, v]) => el("option", { value: k, selected: k === code }, v[1])));
  const pSel = el("select", { id: "p", "aria-label": "Compare with", onchange: () => go(`/read/${book}/${chapter}${qs(code, pSel.value)}`, { replace: true }) },
    el("option", { value: "" }, "No comparison"),
    Object.entries(meta.translations).filter(([k]) => k !== code).map(([k, v]) => el("option", { value: k, selected: k === par }, v[0])));
  const listenBtn = el("button", { type: "button", "data-listen": true, hidden: true, title: "Read this chapter aloud" }, "▶", el("span.rb-label", " Listen"));
  const videos = await data.videos(book);
  if (!alive()) return {};

  const readbar = el("div.readbar",
    el("form.chapnav", { onsubmit: (e) => e.preventDefault() }, bookSel, chSel),
    el("form.transform", { onsubmit: (e) => e.preventDefault() }, el("label.sr", { for: "t" }, "Translation"), tSel),
    el("div.tools.rb-actions", { role: "toolbar", "aria-label": "Reading options" },
      el("div.aa",
        el("button.aa-btn", { type: "button", "data-aa-toggle": true, "aria-expanded": "false", "aria-controls": "aa-menu", title: "Text size, theme and layout" },
          el("span", { "aria-hidden": "true" }, "Aa"), el("span.sr", "Display options")),
        el("div.aa-menu#aa-menu", { role: "dialog", "aria-label": "Display options", hidden: true },
          el("div.aa-row", el("span.aa-label", "Text size"), el("div.seg",
            el("button", { type: "button", "data-font": "-1", "aria-label": "Smaller text" }, el("span.aa-small", "A")),
            el("button", { type: "button", "data-font": "1", "aria-label": "Larger text" }, el("span.aa-big", "A")))),
          el("div.aa-row", el("span.aa-label", "Theme"), el("div.seg.seg-4",
            ["light", "sepia", "dark", "auto"].map((t) => el("button", { type: "button", "data-theme-set": t }, t[0].toUpperCase() + t.slice(1))))),
          el("div.aa-row", el("span.aa-label", "Layout"), el("div.seg",
            el("button", { type: "button", "data-layout-set": "verse" }, "Verses"), el("button", { type: "button", "data-layout-set": "para" }, "Paragraph"))))),
      listenBtn,
      el("div.aa.more",
        el("button.more-btn", { type: "button", "data-aa-toggle": true, "aria-expanded": "false", "aria-controls": "more-menu", title: "More reading options" },
          el("span", { "aria-hidden": "true" }, "⋯"), el("span.sr", "More reading options")),
        el("div.aa-menu.more-menu#more-menu", { role: "dialog", "aria-label": "More reading options", hidden: true },
          el("div.more-row", el("label", { for: "p" }, "Compare with"), pSel),
          el("button.more-item", { type: "button", "data-xrefs-toggle": true, "aria-pressed": "false" }, "Cross-references under each verse"),
          el("button.more-item", { type: "button", "data-history-open": true }, "History of this chapter"),
          el("button.more-item", { type: "button", "data-reading-toggle": true, "aria-pressed": "false" }, "Reading mode"),
          el("a.more-item", { href: "/help" }, "How to use The Holy Bible"),
          videos ? el("button.more-item", { type: "button", onclick: () => overviewSheet(name, videos) }, `▷ Watch the ${name} overview (BibleProject)`) : null))));

  // ---------- the chapter ----------
  const verseNodes = [];
  const list = el("div.verses");
  for (const [n, text] of verses) {
    const cls = ["verse"];
    if (marks.highlights.has(n)) cls.push("hl-" + marks.highlights.get(n));
    if (marks.bookmarks.has(n)) cls.push("is-bm");
    if (marks.notes.has(n)) cls.push("has-note");
    const rel = (xrefs[n] || []).slice(0, INLINE_XREFS);
    const node = el("div", { class: cls.join(" "), id: "v" + n, "data-v": n, tabindex: "0", role: "button", "aria-label": `Verse ${n}, select for study tools` },
      el("span.vtext", el("sup.vn", String(n)), text),
      el("span.marks", { "aria-hidden": "true" }, el("span.m-bm", "★"), el("span.m-note", "✎")),
      par && parMap.get(n) ? el("span.par", el("abbr", meta.translations[par][1]), " " + parMap.get(n)) : null,
      rel.length ? el("span.xrefs", { "aria-label": "Cross-references" }, rel.map(([lab, tb, tc, tv, tv2, note]) =>
        el("a", { href: `/read/${tb}/${tc}#v${tv}`, title: note || null, dataset: { ref: `${tb}/${tc}/${tv}`, to: String(tv2 || tv), note: note || "" } }, lab))) : null);
    verseNodes.push(node);
    list.appendChild(node);
    const nv = el("div.note-view", { id: "n" + n, hidden: !marks.notes.has(n) });
    if (marks.notes.has(n)) fillNote(nv, marks.notes.get(n));
    list.appendChild(nv);
  }
  // Things worth knowing about this chapter, right under its title: the book's overview video,
  // and history notes with any archaeological finds.
  let hist = null;
  try { hist = await data.history(book); } catch (e) { /* offline: no strip */ }
  if (!alive()) return {};
  const chNote = hist && hist.chapters && hist.chapters[String(chapter)];
  const finds = chNote && chNote.finds ? chNote.finds.length : 0;
  // A small marker on each verse an archaeological find relates to; tap it to read about the find.
  for (const f of (chNote && chNote.finds) || []) {
    for (const v of (f.verses || []).slice(0, 1)) {
      const node = verseNodes.find((n) => +n.dataset.v === v);
      if (!node) continue;
      let box = node.querySelector(".find-marks");
      if (!box) { box = el("span.find-marks"); node.querySelector(".vtext").after(box); }
      if ([...box.children].some((b) => b.dataset.find === f.name)) continue;
      box.appendChild(el("button.find-mark", { type: "button", "data-find": f.name, title: f.name, "aria-label": `Archaeology: ${f.name}`,
        onclick: (e) => { e.stopPropagation(); findPop(f, e.currentTarget); } }, "🏛 ", el("span", f.name)));
    }
  }
  function findPop(f, btn) {
    const s = sheet(f.name);
    s.body.append(el("p", f.what), f.why ? el("p", el("strong", "Why it matters: "), f.why) : null, f.where ? el("p.hint", "📍 ", f.where) : null,
      el("p", el("button", { type: "button", onclick: () => { s.close(); sheets.historyOpen(book, chapter, btn); } }, `History of ${title}`), " ",
        el("a.btn", { href: "/finds" }, "All archaeology")));
  }
  // Overview video and archaeology/History: chips under the title on phones and narrower
  // screens; on wide screens they sit at the top of the Study column instead (CSS decides).
  const chips = () => [
    videos ? el("button.ch-chip.ch-video", { type: "button", onclick: () => overviewSheet(name, videos) },
      el("span.ch-chip-icon", "▶"), el("span", el("strong", `Watch: ${name} overview`), el("small", "Animated video · BibleProject"))) : null,
    finds ? el("button.ch-chip.ch-dig", { type: "button", "data-history-open": true },
      el("span.ch-chip-icon", "🏛"), el("span", el("strong", `${finds} archaeological find${finds === 1 ? "" : "s"}`), el("small", chNote.title || "From this chapter's world")))
      : chNote ? el("button.ch-chip.ch-dig", { type: "button", "data-history-open": true },
        el("span.ch-chip-icon", "📜"), el("span", el("strong", "History"), el("small", chNote.title || "Background to this chapter"))) : null];
  const extras = el("div.ch-extras", chips());
  const article = el("article.scripture", { dataset: { book: String(book), chapter: String(chapter), code } },
    el("h1", title),
    el("p.trans-label", meta.translations[code][0] + (par ? " · compared with " + meta.translations[par][0] : "")),
    extras.children.length ? extras : null,
    list);

  // ---------- pager ----------
  const prev = chapter > 1 ? [book, chapter - 1] : book > 1 ? [book - 1, data.chapterCount(book - 1)] : null;
  const next = chapter < data.chapterCount(book) ? [book, chapter + 1] : book < 66 ? [book + 1, 1] : null;
  const pager = el("nav.pager", { "aria-label": "Chapters" },
    prev ? el("a.btn", { rel: "prev", href: `/read/${prev[0]}/${prev[1]}${qs(code, par)}`, "data-key-prev": true }, `← ${data.shortName(prev[0])} ${prev[1]}`) : el("span"),
    next ? el("a.btn", { rel: "next", href: `/read/${next[0]}/${next[1]}${qs(code, par)}`, "data-key-next": true }, `${data.shortName(next[0])} ${next[1]} →`) : null);

  // ---------- study panel, verse tools and sheets ----------
  const panel = el("aside.studypanel#studypanel", { "aria-label": "Study panel" },
    el("div.sp-empty", extras.children.length ? el("div.sp-extras", chips()) : null, el("h2", "Study"),
      el("p", signedIn() ? "Tap a verse to bookmark it, highlight it, write a note or see related verses. Cross-references and History open here, beside the text."
        : "Tap a verse to see related verses, original words and topics, or to copy and share it. Cross-references and History open here, beside the text."),
      signedIn() ? null : el("p.hint", el("a", { href: "/signup" }, "Create a free account"), " to bookmark, highlight, take notes and follow reading plans on all your devices."),
      el("p", el("button", { type: "button", "data-history-open": true }, `History of ${title}`))));

  // Verse tools: a slim bar of icon buttons (one scrolling row on phones); highlight colours and
  // the note editor open only when asked for.
  const tool = (act, ic, label, attrs = {}) => el("button.ab-tool", { type: "button", "data-act": act, "aria-label": attrs.aria || label, title: attrs.title || label, ...attrs.more },
    icon(ic), el("span.ab-lbl", label));
  const abRef = el("strong#ab-ref");
  const abBm = tool("bookmark", "bm", "Bookmark");
  const abHl = tool("hl-menu", "hl", "Highlight", { more: { "aria-expanded": "false", "aria-controls": "ab-colors" } });
  const colors = el("div.ab-pop#ab-colors", { hidden: true, role: "group", "aria-label": "Highlight colour" },
    store.COLORS.map((c) => el("button", { type: "button", class: `sw sw-${c}`, "data-act": "hl", "data-color": c, "aria-label": "Highlight " + c })),
    el("button.sw.sw-none", { type: "button", "data-act": "hl", "data-color": "", "aria-label": "Remove highlight" }, "⌀"));
  const noteText = el("textarea#note-text", { rows: 4, maxlength: store.MAX_NOTE });
  const noteTags = el("input#note-tags", { type: "text", maxlength: 400, autocomplete: "off", placeholder: "faith prayer promises" });
  const noteForm = el("form.ab-note#ab-note", { hidden: true },
    el("label", { for: "note-text" }, "Note ", el("span.hint", "References like “Rom 8:28” become links.")), noteText,
    el("label", { for: "note-tags" }, "Tags ", el("span.hint", "separate with spaces or commas")), noteTags,
    el("div.ab-row", el("button.primary", { type: "submit" }, "Save note"),
      el("button", { type: "button", "data-act": "note-delete" }, "Delete note"), el("button", { type: "button", "data-act": "note-cancel" }, "Cancel")));
  const listenFrom = tool("listen-from", "play", "Listen", { aria: "Listen from this verse", more: { hidden: true } });
  const saveLink = el("a.ab-tool.ab-save", { href: `/signup?next=${encodeURIComponent(location.pathname)}`, title: "Bookmark, highlight or add a note: create a free account",
    "aria-label": "Save: create a free account to bookmark, highlight and add notes" }, icon("star"), el("span.ab-lbl", "Save"));
  const bar = el("div.actionbar#actionbar", { hidden: true, role: "dialog", "aria-label": "Verse tools" },
    el("div.ab-head", el("button.ab-ref", { type: "button", "data-act": "close", "aria-label": "Close verse tools" }, abRef, el("span.ab-x", { "aria-hidden": "true" }, "✕"))),
    el("div.ab-tools", ...(signedIn() ? [abHl, abBm, tool("note", "note", "Note")] : [saveLink]),
      tool("share", "share", "Share", { aria: "Share as image" }),
      tool("copy", "copy", "Copy"),
      listenFrom,
      signedIn() ? tool("post", "people", "Post", { aria: "Post to friends" }) : null,
      tool("related", "related", "Related", { aria: "Related verses" }),
      tool("original", "words", "Words", { aria: "Original words", title: "Hebrew, Aramaic or Greek words of this verse" }),
      tool("topics", "topics", "Topics", { title: "Topics and doctrines that include this verse" }),
      tool("link", "link", "Link", { aria: "Copy link" })),
    colors, noteForm);

  const sheets = studySheet();      // #hmodal (History) and #smodal (original words, topics)

  clear(view, el("div.reader", el("div.reader-main", welcomeCard(), readbar, await votdCard(true), article, pager), panel), bar, sheets.history.node, sheets.study.node);
  if (window.HolyTour) window.HolyTour.resume();
  document.body.className = "page-read";
  for (const id of ["actionbar", "xmodal", "hmodal", "smodal"]) { const n = document.getElementById(id); if (n) panel.appendChild(n); }
  syncDisplay();
  // When a section opens in the docked panel (wide screens), bring it into view there.
  const panelWatch = new MutationObserver((muts) => {
    if (getComputedStyle(panel).display === "contents") return;
    for (const m of muts) if (m.target.parentNode === panel && !m.target.hidden) setTimeout(() => m.target.scrollIntoView({ block: "nearest", behavior: "smooth" }), 30);
  });
  panelWatch.observe(panel, { subtree: true, attributes: true, attributeFilter: ["hidden"] });

  // ---------- selection and the verse tools ----------
  let current = null;
  const vnum = () => +current.dataset.v;
  const verseText = (node) => { const t = $(".vtext", node).cloneNode(true); $("sup", t).remove(); return t.textContent.trim(); };
  const refText = (v) => `${title}:${v}`;
  function select(node) {
    if (document.documentElement.getAttribute("data-reading") === "1") {
      toast("Reading mode is on. Choose “Exit reading mode” at the top to use bookmarks, notes and other verse tools."); return;
    }
    if (current) current.classList.remove("selected");
    current = node; node.classList.add("selected");
    abRef.textContent = refText(node.dataset.v);
    setBm(node.classList.contains("is-bm"));
    noteForm.hidden = true; colors.hidden = true; abHl.setAttribute("aria-expanded", "false"); bar.hidden = false;
    keepVisible(node);
  }
  function setBm(on) {
    abBm.classList.toggle("is-on", on); abBm.setAttribute("aria-pressed", String(on));
    abBm.querySelector(".ab-lbl").textContent = on ? "Saved" : "Bookmark";
  }
  // On phones the bar floats over the text: make sure the chosen verse isn't hidden under it.
  function keepVisible(node) {
    if (getComputedStyle(panel).display !== "contents") return;
    requestAnimationFrame(() => {
      const top = bar.getBoundingClientRect().top, r = node.getBoundingClientRect();
      if (r.bottom > top - 12) window.scrollBy(0, Math.min(r.bottom - top + 24, r.top - 80));
      else if (r.top < 70) window.scrollBy(0, r.top - 90);
    });
  }
  function closeBar() { if (current) current.classList.remove("selected"); current = null; bar.hidden = true; }
  list.addEventListener("click", (e) => {
    const node = e.target.closest(".verse");
    if (!node || e.target.closest("a")) return;
    current === node ? closeBar() : select(node);
  });
  list.addEventListener("keydown", (e) => {
    const node = e.target.closest(".verse");
    if (node && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); select(node); }
  });
  function copy(text, msg) {
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(() => toast(msg), () => window.prompt("Copy:", text));
    else window.prompt("Copy:", text);
  }
  function fillNote(nv, rec) {
    clear(nv, el("div.note-body", renderNote(rec.note)),
      el("div.note-tags", (rec.tags || "").split(",").filter(Boolean).map((t) => [el("a", { href: "/study?tab=notes&tag=" + encodeURIComponent(t) }, "#" + t), " "])));
  }
  function saveNote(text, tags) {
    const v = vnum();
    try {
      const rec = store.saveNote(book, chapter, v, text, tags);
      const nv = $("#n" + v, list);
      if (rec) { fillNote(nv, rec); nv.hidden = false; current.classList.add("has-note"); toast("Note saved"); countReadingDay(); }
      else { clear(nv); nv.hidden = true; current.classList.remove("has-note"); toast("Note deleted"); }
      noteForm.hidden = true;
    } catch (e) { toast(e.message); }
  }
  noteForm.addEventListener("submit", (e) => { e.preventDefault(); saveNote(noteText.value, noteTags.value); });

  bar.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-act]");
    if (!b) return;
    const act = b.dataset.act;
    if (act === "close") { closeBar(); return; }
    if (!current) return;
    const v = vnum();
    try {
      if (act === "bookmark") {
        const on = store.toggleBookmark(book, chapter, v);
        current.classList.toggle("is-bm", on); setBm(on);
        toast(on ? "Bookmarked" : "Bookmark removed");
      } else if (act === "hl-menu") {
        colors.hidden = !colors.hidden; noteForm.hidden = true; b.setAttribute("aria-expanded", String(!colors.hidden));
      } else if (act === "hl") {
        const c = store.setHighlight(book, chapter, v, b.dataset.color || null);
        current.className = current.className.replace(/\bhl-\w+/g, "").trim();
        if (c) current.classList.add("hl-" + c);
        colors.hidden = true; abHl.setAttribute("aria-expanded", "false");
      } else if (act === "note") {
        const n = store.chapterMarks(book, chapter).notes.get(v) || { note: "", tags: "" };
        noteText.value = n.note; noteTags.value = (n.tags || "").split(",").filter(Boolean).join(" ");
        colors.hidden = true; noteForm.hidden = false; noteText.focus();
      } else if (act === "note-cancel") noteForm.hidden = true;
      else if (act === "note-delete") saveNote("", "");
      else if (act === "copy") copy(`“${verseText(current)}” — ${refText(v)} (${code.toUpperCase()})`, "Verse copied");
      else if (act === "link") copy(`${location.origin}/read/${book}/${chapter}#v${v}`, "Link copied");
      else if (act === "share") shareImage(current, title, meta.translations[code][0], verseText);
      else if (act === "post") {
        const s = sheet("Post to friends");
        import("./community.js").then((m) => s.body.appendChild(m.composer(() => { s.close(); }, { kind: "verse",
          data: { book, chapter, verse: +v, text: verseText(current), ref: refText(v), translation: code } })));
      }
      else if (act === "listen-from") listener && listener.start(current);
      else if (act === "related") {
        const a = el("a", { href: `/read/${book}/${chapter}#v${v}`, dataset: { ref: `${book}/${chapter}/${v}`, to: String(v) } }, refText(v));
        document.body.appendChild(a); a.click(); a.remove();
      } else if (act === "original") sheets.original(book, chapter, v, b);
      else if (act === "topics") sheets.topics(book, chapter, v, b);
    } catch (err) { toast(err.message || String(err)); }
  });

  // History
  view.addEventListener("click", (e) => { const b = e.target.closest("[data-history-open]"); if (b) sheets.historyOpen(book, chapter, b); });

  // ---------- verse targets (#v16 or #v16-18) ----------
  function markTarget() {
    $$(".verse.target", list).forEach((n) => n.classList.remove("target"));
    const m = /^#v(\d+)(?:-(\d+))?$/.exec(location.hash);
    if (!m) return;
    const a = +m[1], z = +(m[2] || m[1]);
    for (let i = a; i <= z; i++) { const n = document.getElementById("v" + i); if (n) n.classList.add("target"); }
    const first = document.getElementById("v" + a);
    if (first) setTimeout(() => first.scrollIntoView({ block: "center" }), 30);
  }
  markTarget();
  window.addEventListener("nbr:hash", markTarget);

  // ---------- keys ----------
  const onKey = (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target || {}).tagName || "")) return;
    if (!$("#xmodal").hidden || !$("#hmodal").hidden || !$("#smodal").hidden) return;
    if (e.key === "ArrowLeft" && prev) go(`/read/${prev[0]}/${prev[1]}${qs(code, par)}`);
    if (e.key === "ArrowRight" && next) go(`/read/${next[0]}/${next[1]}${qs(code, par)}`);
    if (e.key === "Escape") closeBar();
    if (e.key === "/") { e.preventDefault(); go("/search"); }
  };
  document.addEventListener("keydown", onKey);

  // ---------- listen ----------
  const recorded = code === "kjv" ? { book, chapter } : null;
  const listener = Listener.available(recorded) ? new Listener(verseNodes, verseText, listenBtn, next ? `/read/${next[0]}/${next[1]}${qs(code, par)}` : null, recorded) : null;
  if (listener) { listenBtn.hidden = false; listenFrom.hidden = false; }

  // ---------- reading streak: a chapter counts after 20 seconds on it ----------
  const timer = setTimeout(() => { if (countReadingDay()) toast("Marked as read. It counts towards your reading streak."); }, 20000);

  return {
    title, handlesHash: true,
    cleanup() {
      clearTimeout(timer);
      panelWatch.disconnect();
      sheets.destroy();
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("nbr:hash", markTarget);
      if (listener) listener.stop();
      const main = $("#main");
      if (main && document.getElementById("xmodal")) main.appendChild(document.getElementById("xmodal"));
    },
  };
}


