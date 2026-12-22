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
