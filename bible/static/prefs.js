// Applies saved display preferences before the page paints (no flash).
(function () {
  var d = document.documentElement, s;
  try { s = window.localStorage; } catch (e) { s = null; }
  function get(k, def) { try { return (s && s.getItem("nbr." + k)) || def; } catch (e) { return def; } }
  d.setAttribute("data-theme", get("theme", "auto"));
  d.setAttribute("data-layout", get("layout", "verse"));
  d.setAttribute("data-reading", get("reading", "0"));
  d.setAttribute("data-xrefs", get("xrefs", "0"));
  var step = parseInt(get("font", "0"), 10) || 0;
  d.style.setProperty("--fs-step", String(step));
})();
