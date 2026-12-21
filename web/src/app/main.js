// NAS Bible Reader on the web: app shell, router and the pieces every page shares.
import { $, $$, el, clear, icon, toast, prefs, setTitle } from "./util.js";
import * as data from "./data.js";

const NAV = [
  ["/", "read", "Read", null, /^\/(read\/|$)/],
  ["/search", "search", "Search", null, /^\/search/],
  ["/study", "study", "My Study", "Study", /^\/(study|prayer)/, true],
  ["/devotionals", "devo", "Devotional", "Daily", /^\/devotionals?(\/|$)/, true],
  ["/topics", "topics", "Topics", null, /^\/(topics|topic\/|doctrine\/|word\/|finds)/],
  ["/plans", "plans", "Plans", null, /^\/plans/, true],
  ["/settings", "me", "Settings", null, /^\/settings/],
];

const ROUTES = [
  [/^\/$/, () => import("./views/read.js"), (m, q) => ({ home: true, q })],
  [/^\/read\/(\d+)\/(\d+)\/?$/, () => import("./views/read.js"), (m, q) => ({ book: +m[1], chapter: +m[2], q })],
  [/^\/search\/?$/, () => import("./views/search.js"), (m, q) => ({ q })],
  [/^\/topics\/?$/, () => import("./views/topics.js"), (m, q) => ({ page: "index", q })],
  [/^\/topic\/([\w-]+)\/?$/, () => import("./views/topics.js"), (m, q) => ({ page: "topic", id: m[1], q })],
  [/^\/doctrine\/([\w-]+)\/?$/, () => import("./views/topics.js"), (m, q) => ({ page: "doctrine", id: m[1], q })],
  [/^\/word\/([GH]\d+[A-Za-z]?)\/?$/, () => import("./views/word.js"), (m, q) => ({ sid: m[1], q })],
  [/^\/devotional\/?$/, () => import("./views/devotional.js"), (m, q) => ({ q })],
  [/^\/welcome\/?$/, () => import("./welcome.js"), (m, q) => ({ q })],
  [/^\/devotionals\/?$/, () => import("./views/devotionals.js"), (m, q) => ({ page: "hub", q })],
  [/^\/devotionals\/([a-z0-9-]+)\/?$/, () => import("./views/devotionals.js"), (m, q) => ({ page: "turn", slug: m[1], q })],
  [/^\/devotionals\/([a-z0-9-]+)\/(begin|end)\/?$/, () => import("./views/devotionals.js"), (m, q) => ({ page: m[2], slug: m[1], q })],
  [/^\/devotionals\/([a-z0-9-]+)\/day\/(\d{1,2})\/?$/, () => import("./views/devotionals.js"), (m, q) => ({ page: "day", slug: m[1], day: +m[2], q })],
  [/^\/plans\/?$/, () => import("./views/plans.js"), (m, q) => ({ q })],
  [/^\/plans\/([\w-]+)\/?$/, () => import("./views/plans.js"), (m, q) => ({ pid: m[1], q })],
  [/^\/study\/?$/, () => import("./views/study.js"), (m, q) => ({ page: "study", q })],
  [/^\/prayer\/?$/, () => import("./views/study.js"), (m, q) => ({ page: "prayer", q })],
  [/^\/settings\/?$/, () => import("./views/settings.js"), (m, q) => ({ q })],
  [/^\/finds\/?$/, () => import("./views/finds.js"), (m, q) => ({ q })],
  [/^\/privacy\/?$/, () => import("./views/privacy.js"), () => ({})],
  [/^\/help\/?$/, () => import("./views/help.js"), () => ({})],
  [/^\/terms\/?$/, () => import("./views/terms.js"), () => ({})],
  [/^\/community\/?$/, () => import("./views/community.js"), (m, q) => ({ q })],
  [/^\/studio\/?$/, () => import("./views/studio.js"), (m, q) => ({ page: "home", q })],
  [/^\/studio\/devotionals\/([a-z0-9-]+)\/?$/, () => import("./views/studio.js"), (m, q) => ({ page: "devotional", id: m[1], q })],
  [/^\/studio\/users\/([^/]+)\/?$/, () => import("./views/studio.js"), (m, q) => ({ page: "user", id: m[1], q })],
  [/^\/signin\/?$/, () => import("./views/signin.js"), (m, q) => ({ mode: "in", q })],
  [/^\/signup\/?$/, () => import("./views/signin.js"), (m, q) => ({ mode: "up", q })],
  [/^\/forgot\/?$/, () => import("./views/signin.js"), (m, q) => ({ mode: "forgot", q })],
  [/^\/account\/?$/, () => import("./views/signin.js"), (m, q) => ({ mode: "account", q })],
  [/^\/reset-password\/?$/, () => import("./views/signin.js"), (m, q) => ({ mode: "reset", q })],
];

let cleanup = null, renderId = 0;

// My Study and Plans are for signed-in readers; everyone else sees the reading tools only.
let navSignedIn = null;
function signedInNow() { try { return !!localStorage.getItem("nbr.session"); } catch (e) { return false; } }
function buildNav() {
  const nav = $("nav.mainnav");
  navSignedIn = signedInNow();
  clear(nav, NAV.filter((n) => !n[5] || navSignedIn).map(([href, ic, long, short]) => el("a", { href }, icon(ic),
    short ? el("span", el("span.nav-long", long), el("span.nav-short", short)) : el("span", long))));
  markNav(location.pathname);
}
function markNav(path) {
  $$("nav.mainnav a").forEach((a) => {
    const n = NAV.find((x) => x[0] === a.getAttribute("href"));
    if (n && n[4].test(path)) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
}
// The Bible | Community switch at the top of the app. "Bible" goes back to the last page read
// outside Community (or the reader); "Community" opens the feed (or its sign-in gate).
const COMMUNITY_RE = /^\/community(\/|$)/;
const MODE_SKIP = /^\/(community|signin|signup|forgot|reset-password|account)(\/|$)/;
function lastBible() { try { return localStorage.getItem("nbr.lastBible") || "/"; } catch (e) { return "/"; } }
function buildModes() {
  if ($(".modes")) return;
  const tab = (mode, href, ic, label) => el("a.mode", { href, role: "tab", "data-mode": mode, "aria-label": label, title: label }, icon(ic), el("span.mode-label", label));
  const box = el("div.modes", { role: "tablist", "aria-label": "Switch between the Bible and Community" },
    tab("bible", "/", "read", "Bible"), tab("community", "/community", "people", "Community"));
  box.addEventListener("click", (e) => {
    const a = e.target.closest("a.mode");
    if (a && a.dataset.mode === "bible") a.setAttribute("href", lastBible());
  });
  box.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    const tabs = $$(".modes a.mode"), i = tabs.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault(); tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length].focus();
  });
  const brand = $("header.top .brand");
  brand.after(box);
}
function markModes(path) {
  const box = $(".modes");
  if (!box) return;
  const community = COMMUNITY_RE.test(path);
  box.dataset.on = community ? "community" : "bible";
  for (const a of $$(".modes a.mode")) {
    const on = (a.dataset.mode === "community") === community;
    a.setAttribute("aria-selected", String(on));
    if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    a.tabIndex = on ? 0 : -1;
    if (a.dataset.mode === "bible") a.setAttribute("href", lastBible());
  }
  if (!MODE_SKIP.test(path)) try { localStorage.setItem("nbr.lastBible", path + location.search); } catch (e) { /* storage off */ }
}

const NEEDS_ACCOUNT = /^\/(study|prayer|plans|community|devotionals?|studio)(\/|$)/;

async function render() {
  const id = ++renderId;
  const url = new URL(location.href);
  const path = url.pathname;
  if (cleanup) { try { cleanup(); } catch (e) { console.warn(e); } cleanup = null; }
  closeAllSheets();
  markNav(path);
  markModes(path);
  const view = $("#view");
  document.body.className = "";
  let route = null, m = null;
  for (const r of ROUTES) { m = r[0].exec(path); if (m) { route = r; break; } }
  try {
    if (!route) { notFound(view); return; }
    if (NEEDS_ACCOUNT.test(path) && !signedInNow()) {
      const gate = await import("./views/signin.js");
      if (id !== renderId) return;
      const res = gate.renderGate(view, path);
      setTitle(res.title); window.scrollTo(0, 0); return;
    }
    const mod = await route[1]();
    if (id !== renderId) return;
    const res = (await mod.render(view, route[2](m, url.searchParams), id, () => id === renderId)) || {};
    if (id !== renderId) { if (res.cleanup) res.cleanup(); return; }
    cleanup = res.cleanup || null;
    setTitle(res.title || "");
    if (url.hash) {
      const target = document.getElementById(url.hash.slice(1));
      if (target && !res.handlesHash) target.scrollIntoView();
    } else if (!res.keepScroll) window.scrollTo(0, 0);
    // Now and then, on the reader and the Devotionals page, invite people who aren't in Community yet.
    if (/^\/(read\/|devotionals\/?$|$)/.test(path)) import("./welcome.js").then((w) => w.maybeRemind(view, () => id === renderId)).catch(() => {});
  } catch (e) {
    console.error(e);
    if (id !== renderId) return;
    clear(view, el("section.panel", el("h1", "Something went wrong"),
      el("p", navigator.onLine ? "This page couldn't be loaded. Try again in a moment." : "You're offline, and this page isn't saved on this device yet."),
      el("p", el("a.btn", { href: "/" }, "Back to reading"))));
    setTitle("Error");
  }
}

function notFound(view) {
  clear(view, el("section.panel", el("h1", "Page not found"), el("p", "That page isn't here."), el("p", el("a.btn", { href: "/" }, "Back to reading"))));
  setTitle("Not found");
}

export function go(href, { replace = false } = {}) {
  const u = new URL(href, location.href);
  if (u.origin !== location.origin) { location.href = href; return; }
  if (u.pathname === location.pathname && u.search === location.search && u.hash) {
    history[replace ? "replaceState" : "pushState"](null, "", u.href);
    const t = document.getElementById(u.hash.slice(1));
    if (t) t.scrollIntoView({ block: "center" });
    window.dispatchEvent(new Event("nbr:hash"));
    return;
  }
  history[replace ? "replaceState" : "pushState"](null, "", u.href);
  render();
}
window.addEventListener("popstate", render);

// Same-origin links go through the router; data-ref links open the passage pop-up instead.
document.addEventListener("click", (e) => {
  if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = e.target.closest && e.target.closest("a[href]");
  if (!a || a.target || a.hasAttribute("download") || a.dataset.ref) return;
  const u = new URL(a.href, location.href);
  if (u.origin !== location.origin || /\.(json|png|svg|webmanifest|txt)$/.test(u.pathname) || u.pathname.startsWith("/data/")) return;
  e.preventDefault();
  go(u.href);
});


// ---------- display preferences (Aa menu, cross-refs, reading mode) ----------
const root = document.documentElement;
export function syncDisplay() {
  const t = prefs.get("theme", "auto"), l = prefs.get("layout", "verse");
  $$("[data-theme-set]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.themeSet === t)));
  $$("[data-layout-set]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.layoutSet === l)));
  const x = root.getAttribute("data-xrefs") === "1";
  $$("[data-xrefs-toggle]").forEach((b) => b.setAttribute("aria-pressed", String(x)));
  const r = root.getAttribute("data-reading") === "1";
  $$("[data-reading-toggle]").forEach((b) => { b.setAttribute("aria-pressed", String(r)); b.textContent = r ? "Exit reading mode" : "Reading mode"; });
}
document.addEventListener("click", (e) => {
  const b = e.target.closest && e.target.closest("button");
  if (!b) return;
  if (b.dataset.font) {
    const step = Math.max(-3, Math.min(6, (parseInt(prefs.get("font", "0"), 10) || 0) + +b.dataset.font));
    prefs.set("font", String(step)); root.style.setProperty("--fs-step", String(step));
  } else if (b.dataset.themeSet) {
    root.setAttribute("data-theme", b.dataset.themeSet); prefs.set("theme", b.dataset.themeSet);
    toast("Theme: " + (b.dataset.themeSet === "auto" ? "match system" : b.dataset.themeSet));
  } else if (b.dataset.layoutSet) {
    root.setAttribute("data-layout", b.dataset.layoutSet); prefs.set("layout", b.dataset.layoutSet);
  } else if (b.hasAttribute("data-xrefs-toggle")) {
    const on = root.getAttribute("data-xrefs") !== "1";
    root.setAttribute("data-xrefs", on ? "1" : "0"); prefs.set("xrefs", on ? "1" : "0");
    toast(on ? "Cross-references shown under each verse" : "Cross-references hidden");
  } else if (b.hasAttribute("data-reading-toggle")) {
    const on = root.getAttribute("data-reading") !== "1";
    root.setAttribute("data-reading", on ? "1" : "0"); prefs.set("reading", on ? "1" : "0");
  } else if (b.hasAttribute("data-aa-toggle")) {
    const menu = document.getElementById(b.getAttribute("aria-controls"));
    if (menu) { menu.hidden = !menu.hidden; b.setAttribute("aria-expanded", String(!menu.hidden)); }
    e.stopPropagation(); syncDisplay(); return;
  } else return;
  syncDisplay();
});
document.addEventListener("click", (e) => {
  // Choosing something in the More menu closes it.
  const item = e.target.closest && e.target.closest(".more-item");
  if (item) { const m = item.closest(".aa-menu"); if (m) { m.hidden = true; const t = $(`[aria-controls="${m.id}"]`); if (t) t.setAttribute("aria-expanded", "false"); } return; }
  $$(".aa-menu").forEach((m) => {
    // The toggle's own click opened it a moment ago (both listeners are on document): leave it open.
    if (!m.hidden && !m.contains(e.target) && !(e.target.closest && e.target.closest("[data-aa-toggle]"))) { m.hidden = true; const t = $(`[aria-controls="${m.id}"]`); if (t) t.setAttribute("aria-expanded", "false"); }
  });
});

// ---------- passage pop-up (cross-references and every data-ref link) ----------
const xm = $("#xmodal"), xmBody = $("#xm-body"), xmTitle = $("#xm-title"), xmBack = $("[data-xm-back]"), xmOpen = $("#xm-open");
let xmStack = [], xmLastFocus = null;
export function currentCode() {
  const art = $("article.scripture");
  return (art && art.dataset.code) || prefs.get("translation", "kjv");
}
function xmClose() {
  xm.hidden = true; xmStack = []; root.classList.remove("xm-open");
  if (xmLastFocus && document.contains(xmLastFocus)) xmLastFocus.focus();
}
async function xmShow(ref, push = true) {
  if (push) xmStack.push(ref);
  xmBack.hidden = xmStack.length < 2;
  const [b, c, v] = ref.ref.split("/").map(Number);
  const v2 = Math.max(v, +ref.to || v);
  const code = currentCode();
  xmTitle.textContent = ref.label || "Loading…"; clear(xmBody, "Loading…");
  xmOpen.href = `/read/${b}/${c}#v${v}${v2 > v ? "-" + v2 : ""}`;
  try {
    const [ch, xr] = await Promise.all([data.chapter(code, b, c), data.xrefs(b, c)]);
    if (xmStack[xmStack.length - 1] !== ref) return;
    const lo = Math.max(1, v - 1), hi = v2 + 1;
    const label = data.formatRef(b, c, v, v2);
    xmTitle.textContent = `${label} (${data.meta().translations[code][1]})`;
    clear(xmBody);
    if (ref.note) xmBody.appendChild(el("p.xm-note", ref.note));
    xmBody.appendChild(el("div.xm-text", ch.filter(([n]) => n >= lo && n <= hi).map(([n, t]) =>
      el(n >= v && n <= v2 ? "p.xm-v.is-target" : "p.xm-v", el("sup", String(n)), " " + t))));
    const rel = (xr[v] || []).slice(0, 12);
    if (rel.length) {
      xmBody.appendChild(el("h3", `Related to ${label}`));
      xmBody.appendChild(el("div.xm-chips", rel.map(([lab, tb, tc, tv, tv2, note]) => el("a", {
        href: `/read/${tb}/${tc}#v${tv}`, title: note || null, dataset: { ref: `${tb}/${tc}/${tv}`, to: String(tv2 || tv), note: note || "" },
      }, lab))));
    }
    xmBody.scrollTop = 0;
  } catch (e) { clear(xmBody, "Couldn't load that passage."); }
}
document.addEventListener("click", (e) => {
  const a = e.target.closest && e.target.closest("a[data-ref]");
  if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
  e.preventDefault(); e.stopPropagation();
  if (!xm.contains(a)) { xmStack = []; xmLastFocus = a; }
  xm.hidden = false; root.classList.add("xm-open");
  xmShow({ ref: a.dataset.ref, to: a.dataset.to, note: a.dataset.note, label: a.textContent });
});
$$("[data-xm-close]", xm).forEach((b) => b.addEventListener("click", xmClose));
xmBack.addEventListener("click", () => { xmStack.pop(); xmShow(xmStack[xmStack.length - 1], false); });
xmOpen.addEventListener("click", () => { xm.hidden = true; xmStack = []; root.classList.remove("xm-open"); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !xm.hidden) xmClose(); });

export function closeAllSheets() {
  xm.hidden = true; xmStack = []; root.classList.remove("xm-open", "hm-open");
  $$(".ev-sheet").forEach((s) => s.remove());
  // the pop-up may have been docked into a study panel that is about to go away
  if (xm.parentNode !== $("#main")) $("#main").appendChild(xm);
}

// ---------- start ----------
async function start() {
  buildNav();
  buildModes(); markModes(location.pathname);
  try { await data.loadMeta(); }
  catch (e) {
    clear($("#view"), el("section.panel", el("h1", "Couldn't start"), el("p", "The Bible text couldn't be loaded. Check your connection and reload the page.")));
    return;
  }
  syncDisplay();
  await render();
  import("./account.js").then((a) => {
    const paint = (st) => {
      if (st.signedIn !== navSignedIn) { buildNav(); if (NEEDS_ACCOUNT.test(location.pathname) || /^\/settings/.test(location.pathname)) render(); }
      const link = $("[data-acct]");
      if (!link) return;
      if (st.signedIn) {
        link.href = "/account"; link.title = "Signed in as " + (st.email || "you");
        clear(link, el("span.acct-badge", { "aria-hidden": "true" }, (st.email || "?")[0].toUpperCase()), el("span.acct-text", st.email || "Account"));
      } else {
        link.href = "/signin"; link.title = "Sign in to sync your notes";
        clear(link, icon("me"), el("span.acct-text", "Sign in"));
      }
    };
    a.onAccount(paint); paint(a.state());
    // The notifications bell (friend requests, comments and reactions on your posts).
    import("./notify.js").then((n) => { n.start(); a.onAccount(() => n.start()); }).catch(() => {});
    // A sign-in that has run out goes straight back to the sign-in page, then returns here.
    a.onExpired(() => {
      if (/^\/(signin|signup|forgot|reset-password)(\/|$)/.test(location.pathname)) return;
      go("/signin?expired=1&next=" + encodeURIComponent(location.pathname + location.search), { replace: true });
    });
    a.startAutoSync();
    // Back from Google (or an email link): the first time, offer to join the Community.
    let just = false;
    try { just = sessionStorage.getItem("nbr.justSignedIn") === "1"; sessionStorage.removeItem("nbr.justSignedIn"); } catch (e) { /* ignore */ }
    if (just) import("./welcome.js").then(async (w) => {
      const to = await w.afterSignIn(location.pathname + location.search);
      if (to.startsWith("/welcome")) go(to, { replace: true });
    }).catch(() => {});
  }).catch((e) => console.warn("Sync unavailable", e));
  if ("serviceWorker" in navigator && location.protocol === "https:" || location.hostname === "localhost") {
    if ("serviceWorker" in navigator) {
      // When a new version of the site takes over, reload once so the page isn't left on old code
      // (unless someone is typing, then offer a one-tap reload instead).
      const hadController = !!navigator.serviceWorker.controller;
      let reloaded = false;
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (!hadController || reloaded) return;
        const typing = document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
        if (!typing) { reloaded = true; location.reload(); }
        else toast("A new version is ready. Reload the page to use it.");
      });
      navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" })
        .then((reg) => { reg.update().catch(() => {}); })
        .catch((e) => console.warn("Offline support unavailable", e));
    }
  }
}
start();
