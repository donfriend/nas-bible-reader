// Partner credit and anonymous counts, shared by the pages that show partners' content.
//   credit(p)          "From <partner>" with their logo, linking to their page on Gather Bible
//   count(kind, id, e) one anonymous "view", "play" or "start" (nothing about who), at most once a
//                      session per item and event, so partners see how their content is used
import { el, icon } from "./util.js";
import { DEVOTIONALS_API } from "./data.js";

const api = DEVOTIONALS_API.replace(/\/v1\/$/, "");
export const logoSrc = (u) => (u && u.startsWith("/v1/") ? api + u : u || "");

export function credit(p, cls = "") {
  if (!p || !p.slug) return null;
  return el("a.partner-credit" + (cls ? "." + cls : ""), { href: `/partners/${p.slug}` },
    p.logo ? el("img.partner-logo", { src: logoSrc(p.logo), alt: "", loading: "lazy" }) : el("span.partner-logo.is-empty", icon("church")),
    el("span", el("span.partner-from", "From "), el("strong", p.name)));
}

const sent = new Set();
export function count(kind, id, event = "view") {
  const k = `${kind}:${id}:${event}`;
  if (!id || sent.has(k)) return;
  sent.add(k);
  try {
    // text/plain keeps it a "simple" request (no extra round trip); keepalive lets it finish if the page changes.
    fetch(`${DEVOTIONALS_API}stats`, { method: "POST", keepalive: true, headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ kind, id, event }) }).catch(() => {});
  } catch (e) { /* counting never gets in the way */ }
}
