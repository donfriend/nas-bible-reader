// Applies saved display preferences before the page paints (no flash).
(function () {
  var d = document.documentElement, s;
  try { s = window.localStorage; } catch (e) { s = null; }
  function get(k, def) { try { return (s && s.getItem("nbr." + k)) || def; } catch (e) { return def; } }
  d.setAttribute("data-theme", get("theme", "light"));
  d.setAttribute("data-layout", get("layout", "verse"));
  d.setAttribute("data-reading", get("reading", "0"));
  d.setAttribute("data-xrefs", get("xrefs", "0"));
  var step = parseInt(get("font", "0"), 10) || 0;
  d.style.setProperty("--fs-step", String(step));
})();

/* While a pop-up covers the page, the page behind it can't scroll (iPhones ignore overflow:hidden,
   so the page is pinned in place and put back exactly where it was when the pop-up closes). */
(function () {
  var root = document.documentElement, locked = false, y = 0;
  function update() {
    var open = /(^|\s)(xm-open|hm-open)(\s|$)/.test(root.className);
    var body = document.body; if (!body) return;
    var want = open && getComputedStyle(body).overflow === "hidden";   // not when docked beside the text
    if (want && !locked) {
      y = window.scrollY; locked = true;
      body.style.position = "fixed"; body.style.top = -y + "px"; body.style.left = "0"; body.style.right = "0"; body.style.width = "100%";
    } else if (!want && locked) {
      locked = false;
      body.style.position = body.style.top = body.style.left = body.style.right = body.style.width = "";
      window.scrollTo(0, y);
    }
  }
  new MutationObserver(update).observe(root, { attributes: true, attributeFilter: ["class"] });
})();
