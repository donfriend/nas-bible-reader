// Desktop: start the shared notifications bell on every page, and draw the shared Community page
// into #view when this is the Community page.
import { start } from "./notify.js";

start();
const view = document.getElementById("view");
if (view && view.dataset.community !== undefined) {
  import("./views/community.js").then((m) => m.render(view, { q: new URLSearchParams(location.search) }));
}
if (view && view.dataset.lamp !== undefined) {
  import("./views/lamp.js").then((m) => m.render(view, { page: view.dataset.lamp || "home", id: view.dataset.id, q: new URLSearchParams(location.search) }));
}

// Home, Talks, profiles and Our mission: the website's pages, drawn the same way.
if (view && view.dataset.spa !== undefined) {
  const q = new URLSearchParams(location.search);
  const page = view.dataset.spa;
  const mod = page === "sunday" ? import("./views/sunday.js") : page === "sundayplan" ? import("./views/sundayplan.js")
    : page === "reminders" ? import("./views/reminders.js").then((m) => ({ render: (v, p, i, a) => m.render(v, { ...p, id: view.dataset.handle || null }, i, a) }))
    : page === "family" ? import("./views/family.js")
    : page === "videos" ? import("./views/videos.js") : page === "claim" ? import("./views/churchclaim.js").then((m) => ({ render: (v, p) => m.render(v, { ...p, token: p.handle }) }))
    : page === "churches" ? import("./views/findchurch.js") : page === "home" ? import("./views/home.js") : page === "talks" ? import("./views/talks.js") : page === "about" ? import("./views/about.js")
    : import("./views/profile.js").then((m) => (page === "me" ? { render: m.mine } : m));
  mod.then((m) => m.render(view, { q, handle: view.dataset.handle, home: true }, 1, () => true)).catch((e) => {
    console.error(e);
    // A page that can't load says so, instead of "Loading…" for ever.
    const box = document.createElement("section"); box.className = "panel err-page";
    const h = document.createElement("h1"); h.textContent = navigator.onLine && !/reach the internet/i.test(String(e && e.message)) ? "Something went wrong" : "You're offline";
    const t = document.createElement("p"); t.textContent = navigator.onLine && !/reach the internet/i.test(String(e && e.message))
      ? "Sorry, this page didn't load. We're aware of the issue and looking into it." : "This page needs the internet. Check your connection and try again.";
    box.append(h, t); view.replaceChildren(box);
  });
}
