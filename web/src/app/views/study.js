// My Study (notes, highlights, bookmarks, reading streak) and the prayer list. All kept on this device.
import { el, clear, toast, todayISO, prefs } from "../util.js";
import * as data from "../data.js";
import * as store from "../store.js";
import { go } from "../main.js";
import { renderNote, streakBox, refLink } from "../common.js";

const order = (a, b) => a.book_id - b.book_id || a.chapter - b.chapter || a.verse - b.verse;

function tabs(active) {
  return el("nav.tabs", { "aria-label": "Study items" },
    [["notes", "Notes"], ["highlights", "Highlights"], ["bookmarks", "Bookmarks"], ["prayer", "Prayer"]].map(([k, label]) =>
      el("a", { href: k === "prayer" ? "/prayer" : "/study?tab=" + k, "aria-current": k === active ? "page" : null }, label)));
}

async function verseTexts(rows) {
  const code = data.meta().translations[prefs.get("translation", "kjv")] ? prefs.get("translation", "kjv") : "kjv";
  const map = new Map();
  const chapters = [...new Set(rows.map((r) => `${r.book_id}/${r.chapter}`))].slice(0, 200);
  await Promise.all(chapters.map(async (k) => { const [b, c] = k.split("/").map(Number); map.set(k, new Map(await data.chapter(code, b, c))); }));
  return (r) => (map.get(`${r.book_id}/${r.chapter}`) || new Map()).get(r.verse) || "";
}

export async function render(view, p, id, alive) {
  if (p.page === "prayer") return prayer(view, p);
  const tab = ["notes", "highlights", "bookmarks"].includes(p.q.get("tab")) ? p.q.get("tab") : "notes";
  const q = (p.q.get("q") || "").trim().toLowerCase(), tag = p.q.get("tag") || "", color = store.COLORS.includes(p.q.get("color")) ? p.q.get("color") : "";
  let items = store.list(tab).sort(order);
  if (tab === "notes") {
    if (tag) items = items.filter((r) => (r.tags || "").split(",").includes(tag));
    if (q) items = items.filter((r) => r.note.toLowerCase().includes(q));
  }
  if (tab === "highlights" && color) items = items.filter((r) => r.color === color);
  const text = await verseTexts(items);
  if (!alive()) return {};

  const aside = el("section.panel.split-aside", tabs(tab), streakBox());
  if (tab === "notes") {
    const counts = new Map();
    for (const r of store.list("notes")) for (const t of (r.tags || "").split(",").filter(Boolean)) counts.set(t, (counts.get(t) || 0) + 1);
    const input = el("input", { type: "search", name: "q", value: q, placeholder: "Search your notes", "aria-label": "Search notes" });
    aside.appendChild(el("form.filters", { onsubmit: (e) => {
      e.preventDefault(); const s = new URLSearchParams({ tab: "notes" }); if (input.value.trim()) s.set("q", input.value.trim()); if (tag) s.set("tag", tag); go("/study?" + s);
    } }, input, el("button", { type: "submit" }, "Filter")));
    if (counts.size) aside.appendChild(el("p.tagcloud", [...counts].sort((a, b) => b[1] - a[1]).map(([t, n]) =>
      [el("a", { href: "/study?tab=notes&tag=" + encodeURIComponent(t), "aria-current": t === tag ? "true" : null }, "#" + t, " ", el("span.count", String(n))), " "]),
      tag || q ? el("a", { href: "/study?tab=notes" }, "Clear filters") : null));
  } else if (tab === "highlights") {
    aside.appendChild(el("p.tagcloud", store.COLORS.map((c) => [el("a", { class: "chip hl-" + c, href: "/study?tab=highlights&color=" + c, "aria-current": c === color ? "true" : null }, c[0].toUpperCase() + c.slice(1)), " "]),
      color ? el("a", { href: "/study?tab=highlights" }, "All colours") : null));
  }
  const main = el("section.panel", items.length ? items.map((r) => el("div", { class: "item" + (tab === "highlights" ? " hl-" + r.color : "") },
    el("a.rref", { href: `/read/${r.book_id}/${r.chapter}#v${r.verse}` }, data.formatRef(r.book_id, r.chapter, r.verse)),
    el("p.itext", text(r)),
    tab === "notes" ? [el("div.note-body", renderNote(r.note)),
      r.tags ? el("p.note-tags", r.tags.split(",").map((t) => [el("a", { href: "/study?tab=notes&tag=" + encodeURIComponent(t) }, "#" + t), " "])) : null] : null))
    : el("p.empty", `${tab === "notes" ? `No notes${tag || q ? " match" : ""} yet.` : tab === "highlights" ? "No highlights yet." : "No bookmarks yet."} In the reader, tap a verse to bookmark, highlight or add a note.`));
  clear(view, el("h1.page-title", "My Study"), el("p.hint.local-note", "Your notes, highlights, bookmarks, plans and prayer list are kept in this browser on this device. Back them up from ", el("a", { href: "/settings#backup" }, "Settings"), "."),
    el("div.split", aside, main));
  return { title: "My Study" };
}

function prayer(view, p) {
  const show = ["active", "answered", "all"].includes(p.q.get("show")) ? p.q.get("show") : "active";
  const tag = p.q.get("tag") || "";
  const editId = p.q.get("edit") || "";
  const edit = editId ? store.get("prayer", editId) : null;
  const all = store.list("prayer").sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""));
  const active = all.filter((r) => !r.answered_on), answered = all.filter((r) => r.answered_on);
  let items = show === "active" ? active : show === "answered" ? answered : all;
  if (tag) items = items.filter((r) => (r.tags || "").split(",").includes(tag));
  const tags = [...new Set(all.flatMap((r) => (r.tags || "").split(",").filter(Boolean)))].sort();
  const here = (o = {}) => { const s = new URLSearchParams({ show, ...(tag ? { tag } : {}), ...o }); for (const [k, v] of [...s]) if (!v) s.delete(k); return "/prayer?" + s; };

  const f = {
    title: el("input", { name: "title", maxlength: 200, required: true, value: edit ? edit.title : "", placeholder: "e.g. Healing for Grandma" }),
    details: el("textarea", { name: "details", rows: 3, maxlength: 5000 }),
    verses: el("input", { name: "verses", maxlength: 500, value: edit ? edit.verses : "", autocomplete: "off" }),
    tags: el("input", { name: "tags", maxlength: 300, value: edit ? (edit.tags || "").replace(/,/g, " ") : "", autocomplete: "off" }),
  };
  f.details.value = edit ? edit.details : "";
  const form = el("form.prayer-form", { onsubmit: (e) => {
    e.preventDefault();
    try {
      store.savePrayer({ id: edit ? edit.id : undefined, title: f.title.value, details: f.details.value, verses: f.verses.value, tags: f.tags.value });
      toast(edit ? "Request updated" : "Request added"); go(here({ edit: "" }), { replace: true });
    } catch (err) { toast(err.message); }
  } },
    el("h2", edit ? "Edit request" : "New prayer request"),
    el("label", "Request ", f.title),
    el("label", "Details ", el("span.hint", "optional"), f.details),
    el("label", "Verses to pray ", el("span.hint", "optional, separated by semicolons, e.g. Phil 4:6-7; James 5:16"), f.verses),
    el("label", "Tags ", el("span.hint", "optional, e.g. family health church"), f.tags),
    el("div.row", el("button.primary", { type: "submit" }, edit ? "Save changes" : "Add request"), edit ? el("a.btn", { href: here({ edit: "" }) }, "Cancel") : null));

  const verseLinks = (s) => s.split(";").map((x) => x.trim()).filter(Boolean).map((x) => {
    const r = data.parseReference(x);
    return r ? (r.verse ? refLink(x, r.book, r.chapter, r.verse, r.verseEnd) : el("a", { href: `/read/${r.book}/${r.chapter}` }, x)) : document.createTextNode(x);
  });

  const card = (r) => {
    const links = verseLinks(r.verses || "");
    const date = el("input", { type: "date", value: todayISO() }), note = el("textarea", { rows: 2, maxlength: 2000 });
    return el("article", { class: "prayer-item" + (r.answered_on ? " is-answered" : "") },
      el("h3", r.title),
      r.details ? el("p.prayer-details", r.details) : null,
      links.length ? el("p.prayer-verses", links.map((a, i) => [a, i < links.length - 1 ? " · " : ""])) : null,
      r.tags ? el("p.prayer-tags", r.tags.split(",").map((t) => [el("a", { href: here({ tag: t }) }, "#" + t), " "])) : null,
      r.answered_on ? el("p.prayer-answer", el("strong", `Answered ${r.answered_on}`), r.answer_note ? ": " + r.answer_note : "") : null,
      el("p.hint", `Added ${(r.created_at || "").slice(0, 10)}`),
      el("div.row.prayer-actions",
        !r.answered_on ? el("details.prayer-answer-form", el("summary.btn", "Mark answered"),
          el("form.stack", { onsubmit: (e) => { e.preventDefault(); store.answerPrayer(r.id, date.value || todayISO(), note.value); toast("Marked as answered"); go(here(), { replace: true }); } },
            el("label", "Answered on ", date), el("label", "How God answered ", el("span.hint", "optional"), note),
            el("button.primary", { type: "submit" }, "Save")))
          : el("button", { type: "button", onclick: () => { store.answerPrayer(r.id, null); go(here(), { replace: true }); } }, "Still praying"),
        el("a.btn", { href: here({ edit: r.id }) }, "Edit"),
        el("button", { type: "button", onclick: () => { if (window.confirm(`Delete “${r.title}”? This can't be undone.`)) { store.remove("prayer", r.id); go(here(), { replace: true }); } } }, "Delete")));
  };

  clear(view, el("h1.page-title", "Prayer list"),
    el("div.split",
      el("section.panel.split-aside.prayer", tabs("prayer"), form),
      el("section.panel.prayer-main",
        el("nav.tabs.prayer-filter", { "aria-label": "Show" },
          el("a", { href: "/prayer?show=active", "aria-current": show === "active" ? "page" : null }, "Praying ", el("span.count", String(active.length))),
          el("a", { href: "/prayer?show=answered", "aria-current": show === "answered" ? "page" : null }, "Answered ", el("span.count", String(answered.length))),
          el("a", { href: "/prayer?show=all", "aria-current": show === "all" ? "page" : null }, "All")),
        tags.length ? el("p.tagcloud", tags.map((t) => [el("a", { href: here({ tag: t }), "aria-current": t === tag ? "true" : null }, "#" + t), " "]), tag ? el("a", { href: here({ tag: "" }) }, "Clear") : null) : null,
        items.length ? items.map(card) : el("p.empty", show === "answered" ? "No answered prayers yet." : "Nothing here yet. Add a request on the left."))));
  if (edit) f.title.focus();
  return { title: "Prayer list" };
}
