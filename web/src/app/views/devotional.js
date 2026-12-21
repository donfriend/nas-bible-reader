// Spurgeon's Morning and Evening, one day at a time.
import { signedIn } from "../account.js";
import { el, clear, pad, toast } from "../util.js";
import * as data from "../data.js";
import { go } from "../main.js";
import { votdCard, countReadingDay, refLink } from "../common.js";

const label = (key) => new Date(`2024-${key}T12:00:00`).toLocaleDateString(undefined, { month: "long", day: "numeric" });
const shift = (key, n) => { const d = new Date(`2024-${key}T12:00:00`); d.setDate(d.getDate() + n); return `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

export async function render(view, p, id, alive) {
  const now = new Date();
  const today = `${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  let key = /^\d\d-\d\d$/.test(p.q.get("date") || "") ? p.q.get("date") : today;
  if (Number.isNaN(Date.parse(`2024-${key}T12:00:00`))) key = today;
  key = shift(key, 0);                                  // normalise, wraps within 2024
  const month = await data.devoMonth(key.slice(0, 2));
  if (!alive()) return {};
  const day = month[key];
  const prevKey = shift(key, -1), nextKey = shift(key, 1);
  const picker = el("input#devo-date", { type: "date", value: `2024-${key}`, min: "2024-01-01", max: "2024-12-31", onchange: () => { if (picker.value) go(`/devotional?date=${picker.value.slice(5)}`); } });
  const entry = (period, e) => el("article.devo-entry.panel", { id: period },
    el("h2", period === "morning" ? "Morning" : "Evening"),
    el("blockquote.devo-verse", el("p", `“${e.verse}”`), el("cite", e.at ? refLink(e.ref, e.at[0], e.at[1], e.at[2], e.at[3]) : e.ref)),
    e.body.map((x) => el("p", x)));
  const doneBtn = !signedIn() ? el("a.btn", { href: "/signup?next=/devotional" }, "Create a free account to track your reading streak") : el("button.primary", { type: "button", onclick: () => {
    countReadingDay("devotional");
    doneBtn.textContent = "✓ Counted towards your reading streak"; doneBtn.disabled = true;
    toast("Well done. Today counts towards your reading streak.");
  } }, "✓ I've read today's devotional");
  clear(view, el("section.devotional",
    el("p.turn-crumbs", el("a", { href: "/devotionals" }, "← Devotionals")),
    el("header.devo-head",
      el("p.devo-kicker", "Spurgeon’s Morning and Evening"),
      el("h1", label(key)),
      el("nav.devo-nav", { "aria-label": "Choose a day" },
        el("a.btn", { href: `/devotional?date=${prevKey}`, rel: "prev", "aria-label": `Previous day: ${label(prevKey)}` }, `‹ ${label(prevKey)}`),
        el("form.devo-pick", { onsubmit: (e) => e.preventDefault() }, el("label.sr-only", { for: "devo-date" }, "Pick a day"), picker),
        el("a.btn", { href: `/devotional?date=${nextKey}`, rel: "next", "aria-label": `Next day: ${label(nextKey)}` }, `${label(nextKey)} ›`)),
      el("p.devo-jump", el("a", { href: "#morning" }, "Morning"), " · ", el("a", { href: "#evening" }, "Evening"), " · ", el("a", { href: "/devotional" }, "Today"))),
    await votdCard(false),
    el("div.devo-grid", day ? [entry("morning", day.morning), entry("evening", day.evening)] : el("p", "No reading for this day.")),
    key === today ? el("p.devo-done", doneBtn) : null,
    el("p.hint.devo-credit", data.meta().credits.devotional)));
  return { title: `Morning and Evening · ${label(key)}` };
}
