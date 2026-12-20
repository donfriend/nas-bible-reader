// The History sheet (#hmodal) and the study sheet (#smodal: original words, word entries, topics).
// On wide screens the reader docks both into the study panel beside the text; on phones they are sheets.
import { $, $$, el, clear, safeDefinition } from "./util.js";
import * as data from "./data.js";
import { refLink, credit } from "./common.js";

function shell(id, extraClass, titleId, withBack) {
  const title = el("h2", { id: titleId }, extraClass ? "Study" : "History");
  const body = el("div.hmodal-body", { id: titleId.replace("title", "body"), tabindex: "-1" });
  const back = withBack ? el("button.hm-close.sm-back", { type: "button", "data-sm-back": true, hidden: true, "aria-label": "Back" }, "‹") : null;
  const close = el("button.hm-close", { type: "button", "aria-label": "Close", "data-close": true }, "×");
  const node = el("div", { class: "hmodal" + (extraClass ? " " + extraClass : ""), id, hidden: true },
    el("div.hmodal-backdrop", { "data-close": true }),
    el("div.hmodal-box", { role: "dialog", "aria-modal": "true", "aria-labelledby": titleId },
      el("div.hmodal-head", back, title, close), body));
  return { node, title, body, back, close };
}

export function studySheet() {
  const root = document.documentElement;
  const hm = shell("hmodal", "", "hm-title", false);
  const sm = shell("smodal", "smodal", "sm-title", true);
  let hmLast = null, smLast = null, smStack = [];

  const openSheet = (s) => { s.node.hidden = false; root.classList.add("hm-open"); };
  const closeSheet = (s, last) => {
    s.node.hidden = true;
    if (hm.node.hidden && sm.node.hidden) root.classList.remove("hm-open");
    if (last && document.contains(last)) last.focus();
  };
  $$("[data-close]", hm.node).forEach((b) => b.addEventListener("click", () => closeSheet(hm, hmLast)));
  $$("[data-close]", sm.node).forEach((b) => b.addEventListener("click", () => { smStack = []; closeSheet(sm, smLast); }));
  const onKey = (e) => {
    if (e.key !== "Escape") return;
    const xm = $("#xmodal");
    if (xm && !xm.hidden) return;              // the pop-up closes first
    if (!sm.node.hidden) { smStack = []; closeSheet(sm, smLast); }
    else if (!hm.node.hidden) closeSheet(hm, hmLast);
  };
  document.addEventListener("keydown", onKey, true);

  // ---------- History ----------
  const sources = (list) => !list || !list.length ? null : el("details.hm-sources", el("summary", `Sources (${list.length})`),
    el("ul", list.map((s) => el("li", el("a", { href: s.url, target: "_blank", rel: "noopener noreferrer" }, s.title)))));
  const note = (n, heading) => el("section.hm-note",
    heading ? el("h3", heading) : null,
    el("p", n.text),
    n.finds && n.finds.length ? [el("h4", n.finds.length === 1 ? "Archaeological find" : "Archaeological finds"),
      n.finds.map((f) => el("div.hm-find", el("strong", f.name), el("p", f.what),
        f.why ? el("p.hm-why", f.why) : null, f.where ? el("p.hm-where", "Where it is now: " + f.where) : null))] : null,
    sources(n.sources));

  async function historyOpen(book, chapter, btn) {
    hmLast = btn; openSheet(hm);
    hm.title.textContent = "History"; clear(hm.body, "Loading…"); hm.close.focus();
    try {
      const r = await data.history(book);
      hm.title.textContent = `History · ${data.bookName(book)} ${chapter}`;
      clear(hm.body);
      const ch = r.chapters && r.chapters[chapter];
      if (ch) hm.body.appendChild(note(ch, ch.title));
      else hm.body.appendChild(el("p.hint", "No notes for this chapter yet. The background to the whole book is below."));
      if (r.book) hm.body.appendChild(note(r.book, "About this book"));
      if (r.credit) hm.body.appendChild(el("p.hm-credit", r.credit));
      hm.body.scrollTop = 0;
    } catch (e) { clear(hm.body, "Couldn't load the history notes."); }
  }

  // ---------- study sheet ----------
  async function smRender(v) {
    sm.back.hidden = smStack.length < 2;
    sm.title.textContent = v.title; clear(sm.body, "Loading…");
    try {
      const r = await v.load();
      if (smStack[smStack.length - 1] !== v) return;
      clear(sm.body); v.draw(r); sm.body.scrollTop = 0;
    } catch (e) { console.warn(e); clear(sm.body, v.fail); }
  }
  const smPush = (v) => { smStack.push(v); smRender(v); };
  function smOpen(v, btn) { smLast = btn || null; smStack = []; openSheet(sm); smPush(v); sm.close.focus(); }
  sm.back.addEventListener("click", () => { smStack.pop(); smRender(smStack[smStack.length - 1]); });

  const meta = () => data.meta();
  const entryView = (sid, lemma) => ({
    title: lemma ? `${lemma} · ${sid}` : sid,
    load: () => data.lexEntry(sid).then((e) => { if (!e) throw new Error("none"); return e; }),
    fail: `No dictionary entry for ${sid}.`,
    draw: (e) => {
      const hebrew = sid[0] === "H";
      sm.title.textContent = `${e.lemma || sid} · ${sid}`;
      sm.body.appendChild(el("div.ow-entry-head",
        el("p.ow-lemma", { lang: hebrew ? "he" : "grc", dir: hebrew ? "rtl" : "ltr" }, e.lemma),
        el("p.ow-sub", [e.translit, e.gloss].filter(Boolean).join(" · ")),
        el("p.hint", `${hebrew ? "Hebrew" : "Greek"} · used ${e.n} time${e.n === 1 ? "" : "s"} in ${e.nv} verse${e.nv === 1 ? "" : "s"}`)));
      if (e.rend && e.rend.length) {
        sm.body.appendChild(el("h4.ow-h", "How it's translated"));
        sm.body.appendChild(el("p.ws-chips", e.rend.map(([t, n]) => [el("span.ws-chip", t + " ", el("small", String(n))), " "])));
      }
      if (e.def) { sm.body.appendChild(el("h4.ow-h", "Dictionary")); sm.body.appendChild(el("div.ws-def.ow-def", safeDefinition(e.def))); }
      sm.body.appendChild(el("h4.ow-h", "Where else it's used"));
      sm.body.appendChild(el("ul.ow-uses", (e.uses || []).slice(0, 12).map(([b, c, v, g]) =>
        el("li", refLink(data.formatRef(b, c, v), b, c, v), el("span.ws-gloss", ` “${g}”`)))));
      sm.body.appendChild(el("p", el("a.btn", { href: "/word/" + sid }, e.nv > 12 ? `See all ${e.nv.toLocaleString()} verses` : "Open the full word study")));
      sm.body.appendChild(el("p.hm-credit", "Words and lexicon: ", el("a", { href: meta().credits.words_url, target: "_blank", rel: "noopener noreferrer" }, "STEP Bible"),
        " (Tyndale House Cambridge), CC BY 4.0."));
    },
  });

  const originalView = (b, c, v) => ({
    title: "Original words",
    load: async () => {
      const w = await data.words(b, c);
      const words = [...(v === 1 && w.v["0"] ? w.v["0"].map((x) => [...x, true]) : []), ...(w.v[String(v)] || [])];
      if (!words.length) throw new Error("none");
      const grams = await Promise.all(words.map((x) => data.grammar(x[6], x[4])));
      return { words, grams, lex: w.lex };
    },
    fail: "Couldn't load the original words for this verse.",
    draw: ({ words, grams, lex }) => {
      sm.title.textContent = `Original words · ${data.formatRef(b, c, v)}`;
      const greek = words[words.length - 1][6] === "G";
      sm.body.appendChild(el("p.hint", `${greek ? "Greek" : "Hebrew"} · tap a word to see its meaning and where else it's used.`));
      const list = el("ol", { class: "ow-words" + (greek ? "" : " is-hebrew") });
      let titleShown = false;
      words.forEach((w, i) => {
        const [word, translit, gloss, strong, , flag, lang, isTitle] = w;
        if (isTitle && !titleShown) { list.appendChild(el("li.ow-group", "Psalm title")); titleShown = true; }
        if (!isTitle && titleShown) { list.appendChild(el("li.ow-group", "Verse")); titleShown = false; }
        const lx = lex[strong] || lex[(strong || "").replace(/[A-Za-z]$/, "")];
        const meaning = lx && lx[1] && lx[1] !== gloss ? lx[1] : "";
        const btn = el("button.ow-btn", { type: "button", disabled: !strong },
          el("span.ow-orig", { lang: lang === "G" ? "grc" : "he", dir: lang === "G" ? "ltr" : "rtl" }, word),
          el("span.ow-tr", translit), el("span.ow-gloss", gloss),
          el("span.ow-meta", [strong, meaning].filter(Boolean).join(" · ")),
          grams[i] ? el("span.ow-gram", grams[i]) : null,
          flag ? el("span.ow-note", flag) : null);
        if (strong) btn.addEventListener("click", () => smPush(entryView(strong, lx && lx[0])));
        list.appendChild(el("li.ow-word", btn));
      });
      sm.body.appendChild(list);
      sm.body.appendChild(el("p.hm-credit", "Words, glosses and grammar: ", el("a", { href: meta().credits.words_url, target: "_blank", rel: "noopener noreferrer" }, "STEP Bible"),
        " (Tyndale House Cambridge), ", el("a", { href: "https://creativecommons.org/licenses/by/4.0/", target: "_blank", rel: "noopener noreferrer" }, "CC BY 4.0"), ". Changes are listed in scripts/words/build.py."));
    },
  });

  const topicsView = (b, c, v) => ({
    title: "Topics",
    load: async () => {
      const [idx, docs] = await Promise.all([data.topicsForBook(b), data.doctrines()]);
      const rows = idx[`${c}:${v}`] || [];
      const full = await Promise.all(rows.map(async ([tid, name, subs]) => {
        const t = await data.topic(tid);
        return { tid, name, t, labels: t ? subs.map((i) => t.subs[i] && t.subs[i].label).filter(Boolean) : [] };
      }));
      return { full, docs };
    },
    fail: "Couldn't load the topics for this verse.",
    draw: ({ full, docs }) => {
      sm.title.textContent = `Topics · ${data.formatRef(b, c, v)}`;
      if (!full.length) sm.body.appendChild(el("p", "This verse isn't listed under any topic yet."));
      sm.body.appendChild(el("ul.vt-list", full.map(({ tid, name, t, labels }) => {
        const ds = docs.filter((d) => (d.topics || []).includes(tid));
        return el("li.vt-item", el("a.vt-name", { href: "/topic/" + tid }, name), el("span.topic-src", " " + (t ? t.source : "")),
          labels.length ? el("p.vt-labels", [...new Set(labels)].join(" · ")) : null,
          ds.length ? el("p.vt-doc", "Overview: ", ds.map((d, i) => [el("a", { href: "/doctrine/" + d.id }, d.name), i < ds.length - 1 ? ", " : ""])) : null);
      })));
      sm.body.appendChild(credit(meta().credits.topics, meta().credits.topics_url));
    },
  });

  return {
    history: hm, study: sm, historyOpen,
    destroy: () => { document.removeEventListener("keydown", onKey, true); root.classList.remove("hm-open"); },
    original: (b, c, v, btn) => smOpen(originalView(b, c, v), btn),
    topics: (b, c, v, btn) => smOpen(topicsView(b, c, v), btn),
  };
}
