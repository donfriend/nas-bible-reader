// Devotionals page: filter the cards as you type, or by category. Same matching as the website
// (web/src/app/devolib.js) and bible/devotionals.py: case- and accent-insensitive, simple stems,
// every typed word must start some word of the devotional. Each card carries its words in data-words.
(function () {
  "use strict";
  var find = document.querySelector("[data-devo-find]");
  if (!find) return;
  var box = find.querySelector(".devos-search"), chips = find.querySelectorAll(".devos-chip");
  var cards = Array.prototype.slice.call(document.querySelectorAll("[data-devo-card]"));
  var none = document.querySelector("[data-devo-none]"), count = document.querySelector("[data-devo-count]");
  var section = "All";

  function fold(s) {
    return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  }
  function stem(w) {
    if (w.length > 4 && /(ies|ied)$/.test(w)) return w.slice(0, -3) + "y";
    if (w.length > 5 && /ying$/.test(w)) return w.slice(0, -3);
    if (w.length > 5 && /ing$/.test(w)) return w.slice(0, -3).replace(/(.)\1$/, "$1");
    if (w.length > 4 && /ed$/.test(w)) return w.slice(0, -2).replace(/(.)\1$/, "$1");
    if (w.length > 4 && /(sh|ch|x|ss)es$/.test(w)) return w.slice(0, -2);
    if (w.length > 3 && /s$/.test(w) && !/ss$/.test(w) && !/us$/.test(w)) return w.slice(0, -1);
    return w;
  }
  function matches(card, q) {
    if (!q.length) return true;
    var have = (card.dataset.words || "").split(" ");
    return q.every(function (w) {
      var s = stem(w);
      return have.some(function (h) { return h.indexOf(w) === 0 || h.indexOf(s) === 0 || stem(h) === s; });
    });
  }
  function paint() {
    var q = fold(box.value).split(" ").filter(Boolean), shown = 0, filtering = q.length || section !== "All";
    cards.forEach(function (c) {
      var on = (section === "All" || c.dataset.section === section) && matches(c, q);
      c.hidden = !on; if (on) shown++;
    });
    document.querySelectorAll(".devos-section").forEach(function (s) {
      s.hidden = !s.querySelector("[data-devo-card]:not([hidden])");
    });
    var season = document.querySelector(".devos-season"); if (season) season.hidden = !!filtering;
    none.hidden = !(filtering && !shown);
    count.hidden = !filtering || !shown;
    count.textContent = shown + " devotional" + (shown === 1 ? "" : "s");
  }
  function choose(name) {
    section = name;
    Array.prototype.forEach.call(chips, function (b) { b.setAttribute("aria-pressed", String(b.dataset.section === name)); });
    paint();
  }
  box.addEventListener("input", paint);
  Array.prototype.forEach.call(chips, function (b) { b.addEventListener("click", function () { choose(b.dataset.section); }); });
  document.querySelector("[data-devo-clear]").addEventListener("click", function () { box.value = ""; choose("All"); box.focus(); });
})();
