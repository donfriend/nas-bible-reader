/* The quick tour: five short steps that spotlight the real buttons.
   Shared by the website and the desktop app (no modules, no libraries).
   HolyTour.start() runs it here if this page is the reader, otherwise opens the reader first.
   HolyTour.resume() is called by the reader once it is on screen. */
(function () {
  "use strict";
  var PENDING = "nbr.tour.pending", DONE = "nbr.toured";
  var store = {
    get: function (s, k) { try { return window[s].getItem(k); } catch (e) { return null; } },
    set: function (s, k, v) { try { window[s].setItem(k, v); } catch (e) { /* storage off */ } },
    del: function (s, k) { try { window[s].removeItem(k); } catch (e) { /* storage off */ } }
  };

  function visible(el) {
    if (!el || el.hidden) return false;
    var r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    var cs = getComputedStyle(el);
    return cs.visibility !== "hidden" && cs.display !== "none";
  }
  function first(sel) {
    var all = document.querySelectorAll(sel);
    for (var i = 0; i < all.length; i++) if (visible(all[i])) return all[i];
    return null;
  }
  function onReader() { return !!first(".scripture .verse"); }

  // Each step: where to point, and what to say. A step whose target isn't on screen is skipped.
  var STEPS = [
    { find: function () { return first(".scripture .verse"); },
      title: "Tap a verse",
      text: "Tap any verse to highlight it, bookmark it, write a note, share it or listen from there." },
    { find: function () { return first("[data-listen]"); },
      title: "Listen",
      text: "Hear the whole chapter read aloud, with each verse lit up as it\u2019s read." },
    { find: function () { return first('nav.mainnav a[href="/search"]'); },
      title: "Search",
      text: "Find any word, phrase or reference, like \u201cJohn 3:16\u201d or \u201cpeace\u201d." },
    { find: function () {
        var d = first('nav.mainnav a[href="/devotionals"]');
        if (d) return { el: d };
        var a = first(".acct, [data-acct]");
        return a ? { el: a, signin: true } : null;
      },
      title: "Devotionals",
      text: "Guided journeys and daily readings, a day at a time.",
      signinText: "Sign in with a free account to unlock devotionals, notes, bookmarks and reading plans." },
    { find: function () { return first(".modes"); },
      title: "Bible and Community",
      text: "Switch to Community to share encouragement and prayer requests with friends." }
  ];

  var ui = null;

  function build() {
    var root = document.createElement("div");
    root.className = "tour";
    root.innerHTML =
      '<div class="tour-spot" aria-hidden="true"></div>' +
      '<div class="tour-card" role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-text" tabindex="-1">' +
      '<p class="tour-count"></p><h2 id="tour-title"></h2><p id="tour-text"></p>' +
      '<ol class="tour-dots" aria-hidden="true"></ol>' +
      '<div class="tour-actions"><button type="button" class="tour-skip">Skip tour</button>' +
      '<span class="tour-nav"><button type="button" class="tour-back">Back</button>' +
      '<button type="button" class="primary tour-next">Next</button></span></div></div>';
    document.body.appendChild(root);
    var q = function (s) { return root.querySelector(s); };
    return { root: root, spot: q(".tour-spot"), card: q(".tour-card"), count: q(".tour-count"),
             title: q("#tour-title"), text: q("#tour-text"), dots: q(".tour-dots"),
             skip: q(".tour-skip"), back: q(".tour-back"), next: q(".tour-next") };
  }

  function run() {
    var steps = [];
    STEPS.forEach(function (s) {
      var t = s.find();
      if (!t) return;
      var el = t.nodeType ? t : t.el;
      steps.push({ el: el, title: s.title, text: t.signin ? s.signinText : s.text });
    });
    if (!steps.length) return;
    if (ui) window.HolyTour.stop();
    ui = build();
    var i = 0, opener = document.activeElement;
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    function place() {
      if (!ui) return;
      var s = steps[i], r = s.el.getBoundingClientRect(), pad = 6;
      var sp = ui.spot.style;
      sp.top = (r.top - pad) + "px"; sp.left = (r.left - pad) + "px";
      sp.width = (r.width + pad * 2) + "px"; sp.height = (r.height + pad * 2) + "px";
      var vw = window.innerWidth, vh = window.innerHeight, c = ui.card;
      var cw = Math.min(340, vw - 24); c.style.width = cw + "px";
      var ch = c.offsetHeight;
      var below = r.bottom + pad + 12, above = r.top - pad - 12 - ch;
      var top = below + ch <= vh - 12 ? below : above >= 12 ? above : Math.max(12, vh - ch - 12);
      var left = Math.min(Math.max(12, r.left + r.width / 2 - cw / 2), vw - cw - 12);
      c.style.top = top + "px"; c.style.left = left + "px";
    }
    function show(n) {
      i = Math.max(0, Math.min(steps.length - 1, n));
      var s = steps[i];
      s.el.scrollIntoView({ block: "center", inline: "nearest", behavior: reduce ? "auto" : "smooth" });
      ui.count.textContent = "Step " + (i + 1) + " of " + steps.length;
      ui.title.textContent = s.title; ui.text.textContent = s.text;
      ui.dots.innerHTML = "";
      for (var k = 0; k < steps.length; k++) {
        var li = document.createElement("li"); if (k === i) li.className = "on"; ui.dots.appendChild(li);
      }
      ui.back.hidden = i === 0;
      ui.next.textContent = i === steps.length - 1 ? "Done" : "Next";
      place();
      setTimeout(place, reduce ? 0 : 350);   // after the smooth scroll settles
      ui.next.focus();
    }
    function finish(done) {
      if (!ui) return;
      window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true);
      document.removeEventListener("keydown", key, true);
      ui.root.remove(); ui = null;
      store.set("localStorage", DONE, "1");
      if (window.HolyTour.onFinish) try { window.HolyTour.onFinish(done); } catch (e) { /* ignore */ }
      if (opener && opener.focus && document.contains(opener)) opener.focus();
    }
    function key(e) {
      if (!ui) return;
      if (e.key === "Escape") { e.preventDefault(); finish(false); return; }
      if (e.key === "Tab") {   // keep focus inside the card
        var f = Array.prototype.filter.call(ui.card.querySelectorAll("button"), function (b) { return !b.hidden; });
        var a = f.indexOf(document.activeElement);
        if (e.shiftKey && a <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && a === f.length - 1) { e.preventDefault(); f[0].focus(); }
        else if (a < 0) { e.preventDefault(); f[0].focus(); }
      }
    }
    ui.next.addEventListener("click", function () { if (i === steps.length - 1) finish(true); else show(i + 1); });
    ui.back.addEventListener("click", function () { show(i - 1); });
    ui.skip.addEventListener("click", function () { finish(false); });
    var rootEl = ui.root;
    rootEl.addEventListener("click", function (e) { if (e.target === rootEl) e.stopPropagation(); });
    window.addEventListener("resize", place); window.addEventListener("scroll", place, true);
    document.addEventListener("keydown", key, true);
    show(0);
    window.HolyTour._finish = finish;
  }

  window.HolyTour = {
    STEPS: STEPS,
    done: function () { return store.get("localStorage", DONE) === "1"; },
    active: function () { return !!ui; },
    start: function () {
      if (onReader()) { run(); return; }
      store.set("sessionStorage", PENDING, "1");
      location.href = "/";
    },
    resume: function () {
      var want = store.get("sessionStorage", PENDING) === "1" || /[?&]tour=1\b/.test(location.search);
      if (!want || !onReader()) return false;
      store.del("sessionStorage", PENDING);
      setTimeout(run, 300);
      return true;
    },
    stop: function () { if (window.HolyTour._finish) window.HolyTour._finish(false); },
    onFinish: null
  };

  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-tour-start]");
    if (!b) return;
    e.preventDefault();
    // Started from the desktop's welcome card: remember it's been seen, and put the card away.
    var form = b.closest("form.welcome-actions");
    if (form && window.fetch) {
      fetch(form.action, { method: "POST", body: new FormData(form), credentials: "same-origin", redirect: "manual" }).catch(function () {});
      var card = b.closest(".welcome-card"); if (card) card.remove();
    }
    window.HolyTour.start();
  });
  // A tour asked for on another page picks up here once the reader is on screen (the desktop's pages load whole).
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { window.HolyTour.resume(); });
  else window.HolyTour.resume();
})();
