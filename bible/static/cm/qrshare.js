// Share a page with a QR code: someone standing next to you points their phone camera at the
// screen and the page opens for them. The code is made on this device (qr.js); nothing is sent anywhere.
import { el, icon, toast } from "./util.js";
import { qrSvg } from "./qr.js";
import { sheet } from "./everyday.js";

export const SITE = "https://gatherbible.app";

// The public address of a page: always gatherbible.app, never this device's own address.
// Sign-in and account pages share the home page instead (they're only useful to you).
const PRIVATE = /^\/(signin|signup|forgot|reset-password|account|auth|admin|studio)(\/|$)/;
export function publicUrl(path = location.pathname, search = location.search) {
  let p = String(path || "/").startsWith("/") ? String(path || "/") : "/" + path;
  if (PRIVATE.test(p)) { p = "/"; search = ""; }
  const full = SITE + p + (search || "");
  if (full.length <= 200) return full;
  return (SITE + p).length <= 200 ? SITE + p : SITE + "/";
}
// The page's title without " · Gather Bible" on the end.
export function pageTitle() {
  return String(document.title || "Gather Bible").replace(/\s*[·|–-]\s*Gather Bible\s*$/, "").trim() || "Gather Bible";
}
const short = (url) => url.replace(/^https:\/\//, "").replace(/\/$/, "");

// Open the QR sheet. `url` defaults to this page; `title` names what's being shared. When it's for a
// page of the app, a small switch also offers Gather Bible itself (the home page).
export function qrSheet({ url, title, offerHome = false } = {}) {
  const page = { url: url || publicUrl(), title: title || pageTitle() };
  const home = { url: SITE + "/", title: "Gather Bible" };
  const s = sheet("Scan to open");
  const code = el("div.qr-code"), name = el("p.qr-name"), addr = el("p.qr-url");
  let now = page;
  const seg = offerHome && page.url !== home.url ? el("div.qr-seg", { role: "group", "aria-label": "What to share" },
    el("button", { type: "button", "aria-pressed": "true", onclick: () => show(page) }, "This page"),
    el("button", { type: "button", "aria-pressed": "false", onclick: () => show(home) }, "Gather Bible")) : null;
  function show(what) {
    now = what;
    code.innerHTML = qrSvg(what.url, { label: `QR code for ${what.title}` });
    name.textContent = what.title;
    addr.textContent = short(what.url);
    if (seg) seg.querySelectorAll("button").forEach((b, i) => b.setAttribute("aria-pressed", String((i === 0) === (what === page))));
  }
  s.body.classList.add("qr-body");
  s.body.append(seg || "", el("div.qr-card", code), name, addr,
    el("p.hint.qr-hint", "Have them point their phone's camera at the code, then tap the link that appears."));
  const act = (ic, text, fn, primary) => el(primary ? "button.si-act.primary" : "button.si-act", { type: "button", onclick: fn }, el("span.si-ic", icon(ic)), el("span", text));
  s.foot.classList.add("si-foot");
  s.foot.appendChild(act("copy", "Copy link", async () => {
    try { await navigator.clipboard.writeText(now.url); toast("Link copied."); } catch (e) { window.prompt("Copy this link:", now.url); }
  }));
  if (navigator.share) s.foot.appendChild(act("share", "Share", () => navigator.share({ title: now.title, url: now.url }).catch(() => {})));
  show(page);
  return s;
}
