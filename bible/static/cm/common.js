// Desktop stand-in for the website's common.js: the verse of the day from this app, and no streak
// box on Home (the desktop shows its streak on My Study).
import { el } from "./util.js";

export async function votdCard(dismissable, { collapsible = false } = {}) {
  let v;
  try { const r = await fetch("/api/votd", { credentials: "same-origin" }); if (!r.ok) return null; v = await r.json(); } catch (e) { return null; }
  const ref = v.label || "";
  const href = v.url || null;
  const text = el("p.votd-text", `“${v.text}”`);
  let toggle = null, card;
  if (collapsible) {
    text.id = "votd-body";
    toggle = el("button.votd-toggle", { type: "button", "aria-expanded": "false", "aria-controls": "votd-body", "aria-label": "Show the verse of the day" }, el("span.votd-peek", ref), el("span.votd-chev", "›"));
    toggle.addEventListener("click", () => {
      const open = toggle.getAttribute("aria-expanded") !== "true";
      toggle.setAttribute("aria-expanded", String(open)); toggle.setAttribute("aria-label", open ? "Fold the verse of the day" : "Show the verse of the day");
      card.classList.toggle("is-folded", !open);
    });
  }
  card = el(`aside.votd${collapsible ? ".is-folded" : ""}`, { "aria-label": "Verse of the day", "data-votd": true },
    el("div.votd-head", el("span.votd-kicker", "Verse of the day"), toggle),
    text, el("p.votd-ref", href ? el("a", { href }, ref) : ref));
  return card;
}
export function streakBox() { return null; }
