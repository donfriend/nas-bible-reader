// Sharing devotionals: your progress in The Turn, a single day, or the whole journey.
// "Share…" opens the device's share sheet (Messages, email, …) so you can send it to one person;
// without one, it copies the text and link. Signed-in readers can also post it to their friends
// in Community. Links always point at the public website, so they work for anyone.
import { el, toast } from "./util.js";
import { signedIn } from "./account.js";

export const SITE = "https://gatherbible.app";
export const devoUrl = (n, id = "the-turn") => `${SITE}/devotionals/${id}${n ? `/day/${n}` : ""}`;
const readLabel = (d) => (d.reading && d.reading.label) || `Proverbs ${d.chapter}`;

// What gets shared. Plain text so it reads well in a text message, an email or a post.
export function journeyText(t) {
  const bits = [t.tagline ? `${t.title}: ${t.tagline}.` : `${t.title}.`, t.subtitle, t.author ? `By ${t.author}.` : null].filter(Boolean);
  return { title: t.title, text: bits.join(" "), url: devoUrl(0, t.id) };
}
export function progressText(t, count) {
  const total = t.days.length;
  const text = count >= total
    ? `I finished all ${total} days of ${t.title}, ${t.tagline.toLowerCase()}.`
    : `I've finished ${count} of ${total} days of ${t.title}, ${t.tagline.toLowerCase()}.`;
  return { title: t.title, text, url: devoUrl(0, t.id) };
}
export function dayText(t, d, done) {
  const total = t.days.length;
  const lead = done ? `I just finished Day ${d.day} of ${total} in ${t.title}` : `I'm on Day ${d.day} of ${total} in ${t.title}`;
  return { title: `${t.title}: Day ${d.day}`, text: `${lead}: “${d.title}” (${readLabel(d)}). Today’s turn: ${d.turn}`, url: devoUrl(d.day, t.id) };
}
export const asPost = (s) => `${s.text}\n${s.url}`;

// Links to this site inside a post's text become links (to the same page here). Others stay text.
const OWN = /https:\/\/nas-bible-reader\.pages\.dev(\/[A-Za-z0-9\-._~/?#=&%]*)?/g;
export function siteLinks(text) {
  const out = [];
  let last = 0;
  for (const m of String(text).matchAll(OWN)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(el("a", { href: m[1] || "/" }, m[0].replace(/^https:\/\//, "")));
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

async function sendOut(s) {
  if (navigator.share) {
    try { await navigator.share({ title: s.title, text: s.text, url: s.url }); return; }
    catch (e) { if (e && e.name === "AbortError") return; }
  }
  const all = asPost(s);
  try { await navigator.clipboard.writeText(all); toast("Copied. Paste it into a message or email."); }
  catch (e) { window.prompt("Copy this and send it:", all); }
}

async function postToFriends(s) {
  const [{ sheet }, { composer }] = await Promise.all([import("./everyday.js"), import("./views/community.js")]);
  const box = sheet("Post to friends");
  box.body.appendChild(composer(() => box.close(), { kind: "text", body: asPost(s) }));
}

// One "Share" button that opens a small menu: the device's share sheet (or copy, when there isn't one),
// Post to Community (signed in; otherwise a sign-in link) and Copy link. `what` is a function so the text
// is built when tapped (progress changes). `compact` makes an icon-only button for the library's cards.
const SHARE_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3.5"/><path d="m7.5 8 4.5-4.5L16.5 8"/><path d="M5 12.5v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>';
let openMenu = null;
function closeOpen(focusBack) {
  if (!openMenu) return;
  const { menu, btn } = openMenu;
  menu.hidden = true; btn.setAttribute("aria-expanded", "false");
  openMenu = null;
  if (focusBack) btn.focus();
}
if (typeof document !== "undefined") {
  document.addEventListener("click", (e) => { if (openMenu && !openMenu.wrap.contains(e.target)) closeOpen(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && openMenu) { e.preventDefault(); closeOpen(true); } });
}

async function copyLink(s) {
  try { await navigator.clipboard.writeText(s.url); toast("Link copied."); }
  catch (e) { window.prompt("Copy this link:", s.url); }
}
const signInHref = () => `/signin?next=${encodeURIComponent(location.pathname + location.search)}`;

export function shareMenuItems(canShare, signedInNow) {
  return [canShare ? "share" : "copy-text", signedInNow ? "post" : "signin", "copy"];
}

export function shareButton(what, label = "Share", { compact = false } = {}) {
  const ico = el("span.share-ico"); ico.innerHTML = SHARE_SVG;
  const btn = el(`button.devo-share-btn${compact ? ".is-icon" : ""}`, { type: "button", "aria-haspopup": "menu", "aria-expanded": "false",
    "aria-label": compact ? label : null, title: compact ? label : null }, ico, compact ? null : el("span", label));
  const menu = el("div.share-menu", { role: "menu", hidden: true, "aria-label": label });
  const wrap = el(`div.devo-share${compact ? ".is-compact" : ""}`, btn, menu);
  const item = (text, onclick, href) => href
    ? el("a.share-item", { role: "menuitem", href, onclick: () => closeOpen(false) }, text)
    : el("button.share-item", { type: "button", role: "menuitem", onclick: () => { closeOpen(false); onclick(); } }, text);
  const build = () => {
    const keys = shareMenuItems(!!navigator.share, signedIn());
    menu.replaceChildren(...keys.map((k) => k === "share" ? item("Share…", () => sendOut(what()))
      : k === "copy-text" ? item("Copy text and link", () => sendOut(what()))
      : k === "post" ? item("Post to Community", () => postToFriends(what()))
      : k === "signin" ? item("Sign in to post to Community", null, signInHref())
      : item("Copy link", () => copyLink(what()))),
      ...(signedIn() ? [item("Add to my story", async () => {
        const w = what(); const st = await import("./stories.js");
        let path = w.url; try { const u = new URL(w.url, location.origin); path = u.pathname + u.search + u.hash; } catch (e) { /* keep */ }
        st.create(null, { body: w.text || w.title, link: path, link_title: w.title });
      })] : []),
      item("Show QR code", () => { const w = what(); import("./qrshare.js").then((m) => m.qrSheet({ url: w.url, title: w.title })); }));
  };
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (openMenu && openMenu.btn === btn) { closeOpen(false); return; }
    closeOpen(false);
    build();
    menu.hidden = false; btn.setAttribute("aria-expanded", "true");
    openMenu = { menu, btn, wrap };
    const first = menu.querySelector(".share-item"); if (first) first.focus();
  });
  menu.addEventListener("keydown", (e) => {
    const items = [...menu.querySelectorAll(".share-item")], i = items.indexOf(document.activeElement);
    if (e.key === "ArrowDown") { e.preventDefault(); items[(i + 1) % items.length].focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
    else if (e.key === "Tab") closeOpen(false);
  });
  return wrap;
}
// Kept for the pages that called it: now one Share button with a menu.
export const shareRow = (what, label = "Share") => shareButton(what, label);
// A reading from a daily classic, by date (and morning/evening).
export function dailyText(t, key, part, title) {
  const q = `?date=${key}${part ? `&part=${part}` : ""}`;
  return { title: t.title, text: `${t.title}${title ? `: ${title}` : ""}`, url: `${SITE}/devotionals/${t.id}${q}` };
}
