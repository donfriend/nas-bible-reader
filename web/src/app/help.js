// The how-to guide (data/help.json) and the one-time welcome card for new visitors.
// Help text marks bold as **…**; it is turned into text nodes and <strong>, never HTML.
import { el } from "./util.js";

// "Tap **Read** now" -> [{ t: "Tap ", b: false }, { t: "Read", b: true }, { t: " now", b: false }]
export function parseInline(text) {
  const out = [];
  String(text).split("**").forEach((t, i) => { if (t) out.push({ t, b: i % 2 === 1 }); });
  return out;
}
export const inline = (text) => parseInline(text).map((x) => (x.b ? el("strong", x.t) : x.t));

export function block(b) {
  if (b.type === "p") return el("p", inline(b.text));
  if (b.type === "ul" || b.type === "ol") return el(b.type, b.items.map((x) => el("li", inline(x))));
  if (b.type === "table") {
    return el("div.help-table", el("table",
      el("thead", el("tr", b.head.map((h) => el("th", { scope: "col" }, inline(h))))),
      el("tbody", b.rows.map((r) => el("tr", r.map((c) => el("td", inline(c))))))));
  }
  if (b.type === "links") {
    const safe = (h) => /^(https?:|mailto:|\/)/i.test(h) ? h : "#";
    return el("ul.help-links", b.items.map((x) => el("li", el("a", { href: safe(x.href), ...(/^https?:/i.test(x.href) ? { target: "_blank", rel: "noopener" } : {}) }, x.text))));
  }
  return null;
}

// ---------------------------------------------------------------- welcome card (once per browser)
const KEY = "nbr.welcomed";
const seen = () => { try { return localStorage.getItem(KEY) === "1"; } catch (e) { return true; } };
const markSeen = () => { try { localStorage.setItem(KEY, "1"); } catch (e) { /* storage off */ } };

export function welcomeCard() {
  if (seen()) return null;
  const card = el("section.panel.welcome-card", { "aria-labelledby": "welcome-title" },
    el("h2#welcome-title", "Welcome to The Holy Bible"),
    el("ul.welcome-list",
      el("li", el("strong", "Tap a verse"), " to highlight, bookmark, write a note or share it."),
      el("li", el("strong", "Listen"), " to any chapter read aloud."),
      el("li", el("strong", "Devotionals"), " guide you through Scripture a day at a time."),
      el("li", el("strong", "Community"), " lets you share encouragement and prayer with friends.")),
    el("p.welcome-actions",
      el("button.primary", { type: "button", onclick: () => { markSeen(); card.remove(); if (window.HolyTour) window.HolyTour.start(); } }, "Take the quick tour"),
      el("button", { type: "button", onclick: () => { markSeen(); card.remove(); } }, "Got it"),
      el("a.welcome-guide", { href: "/help", onclick: () => markSeen() }, "How to use")));
  return card;
}
