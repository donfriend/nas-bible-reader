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
  const mod = page === "videos" ? import("./views/videos.js") : page === "claim" ? import("./views/churchclaim.js").then((m) => ({ render: (v, p) => m.render(v, { ...p, token: p.handle }) }))
    : page === "churches" ? import("./views/findchurch.js") : page === "home" ? import("./views/home.js") : page === "talks" ? import("./views/talks.js") : page === "about" ? import("./views/about.js")
    : import("./views/profile.js").then((m) => (page === "me" ? { render: m.mine } : m));
  mod.then((m) => m.render(view, { q, handle: view.dataset.handle, home: true }));
}
