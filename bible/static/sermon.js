/* NAS Bible Reader — sermon editor, study helpers and preaching view. */
(function () {
  "use strict";
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var csrf = ($('meta[name="csrf-token"]') || {}).content || "";
  function store(k, v) { try { localStorage.setItem("nbr." + k, v); } catch (e) {} }
  function load(k, d) { try { return localStorage.getItem("nbr." + k) || d; } catch (e) { return d; } }

  function api(method, url, body) {
    var opts = { method: method, credentials: "same-origin",
                 headers: { "X-CSRF-Token": csrf, "Accept": "application/json" } };
    if (body !== undefined) { opts.headers["Content-Type"] = "application/json"; opts.body = JSON.stringify(body); }
    return fetch(url, opts).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) throw new Error(d.error || ("Request failed (" + r.status + ")"));
        return d;
      });
    });
  }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  /* ---------------------------------------------------------------- preaching view */
  var doc = $("#preach-doc");
  if (doc) {
    var size = parseFloat(load("preachSize", "24")) || 24;
    var apply = function () { document.documentElement.style.setProperty("--preach-size", size + "px"); };
    apply();
    $$("[data-preach-size]").forEach(function (b) {
      b.addEventListener("click", function () {
        size = Math.max(16, Math.min(48, size + 2 * parseInt(b.dataset.preachSize, 10)));
        store("preachSize", String(size)); apply();
      });
    });
    $$("[data-print]").forEach(function (b) { b.addEventListener("click", function () { window.print(); }); });
    if (document.body.classList.contains("printing")) setTimeout(function () { window.print(); }, 300);
    return;
  }

  /* ---------------------------------------------------------------- editor */
  var form = $("#sermon-form");
  if (!form) return;
  var status = $("#save-status"), pointsBox = $("#points"), tpl = $("#point-tpl");
  var code = form.dataset.code || "";
  var lastPoint = null, timer = null, dirty = false, saving = false;

  function collect() {
    var data = {};
    ["title", "passage", "big_idea", "introduction", "conclusion", "response", "notes"].forEach(function (n) {
      var f = form.elements[n]; data[n] = f ? f.value : "";
    });
    data.points = $$("[data-point]", pointsBox).map(function (p) {
      var o = {};
      $$("[data-f]", p).forEach(function (f) { o[f.dataset.f] = f.value; });
      return o;
    });
    return data;
  }

  function save() {
    clearTimeout(timer);
    if (saving) { timer = setTimeout(save, 500); return Promise.resolve(); }
    saving = true; dirty = false; status.textContent = "Saving…";
    return api("POST", form.dataset.save, collect()).then(function () {
      saving = false;
      status.textContent = dirty ? "Unsaved changes" : "Saved " + new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    }, function (e) {
      saving = false; dirty = true;
      status.textContent = "Not saved: " + e.message;
    });
  }
  function changed() {
    dirty = true; status.textContent = "Unsaved changes";
    clearTimeout(timer); timer = setTimeout(save, 1200);
  }
  form.addEventListener("input", changed);
  form.addEventListener("submit", function (e) { e.preventDefault(); save(); });
  window.addEventListener("beforeunload", function (e) {
    if (!dirty) return;
    try {
      fetch(form.dataset.save, { method: "POST", keepalive: true, credentials: "same-origin",
        headers: { "X-CSRF-Token": csrf, "Content-Type": "application/json" }, body: JSON.stringify(collect()) });
    } catch (err) { e.preventDefault(); e.returnValue = ""; }
  });

  /* points */
  function renumber() {
    $$("[data-point]", pointsBox).forEach(function (p, i) { $("[data-point-num]", p).textContent = i + 1; });
  }
  function addPoint() {
    var p = tpl.content.firstElementChild.cloneNode(true);
    pointsBox.appendChild(p); renumber();
    $("[data-f=heading]", p).focus(); lastPoint = p; changed();
  }
  $("[data-point-add]").addEventListener("click", addPoint);
  pointsBox.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    var p = b.closest("[data-point]"); if (!p) return;
    if (b.hasAttribute("data-point-up") && p.previousElementSibling) pointsBox.insertBefore(p, p.previousElementSibling);
    else if (b.hasAttribute("data-point-down") && p.nextElementSibling) pointsBox.insertBefore(p.nextElementSibling, p);
    else if (b.hasAttribute("data-point-remove")) {
      var filled = $$("[data-f]", p).some(function (f) { return f.value.trim(); });
      if (filled && !window.confirm("Remove this point and what you've written in it?")) return;
      if (lastPoint === p) lastPoint = null;
      p.remove();
    } else return;
    renumber(); changed();
  });
  pointsBox.addEventListener("focusin", function (e) {
    var p = e.target.closest("[data-point]"); if (p) lastPoint = p;
  });
  function targetPoint() {
    if (lastPoint && lastPoint.isConnected) return lastPoint;
    var all = $$("[data-point]", pointsBox);
    return all.length ? all[all.length - 1] : null;
  }
  function addVerseToPoint(label) {
    var p = targetPoint();
    if (!p) { addPoint(); p = targetPoint(); }
    var f = $("[data-f=verses]", p);
    var have = f.value.split(/[;,]/).map(function (x) { return x.trim(); });
    if (have.indexOf(label) === -1) f.value = (f.value.trim() ? f.value.trim().replace(/[;,]$/, "") + "; " : "") + label;
    changed();
    status.textContent = "Added " + label + " to point " + $("[data-point-num]", p).textContent;
    p.classList.add("flash-point"); setTimeout(function () { p.classList.remove("flash-point"); }, 900);
  }

  /* passage text + helpers */
  var passageInput = $("[data-passage]"), passageBox = $("#passage-text"), ptimer = null;
  var q = function (ref) { return "?ref=" + encodeURIComponent(ref) + (code ? "&t=" + encodeURIComponent(code) : ""); };
  function showPassage() {
    var ref = passageInput.value.trim();
    if (!ref) { passageBox.textContent = ""; loadHelpers(); return; }
    api("GET", "/api/sermons/passage" + q(ref)).then(function (p) {
      passageBox.textContent = "";
      if (!p.verses.length) { passageBox.appendChild(el("p", "hint", "That passage couldn't be found. Try something like “John 3:16-21”.")); return; }
      p.verses.forEach(function (v) {
        var para = el("p"); para.appendChild(el("sup", "", String(v.n))); para.appendChild(document.createTextNode(" " + v.text));
        passageBox.appendChild(para);
      });
    }, function () {});
    loadHelpers();
  }
  passageInput.addEventListener("input", function () { clearTimeout(ptimer); ptimer = setTimeout(showPassage, 600); });

  var hx = $("#h-xrefs"), hn = $("#h-notes"), hh = $("#h-history"), hhw = $("#h-history-wrap");
  function loadHelpers() {
    var ref = passageInput.value.trim();
    hx.textContent = ""; hn.textContent = "";
    api("GET", "/api/sermons/helpers" + q(ref)).then(function (d) {
      if (!d.ok) { hx.appendChild(el("p", "hint", d.message)); return; }
      if (!d.crossrefs.length) hx.appendChild(el("p", "hint", "No cross-references for " + d.label + "."));
      d.crossrefs.forEach(function (x) {
        var b = el("button", "h-item"); b.type = "button";
        b.title = "Add " + x.label + " to the current point";
        var top = el("span", "h-label", "+ " + x.label); b.appendChild(top);
        if (x.note) b.appendChild(el("span", "h-note", x.note));
        b.appendChild(el("span", "h-text", x.text));
        b.addEventListener("click", function () { addVerseToPoint(x.label); });
        hx.appendChild(b);
      });
      if (!d.notes.length && !d.highlights.length) hn.appendChild(el("p", "hint", "You haven't noted or highlighted anything in " + d.label + " yet."));
      d.notes.forEach(function (n) {
        var div = el("div", "h-mine"); div.appendChild(el("strong", "", n.label + " ")); div.appendChild(el("span", "", n.note));
        hn.appendChild(div);
      });
      if (d.highlights.length) {
        var line = el("p", "h-hl");
        d.highlights.forEach(function (h) { var c = el("span", "chip hl-" + h.color, h.label); line.appendChild(c); line.appendChild(document.createTextNode(" ")); });
        hn.appendChild(line);
      }
      hh.textContent = "";
      hhw.hidden = !(d.history && d.history.length);
      (d.history || []).forEach(function (h) {
        var div = el("div", "h-mine"); div.appendChild(el("strong", "", h.title)); div.appendChild(el("p", "", h.text)); hh.appendChild(div);
      });
    }, function () { hx.appendChild(el("p", "hint", "Couldn't load study helpers.")); });
  }
  loadHelpers();

  /* Bible search */
  var sform = $("#h-search"), sres = $("#h-results");
  sform.addEventListener("submit", function (e) {
    e.preventDefault();
    var term = sform.elements.q.value.trim(); if (!term) return;
    sres.textContent = "Searching…";
    api("GET", "/api/sermons/search?q=" + encodeURIComponent(term) + (code ? "&t=" + encodeURIComponent(code) : "")).then(function (d) {
      sres.textContent = "";
      if (!d.rows.length) { sres.appendChild(el("p", "hint", "Nothing found.")); return; }
      sres.appendChild(el("p", "hint", d.total + " verses" + (d.total > d.rows.length ? ", showing the first " + d.rows.length : "")));
      d.rows.forEach(function (r) {
        var b = el("button", "h-item"); b.type = "button"; b.title = "Add " + r.label + " to the current point";
        b.appendChild(el("span", "h-label", "+ " + r.label));
        var t = el("span", "h-text"); t.innerHTML = r.html;   // server-escaped, only <mark> added
        b.appendChild(t);
        b.addEventListener("click", function () { addVerseToPoint(r.label); });
        sres.appendChild(b);
      });
    }, function () { sres.textContent = "Search failed."; });
  });

  /* helpers as a bottom sheet on phones */
  var aside = $("#helpers");
  $$("[data-helpers-open]").forEach(function (b) { b.addEventListener("click", function () { aside.classList.add("open"); document.documentElement.classList.add("sheet-open"); }); });
  $$("[data-helpers-close]").forEach(function (b) { b.addEventListener("click", function () { aside.classList.remove("open"); document.documentElement.classList.remove("sheet-open"); }); });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && aside.classList.contains("open")) { aside.classList.remove("open"); document.documentElement.classList.remove("sheet-open"); }
  });

  /* AI hook: buttons only exist when an AI provider is configured */
  form.addEventListener("click", function (e) {
    var b = e.target.closest("[data-suggest]"); if (!b) return;
    var section = b.dataset.suggest, p = b.closest("[data-point]"), idx = null;
    if (p) idx = $$("[data-point]", pointsBox).indexOf(p);
    b.disabled = true; b.textContent = "Thinking…";
    save().then(function () {
      return api("POST", "/api/sermons/" + form.dataset.sid + "/suggest", { section: section, point: idx });
    }).then(function (d) {
      var target = p ? $("[data-f=explanation]", p) : form.elements[section];
      if (target && d.suggestion) { target.value = (target.value.trim() ? target.value.trim() + "\n\n" : "") + d.suggestion; changed(); }
    }, function (err) { status.textContent = err.message; }).then(function () { b.disabled = false; b.textContent = "Suggest"; });
  });
})();
