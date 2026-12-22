// Desktop stand-in for the website's common.js: the verse of the day from this app, and no streak
// box on Home (the desktop shows its streak on My Study).
import { el } from "./util.js";

export async function votdCard() {
  let v;
  try { const r = await fetch("/api/votd", { credentials: "same-origin" }); if (!r.ok) return null; v = await r.json(); } catch (e) { return null; }
  const ref = v.label || "";
  const href = v.url || null;
  return el("aside.votd", { "aria-label": "Verse of the day", "data-votd": true },
    el("div.votd-head", el("span.votd-kicker", "Verse of the day")),
    el("p.votd-text", `“${v.text}”`),
    el("p.votd-ref", href ? el("a", { href }, ref) : ref));
}
export function streakBox() { return null; }
