// Desktop: start the shared notifications bell on every page, and draw the shared Community page
// into #view when this is the Community page.
import { start } from "./notify.js";

start();
const view = document.getElementById("view");
if (view && view.dataset.community !== undefined) {
  import("./views/community.js").then((m) => m.render(view, { q: new URLSearchParams(location.search) }));
}
