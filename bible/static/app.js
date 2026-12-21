/* NAS Bible Reader — progressive enhancement for reading and study. */
(function () {
  "use strict";
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var root = document.documentElement;
  var csrf = ($('meta[name="csrf-token"]') || {}).content || "";

  function store(k, v) { try { localStorage.setItem("nbr." + k, v); } catch (e) {} }
  function load(k, d) { try { return localStorage.getItem("nbr." + k) || d; } catch (e) { return d; } }

  function toast(msg) {
    var t = $("#toast"); if (!t) return;
    t.textContent = msg; t.classList.add("show");
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("show"); }, 2600);
  }

  function api(method, url, body) {
    var opts = { method: method, headers: { "X-CSRF-Token": csrf, "Accept": "application/json" }, credentials: "same-origin" };
    if (body !== undefined) { opts.headers["Content-Type"] = "application/json"; opts.body = JSON.stringify(body); }
    return fetch(url, opts).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (data) {
        if (!r.ok) throw new Error(data.error || ("Request failed (" + r.status + ")"));
        return data;
      });
    }).catch(function (e) { toast(e.message || "Couldn't reach the reader. Check your connection."); throw e; });
  }

  /* ---------- display preferences ---------- */
  $$("[data-font]").forEach(function (b) {
    b.addEventListener("click", function () {
      var step = Math.max(-3, Math.min(6, (parseInt(load("font", "0"), 10) || 0) + parseInt(b.dataset.font, 10)));
      store("font", String(step)); root.style.setProperty("--fs-step", String(step));
    });
  });
  var THEMES = ["auto", "light", "sepia", "dark"];
  function setTheme(t) { root.setAttribute("data-theme", t); store("theme", t); toast("Theme: " + (t === "auto" ? "match system" : t)); }
  $$("[data-theme-cycle]").forEach(function (b) {
    b.addEventListener("click", function () { var i = THEMES.indexOf(load("theme", "auto")); setTheme(THEMES[(i + 1) % THEMES.length]); });
  });
  function syncDisplay() {
    var t = load("theme", "auto"), l = load("layout", "verse");
    $$("[data-theme-set]").forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.themeSet === t ? "true" : "false"); });
    $$("[data-layout-set]").forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.layoutSet === l ? "true" : "false"); });
  }
  $$("[data-theme-set]").forEach(function (b) { b.addEventListener("click", function () { setTheme(b.dataset.themeSet); syncDisplay(); }); });
  $$("[data-layout-set]").forEach(function (b) {
    b.addEventListener("click", function () {
      var v = b.dataset.layoutSet; root.setAttribute("data-layout", v); store("layout", v); syncDisplay();
    });
  });
  /* Aa display menu */
  $$("[data-aa-toggle]").forEach(function (b) {
    var menu = document.getElementById(b.getAttribute("aria-controls"));
    if (!menu) return;
    var setOpen = function (open) { menu.hidden = !open; b.setAttribute("aria-expanded", open ? "true" : "false"); };
    b.addEventListener("click", function (e) { e.stopPropagation(); setOpen(menu.hidden); });
    document.addEventListener("click", function (e) { if (!menu.hidden && !menu.contains(e.target) && e.target !== b) setOpen(false); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !menu.hidden) { setOpen(false); b.focus(); } });
    menu.addEventListener("click", function (e) { if (e.target.closest && e.target.closest(".more-item")) setOpen(false); });
  });
  $$("[data-layout-toggle]").forEach(function (b) {
    b.addEventListener("click", function () {
      var v = load("layout", "verse") === "verse" ? "para" : "verse";
      root.setAttribute("data-layout", v); store("layout", v); syncDisplay();
      toast(v === "para" ? "Paragraph layout" : "Verse-by-verse layout");
    });
  });
  function syncXrefs() {
    var on = root.getAttribute("data-xrefs") === "1";
    $$("[data-xrefs-toggle]").forEach(function (b) { b.setAttribute("aria-pressed", on ? "true" : "false"); });
  }
  $$("[data-xrefs-toggle]").forEach(function (b) {
    b.addEventListener("click", function () {
      var on = root.getAttribute("data-xrefs") === "1" ? "0" : "1";
      root.setAttribute("data-xrefs", on); store("xrefs", on); syncXrefs();
      toast(on === "1" ? "Cross-references shown" : "Cross-references hidden");
    });
  });
  syncXrefs(); syncDisplay();

  /* reader: on wide screens the verse tools, cross-references and History sit in a panel beside the text */
  var sp = $("#studypanel");
  if (sp) {
    ["actionbar", "xmodal", "hmodal", "smodal"].forEach(function (id) { var el = document.getElementById(id); if (el) sp.appendChild(el); });
    // When a section opens in the docked panel, bring it into view there.
    if (window.MutationObserver) {
      new MutationObserver(function (muts) {
        if (getComputedStyle(sp).display === "contents") return; // phones/tablets: sheets, not a panel
        muts.forEach(function (m) {
          var el = m.target;
          if (el.parentNode === sp && !el.hidden) setTimeout(function () { el.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, 30);
        });
      }).observe(sp, { subtree: true, attributes: true, attributeFilter: ["hidden"] });
    }
  }

  function syncReading() {
    var on = root.getAttribute("data-reading") === "1";
    $$("[data-reading-toggle]").forEach(function (b) { b.setAttribute("aria-pressed", on ? "true" : "false"); b.textContent = on ? "Exit reading mode" : "Reading mode"; });
    if (on) closeBar();
  }
  $$("[data-reading-toggle]").forEach(function (b) {
    b.addEventListener("click", function () {
      var on = root.getAttribute("data-reading") === "1" ? "0" : "1";
      root.setAttribute("data-reading", on); store("reading", on); syncReading();
    });
  });

  /* ---------- navigation ---------- */
  var nav = $("[data-autonav]");
  if (nav) {
    var bookSel = $("[data-book]", nav), chSel = $("[data-chapter]", nav);
    bookSel.addEventListener("change", function () { location.href = "/read/" + bookSel.value + "/1"; });
    chSel.addEventListener("change", function () { location.href = "/read/" + bookSel.value + "/" + chSel.value; });
  }
  $$("[data-autosubmit]").forEach(function (s) { s.addEventListener("change", function () { s.form.submit(); }); });
  document.addEventListener("keydown", function (e) {
    if (e.altKey || e.ctrlKey || e.metaKey || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target || {}).tagName || "")) return;
    if (e.key === "ArrowLeft" && $("[data-key-prev]")) location.href = $("[data-key-prev]").href;
    if (e.key === "ArrowRight" && $("[data-key-next]")) location.href = $("[data-key-next]").href;
    if (e.key === "Escape") closeBar();
    if (e.key === "/") { e.preventDefault(); location.href = "/search"; }
  });
  /* ---------- Bible | Community switch: "Bible" returns to the last page outside Community ---------- */
  (function () {
    var box = $("[data-modes]");
    var skip = /^\/(community|account)(\/|$)/;
    if (!skip.test(location.pathname)) { try { localStorage.setItem("nbr.lastBible", location.pathname + location.search); } catch (e) { /* storage off */ } }
    if (!box) return;
    var bible = box.querySelector('[data-mode="bible"]');
    try { var last = localStorage.getItem("nbr.lastBible"); if (last && last.charAt(0) === "/" && last.charAt(1) !== "/") bible.setAttribute("href", last); } catch (e) { /* storage off */ }
    box.addEventListener("keydown", function (e) {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      var tabs = $$(".modes a.mode"), i = tabs.indexOf(document.activeElement);
      if (i < 0) return;
      e.preventDefault(); tabs[(i + 1) % tabs.length].focus();
    });
  })();

  $$("form[data-confirm]").forEach(function (f) {
    f.addEventListener("submit", function (e) { if (!confirm(f.dataset.confirm)) e.preventDefault(); });
  });

  /* ---------- verse targets (#v16 or #v16-18) ---------- */
  function markTarget() {
    $$(".verse.target").forEach(function (v) { v.classList.remove("target"); });
    var m = /^#v(\d+)(?:-(\d+))?$/.exec(location.hash);
    if (!m) return;
    var a = +m[1], b = +(m[2] || m[1]);
    for (var i = a; i <= b; i++) { var el = document.getElementById("v" + i); if (el) el.classList.add("target"); }
    var first = document.getElementById("v" + a);
    if (first) setTimeout(function () { first.scrollIntoView({ block: "center" }); }, 30);
  }
  window.addEventListener("hashchange", markTarget);

  /* ---------- study tools ---------- */
  var art = $(".scripture"), bar = $("#actionbar"), current = null;
  var notes = {};
  try { notes = JSON.parse(($("#note-data") || {}).textContent || "{}"); } catch (e) {}
  var CODE = art ? art.dataset.code.toUpperCase() : "KJV";

  function refText(v) { return $("h1", art).textContent + ":" + v; }
  function verseText(el) {
    var t = $(".vtext", el).cloneNode(true); var sup = $("sup", t); if (sup) sup.remove();
    return t.textContent.trim();
  }
  function select(el) {
    if (root.getAttribute("data-reading") === "1") {
      // Reading mode hides the verse tools on purpose; say so instead of doing nothing.
      toast("Reading mode is on. Click \u201cExit reading mode\u201d at the top to use bookmarks, notes and other verse tools.");
      return;
    }
    if (current) current.classList.remove("selected");
    current = el; el.classList.add("selected");
    $("#ab-ref").textContent = refText(el.dataset.v);
    setBm(el.classList.contains("is-bm"));
    $("#ab-note").hidden = true; var wp = $("#ab-words-panel"); if (wp) wp.hidden = true;
    hideColors();
    bar.hidden = false;
    keepVisible(el);
  }
  function setBm(on) {
    var b = $("#ab-bm"); if (!b) return;
    b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", String(on));
    var l = $(".ab-lbl", b); if (l) l.textContent = on ? "Saved" : "Bookmark";
  }
  function hideColors() {
    var c = $("#ab-colors"), m = $('[data-act="hl-menu"]');
    if (c) c.hidden = true; if (m) m.setAttribute("aria-expanded", "false");
  }
  // When the bar floats over the text (narrow windows), keep the chosen verse above it.
  function keepVisible(el) {
    if (!bar || getComputedStyle(bar).position !== "fixed") return;
    requestAnimationFrame(function () {
      var top = bar.getBoundingClientRect().top, r = el.getBoundingClientRect();
      if (r.bottom > top - 12) window.scrollBy(0, Math.min(r.bottom - top + 24, r.top - 80));
      else if (r.top < 70) window.scrollBy(0, r.top - 90);
    });
  }
  function closeBar() {
    if (!bar) return;
    bar.hidden = true; if (current) current.classList.remove("selected"); current = null;
  }
  function payload(extra) {
    var p = { book: +art.dataset.book, chapter: +art.dataset.chapter, verse: +current.dataset.v };
    for (var k in extra) p[k] = extra[k];
    return p;
  }

  if (art && bar) {
    markTarget(); syncReading();
    $$(".verse", art).forEach(function (el) {
      el.addEventListener("click", function (e) { if (e.target.closest("a")) return; current === el ? closeBar() : select(el); });
      el.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select(el); } });
    });
    $("[data-ab-close]").addEventListener("click", closeBar);

    bar.addEventListener("click", function (e) {
      var b = e.target.closest("[data-act]"); if (!b || !current) return;
      var el = current, v = el.dataset.v, act = b.dataset.act;
      if (act === "bookmark") {
        api("POST", "/api/bookmark", payload()).then(function (r) {
          el.classList.toggle("is-bm", r.saved);
          setBm(r.saved);
          toast(r.saved ? "Bookmarked " + refText(v) : "Bookmark removed");
        });
      } else if (act === "hl-menu") {
        var c = $("#ab-colors"); if (c) { c.hidden = !c.hidden; b.setAttribute("aria-expanded", String(!c.hidden)); }
        $("#ab-note").hidden = true;
      } else if (act === "hl") {
        api("POST", "/api/highlight", payload({ color: b.dataset.color || null })).then(function (r) {
          el.className = el.className.replace(/\bhl-\w+/g, "").trim();
          if (r.color) el.classList.add("hl-" + r.color);
        });
        hideColors();
      } else if (act === "note") {
        var n = notes[v] || { note: "", tags: "" };
        $("#note-text").value = n.note; $("#note-tags").value = (n.tags || "").split(",").filter(Boolean).join(" ");
        hideColors(); $("#ab-note").hidden = false; var wp = $("#ab-words-panel"); if (wp) wp.hidden = true;
        $("#note-text").focus();
      } else if (act === "note-cancel") {
        $("#ab-note").hidden = true;
      } else if (act === "note-delete") {
        saveNote("", "");
      } else if (act === "copy") {
        copy("“" + verseText(el) + "” — " + refText(v) + " (" + CODE + ")", "Verse copied");
      } else if (act === "link") {
        copy(location.origin + location.pathname + "#v" + v, "Link copied");
      } else if (act === "words") {
        showWords(v);
      } else if (act === "related") {
        showRelated(v);
      } else if (act === "original" && window.nbrStudy) {
        window.nbrStudy.original(+art.dataset.book, +art.dataset.chapter, +v, b);
      } else if (act === "topics" && window.nbrStudy) {
        window.nbrStudy.topics(+art.dataset.book, +art.dataset.chapter, +v, b);
      }
    });

    $("#ab-note").addEventListener("submit", function (e) { e.preventDefault(); saveNote($("#note-text").value, $("#note-tags").value); });
  }

  function saveNote(text, tags) {
    var el = current, v = el.dataset.v;
    api("POST", "/api/note", payload({ note: text, tags: tags })).then(function (r) {
      var view = document.getElementById("n" + v);
      if (r.note) {
        notes[v] = { note: r.note, tags: r.tags };
        $(".note-body", view).innerHTML = r.html;   // server-escaped, links only
        var tg = $(".note-tags", view); tg.textContent = "";
        r.tags.split(",").filter(Boolean).forEach(function (t) {
          var a = document.createElement("a"); a.href = "/study?tag=" + encodeURIComponent(t); a.textContent = "#" + t;
          tg.appendChild(a); tg.appendChild(document.createTextNode(" "));
        });
        view.hidden = false; el.classList.add("has-note"); toast("Note saved");
      } else {
        delete notes[v]; view.hidden = true; el.classList.remove("has-note"); toast("Note deleted");
      }
      $("#ab-note").hidden = true;
    });
  }

  function copy(text, msg) {
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(function () { toast(msg); }, function () { prompt("Copy:", text); });
    } else { prompt("Copy:", text); }
  }

  function showWords(v) {
    var panel = $("#ab-words-panel");
    if (art.dataset.strongs !== "1") { toast("Strong's numbers are available for the King James Version."); return; }
    $("#ab-note").hidden = true; panel.hidden = false; panel.textContent = "Loading…";
    api("GET", "/api/words/" + art.dataset.book + "/" + art.dataset.chapter + "/" + v).then(function (r) {
      panel.textContent = "";
      if (!r.words.length) { panel.textContent = "No word tags for this verse."; return; }
      var list = document.createElement("div"); list.className = "wordlist";
      r.words.forEach(function (w) {
        var chip = document.createElement("span"); chip.className = "word";
        var t = document.createElement("span"); t.textContent = w.text; chip.appendChild(t);
        w.ids.forEach(function (id) {
          var b = document.createElement("button"); b.type = "button"; b.className = "sid"; b.textContent = id;
          b.addEventListener("click", function () { showEntry(id, def); });
          chip.appendChild(b);
        });
        list.appendChild(chip);
      });
      var def = document.createElement("div"); def.className = "lexdef";
      def.textContent = "Tap a number to see its meaning.";
      panel.appendChild(list); panel.appendChild(def);
    }, function () { panel.hidden = true; });
  }

  function showRelated(v) {
    var panel = $("#ab-words-panel");
    $("#ab-note").hidden = true; panel.hidden = false; panel.textContent = "Loading…";
    api("GET", "/api/xrefs/" + art.dataset.book + "/" + art.dataset.chapter + "/" + v).then(function (r) {
      panel.textContent = "";
      if (!r.refs.length) {
        panel.textContent = "No cross-references for this verse yet. You can import a set in Settings.";
        return;
      }
      var list = document.createElement("div"); list.className = "relist";
      r.refs.forEach(function (x) {
        var row = document.createElement("div"); row.className = "rel";
        var a = document.createElement("a"); a.className = "rref";
        a.href = "/read/" + x.book + "/" + x.chapter + "#v" + x.verse; a.textContent = x.label;
        a.dataset.ref = x.book + "/" + x.chapter + "/" + x.verse; a.dataset.to = x.to || x.verse; a.dataset.note = x.note || "";
        row.appendChild(a);
        if (x.note) { var n = document.createElement("span"); n.className = "hint"; n.textContent = " — " + x.note; row.appendChild(n); }
        var p = document.createElement("p"); p.textContent = x.text; row.appendChild(p);
        list.appendChild(row);
      });
      panel.appendChild(list);
    }, function () { panel.hidden = true; });
  }

  function showEntry(id, box) {
    box.textContent = "Loading…";
    api("GET", "/api/strongs/" + id).then(function (e) {
      box.textContent = "";
      var h = document.createElement("h3");
      var a = document.createElement("a"); a.href = e.url; a.textContent = e.id; h.appendChild(a);
      var lem = document.createElement("span"); lem.className = "lemma"; lem.textContent = " " + e.lemma + " "; h.appendChild(lem);
      var tr = document.createElement("em"); tr.textContent = e.translit; h.appendChild(tr);
      box.appendChild(h);
      [["", e.strongs_def], ["KJV: ", e.kjv_def]].forEach(function (p) {
        if (!p[1]) return; var el = document.createElement("p");
        if (p[0]) { var s = document.createElement("strong"); s.textContent = p[0]; el.appendChild(s); }
        el.appendChild(document.createTextNode(p[1])); box.appendChild(el);
      });
      if (e.derivation) { var d = document.createElement("p"); d.className = "hint"; d.innerHTML = e.derivation_html; box.appendChild(d); }
      var more = document.createElement("a"); more.href = e.url; more.textContent = "Every verse with " + e.id + " →"; box.appendChild(more);
    });
  }

  /* ---------- reading plans ---------- */
  var days = $("[data-plan]");
  if (days) {
    days.addEventListener("change", function (e) {
      var cb = e.target; if (!cb.dataset.day) return;
      api("POST", "/api/plan/" + days.dataset.plan + "/day/" + cb.dataset.day, { done: cb.checked }).then(function (r) {
        var st = r.status, prog = $("[data-plan-progress]"), sum = $("[data-plan-summary]");
        if (prog) prog.value = st.done;
        if (sum) sum.textContent = st.done + " of " + st.total + " days done (" + st.percent + "%).";
        if (st.finished) toast("Plan complete — well done!");
      }, function () { cb.checked = !cb.checked; });
    });
    var today = $(".day.today"); if (today) today.scrollIntoView({ block: "center" });
  }

  /* ---------- Strong's download ---------- */
  var dl = $("[data-strongs-download]");
  if (dl) {
    var box = $("[data-strongs-status]"), bar2 = box && $("progress", box), msg = box && $("[data-strongs-message]", box);
    var poll = function () {
      api("GET", "/api/strongs-status").then(function (s) {
        box.hidden = false; msg.textContent = s.message;
        if (s.total) { bar2.max = s.total; bar2.value = s.done; }
        if (s.installed) { msg.textContent = "Ready — reloading…"; setTimeout(function () { location.reload(); }, 800); return; }
        if (s.state === "running") setTimeout(poll, 1500);
        else $("button", dl).disabled = false;
      });
    };
    dl.addEventListener("submit", function (e) {
      e.preventDefault(); $("button", dl).disabled = true;
      api("POST", dl.action, {}).then(poll, function () { $("button", dl).disabled = false; });
    });
    if (box && !box.hidden) poll();
  }

  /* ---------- cross-reference pop-up ---------- */
  var xm = $("#xmodal");
  if (xm) {
    var xmBody = $("#xm-body"), xmTitle = $("#xm-title"), xmOpen = $("#xm-open"), xmBack = $("[data-xm-back]");
    var xmStack = [], xmLastFocus = null;
    var xmCode = (document.querySelector("article.scripture") || {}).dataset;
    xmCode = xmCode ? xmCode.code : "";
    var xmClose = function () {
      xm.hidden = true; xmStack = []; document.documentElement.classList.remove("xm-open");
      if (xmLastFocus) xmLastFocus.focus();
    };
    var xmShow = function (ref, push) {
      if (push !== false) xmStack.push(ref);
      xmBack.hidden = xmStack.length < 2;
      xmTitle.textContent = ref.label || "Loading…"; xmBody.textContent = "Loading…";
      xmOpen.href = "/read/" + ref.ref.split("/").slice(0, 2).join("/") + "#v" + ref.ref.split("/")[2];
      var q = "?to=" + encodeURIComponent(ref.to || "") + (xmCode ? "&t=" + encodeURIComponent(xmCode) : "");
      api("GET", "/api/passage/" + ref.ref + q).then(function (r) {
        xmTitle.textContent = r.label + " (" + r.translation + ")"; xmOpen.href = r.url; xmBody.textContent = "";
        if (ref.note) { var why = document.createElement("p"); why.className = "xm-note"; why.textContent = ref.note; xmBody.appendChild(why); }
        var txt = document.createElement("div"); txt.className = "xm-text";
        r.verses.forEach(function (x) {
          var p = document.createElement("p"); p.className = x.target ? "xm-v is-target" : "xm-v";
          var n = document.createElement("sup"); n.textContent = x.n; p.appendChild(n);
          p.appendChild(document.createTextNode(" " + x.text)); txt.appendChild(p);
        });
        xmBody.appendChild(txt);
        if (r.related.length) {
          var h = document.createElement("h3"); h.textContent = "Related to " + r.label; xmBody.appendChild(h);
          var chips = document.createElement("div"); chips.className = "xm-chips";
          r.related.forEach(function (x) {
            var a = document.createElement("a"); a.href = "/read/" + x.book + "/" + x.chapter + "#v" + x.verse;
            a.textContent = x.label; a.title = x.note || "";
            a.dataset.ref = x.book + "/" + x.chapter + "/" + x.verse; a.dataset.to = x.to || x.verse; a.dataset.note = x.note || "";
            chips.appendChild(a);
          });
          xmBody.appendChild(chips);
        }
        xmBody.scrollTop = 0;
      }, function () { xmBody.textContent = "Couldn't load that passage."; });
    };
    var xmFrom = function (a) { return { ref: a.dataset.ref, to: a.dataset.to, note: a.dataset.note, label: a.textContent }; };
    document.addEventListener("click", function (e) {
      var a = e.target.closest && e.target.closest("a[data-ref]");
      if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
      e.preventDefault(); e.stopPropagation();
      var inside = xm.contains(a);
      if (!inside) { xmStack = []; xmLastFocus = a; }
      xm.hidden = false; document.documentElement.classList.add("xm-open");
      xmShow(xmFrom(a));
      $(".xm-close", xm).focus();
    }, true);
    $$("[data-xm-close]", xm).forEach(function (b) { b.addEventListener("click", xmClose); });
    xmBack.addEventListener("click", function () { xmStack.pop(); xmShow(xmStack[xmStack.length - 1], false); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !xm.hidden) xmClose(); });
  }

  /* ---------- devotional ---------- */
  var devo = $(".devotional[data-devo-key]");
  if (devo) {
    var now = new Date();
    var pad = function (n) { return (n < 10 ? "0" : "") + n; };
    var todayKey = pad(now.getMonth() + 1) + "-" + pad(now.getDate());
    // The server's clock may be in another time zone (a NAS); follow this device's date.
    if (!devo.dataset.devoExplicit && devo.dataset.devoKey !== todayKey) {
      location.replace("/devotional?date=" + todayKey + location.hash);
    } else if (!location.hash && !devo.dataset.devoExplicit && now.getHours() >= 14) {
      var ev = $("#evening"); if (ev) ev.scrollIntoView();
    }
    var today = $("[data-devo-today]"); if (today) today.href = "/devotional?date=" + todayKey;
    var picker = $("[data-devo-date]"), keyIn = $("[data-devo-key-input]");
    if (picker && keyIn) {
      picker.addEventListener("change", function () {
        if (!picker.value) return;
        keyIn.value = picker.value.slice(5);
        picker.form.submit();
      });
    }
  }

  /* ---------- release notes pop-up (desktop) ---------- */
  var rn = $("#rnmodal"), openNotes = function () {};
  if (rn) {
    var rnBody = $("#rn-body"), rnTitle = $("#rn-title");
    var inline = function (parent, text) {
      // **bold** (which may contain *italic*) and *italic*; everything else as plain text, never HTML
      text.split(/(\*\*.+?\*\*)/).forEach(function (chunk) {
        if (!chunk) return;
        var target = parent;
        if (/^\*\*.+\*\*$/.test(chunk)) {
          target = document.createElement("strong"); parent.appendChild(target); chunk = chunk.slice(2, -2);
        }
        chunk.split(/(\*[^*]+\*)/).forEach(function (part) {
          if (!part) return;
          if (/^\*[^*]+\*$/.test(part)) { var em = document.createElement("em"); em.textContent = part.slice(1, -1); target.appendChild(em); }
          else target.appendChild(document.createTextNode(part));
        });
      });
    };
    var renderNotes = function (md) {
      var frag = document.createDocumentFragment(), list = null, para = null;
      md.replace(/\r/g, "").split("\n").forEach(function (line) {
        var t = line.trim();
        if (!t) { list = null; para = null; return; }
        var m = t.match(/^[-*]\s+(.*)$/);
        var h = t.match(/^#{1,6}\s+(.*)$/);
        if (m) {
          if (!list) { list = document.createElement("ul"); frag.appendChild(list); }
          var li = document.createElement("li"); inline(li, m[1]); list.appendChild(li); para = null;
        } else if (h) {
          var hh = document.createElement("h3"); inline(hh, h[1]); frag.appendChild(hh); list = null; para = null;
        } else if (para) {
          para.appendChild(document.createTextNode(" ")); inline(para, t);
        } else {
          para = document.createElement("p"); inline(para, t); frag.appendChild(para); list = null;
        }
      });
      return frag;
    };
    var rnClose = function () { rn.hidden = true; document.documentElement.classList.remove("xm-open"); };
    openNotes = function (version) {
      rn.hidden = false; document.documentElement.classList.add("xm-open");
      rnTitle.textContent = "What's new in " + version; rnBody.textContent = "Loading…";
      $(".xm-close", rn).focus();
      fetch("/api/release-notes/" + encodeURIComponent(version), { credentials: "same-origin", headers: { "Accept": "application/json" } })
        .then(function (r) { return r.json(); })
        .then(function (n) {
          rnBody.textContent = "";
          if (n.error) { rnBody.textContent = n.error; return; }
          rnTitle.textContent = n.title || ("What's new in " + version);
          if (n.date) { var d = document.createElement("p"); d.className = "hint"; d.textContent = "Released " + n.date; rnBody.appendChild(d); }
          rnBody.appendChild(renderNotes(n.body || "No notes for this version."));
          rnBody.scrollTop = 0;
        }, function () { rnBody.textContent = "Couldn't load the release notes. Are you online?"; });
    };
    $$("[data-rn-close]", rn).forEach(function (b) { b.addEventListener("click", rnClose); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !rn.hidden) rnClose(); });
    $$("[data-notes-open]").forEach(function (b) {
      b.addEventListener("click", function () { openNotes(b.dataset.notesOpen); });
    });
    // Just updated? Show what's new once.
    var cur = rn.dataset.current, seen = load("seenVersion", "");
    if (seen && seen !== cur) setTimeout(function () { openNotes(cur); }, 600);
    store("seenVersion", cur);
  }

  /* ---------- file pickers: show the chosen file's name ---------- */
  $$(".filepick input[type=file]").forEach(function (inp) {
    var name = inp.closest(".filepick").querySelector("[data-file-name]");
    inp.addEventListener("change", function () {
      var f = inp.files && inp.files[0];
      name.textContent = f ? f.name : "No file chosen";
      name.classList.toggle("has-file", !!f);
    });
  });

  /* ---------- desktop updates ---------- */
  var ub = $("#update-bar");
  if (ub) {
    var ut = $("[data-update-text]", ub), up = $("[data-update-progress]", ub);
    $("[data-update-notes]", ub).addEventListener("click", function () {
      var v = this.dataset.version; if (v) openNotes(v);
    });
    var showUpdate = function (s) {
      if (!s.available || load("skip", "") === s.latest && s.phase === "idle") { ub.hidden = true; return; }
      ub.hidden = false;
      $("[data-update-notes]", ub).dataset.version = s.latest || "";
      var auto = s.kind !== "manual";
      $("[data-update-install]", ub).hidden = !auto || s.phase === "downloading" || s.phase === "installing";
      $("[data-update-download]", ub).hidden = auto;
      $("[data-update-download]", ub).href = s.notes_url || "#";
      $("[data-update-later]", ub).hidden = s.phase === "downloading" || s.phase === "installing";
      up.hidden = s.phase !== "downloading";
      up.value = s.progress || 0;
      ut.textContent = (s.phase === "idle" || !s.phase) ? "Version " + s.latest + " of NAS Bible Reader is available (you have " + s.current + ")."
        : s.message;
    };
    var pollUpdate = function () {
      api("GET", "/api/update").then(function (s) {
        showUpdate(s);
        if (s.phase === "downloading" || s.phase === "installing") setTimeout(pollUpdate, 1000);
      }, function () {});
    };
    $("[data-update-install]", ub).addEventListener("click", function () {
      api("POST", "/api/update/install", {}).then(function (s) { showUpdate(s); setTimeout(pollUpdate, 800); });
    });
    $("[data-update-later]", ub).addEventListener("click", function () {
      api("GET", "/api/update").then(function (s) { store("skip", s.latest); ub.hidden = true; });
    });
    setTimeout(pollUpdate, 1500);
  }
  var uc = $("[data-update-check]");
  if (uc) {
    uc.addEventListener("click", function () {
      var st = $("[data-update-status]"); st.textContent = "Checking…";
      api("GET", "/api/update?force=1").then(function (s) {
        if (s.error) st.textContent = s.error;
        else if (s.available) { st.textContent = "Version " + s.latest + " is available."; store("skip", ""); if (ub) showUpdate(s); }
        else st.textContent = "You're up to date.";
      });
    });
  }

  /* ---------- history and archaeology sheet ---------- */
  var hm = $("#hmodal");
  if (hm) {
    var hmBody = $("#hm-body"), hmTitle = $("#hm-title"), hmLast = null;
    var hmArt = document.querySelector("article.scripture");
    var el = function (tag, cls, text) {
      var n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n;
    };
    var hmSources = function (list) {
      if (!list.length) return null;
      var d = el("details", "hm-sources"); d.appendChild(el("summary", null, "Sources (" + list.length + ")"));
      var ul = el("ul");
      list.forEach(function (s) {
        var li = el("li"), a = el("a", null, s.title);
        a.href = s.url; a.target = "_blank"; a.rel = "noopener noreferrer";
        li.appendChild(a); ul.appendChild(li);
      });
      d.appendChild(ul); return d;
    };
    var hmNote = function (n, heading) {
      var sec = el("section", "hm-note");
      if (n.label) sec.appendChild(el("span", "hm-label", n.label));
      if (heading) sec.appendChild(el("h3", null, heading));
      sec.appendChild(el("p", null, n.text));
      if (n.finds.length) {
        var fh = el("h4", null, n.finds.length === 1 ? "Archaeological find" : "Archaeological finds");
        sec.appendChild(fh);
        n.finds.forEach(function (f) {
          var card = el("div", "hm-find");
          card.appendChild(el("strong", null, f.name));
          card.appendChild(el("p", null, f.what));
          if (f.why) card.appendChild(el("p", "hm-why", f.why));
          if (f.where) card.appendChild(el("p", "hm-where", "Where it is now: " + f.where));
          sec.appendChild(card);
        });
      }
      var src = hmSources(n.sources); if (src) sec.appendChild(src);
      return sec;
    };
    var hmClose = function () {
      hm.hidden = true; document.documentElement.classList.remove("hm-open");
      if (hmLast) hmLast.focus();
    };
    var hmOpen = function (btn) {
      if (!hmArt) return;
      hmLast = btn; hm.hidden = false; document.documentElement.classList.add("hm-open");
      hmBody.textContent = "Loading…"; hmTitle.textContent = "History";
      $(".hm-close", hm).focus();
      api("GET", "/api/history/" + hmArt.dataset.book + "/" + hmArt.dataset.chapter).then(function (r) {
        hmTitle.textContent = "History · " + r.reference; hmBody.textContent = "";
        r.chapter.forEach(function (n) { hmBody.appendChild(hmNote(n, n.title)); });
        if (!r.chapter.length) hmBody.appendChild(el("p", "hint", "No notes for this chapter yet. The background to the whole book is below."));
        r.book.forEach(function (n, i) { hmBody.appendChild(hmNote(n, i === 0 ? "About this book" : null)); });
        if (r.credit) hmBody.appendChild(el("p", "hm-credit", r.credit));
        hmBody.scrollTop = 0;
      }, function () { hmBody.textContent = "Couldn't load the history notes."; });
    };
    $$("[data-history-open]").forEach(function (b) { b.addEventListener("click", function () { hmOpen(b); }); });
    $$("[data-hm-close]", hm).forEach(function (b) { b.addEventListener("click", hmClose); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !hm.hidden) hmClose(); });
  }

  /* ---------- original words and topics sheet ---------- */
  var sm = $("#smodal");
  if (sm) {
    var smBody = $("#sm-body"), smTitle = $("#sm-title"), smBack = $("[data-sm-back]"), smStack = [], smLast = null;
    var mk = function (tag, cls, text) {
      var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n;
    };
    var refLink = function (label, b, c, v, to) {
      var a = mk("a", null, label);
      a.href = "/read/" + b + "/" + c + "#v" + v; a.dataset.ref = b + "/" + c + "/" + v; a.dataset.to = to || v;
      return a;
    };
    var credit = function (text, url) {
      var p = mk("p", "hm-credit");
      if (url) { var a = mk("a", null, text); a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer"; p.appendChild(a); }
      else p.textContent = text;
      return p;
    };
    var smClose = function () {
      sm.hidden = true; smStack = []; document.documentElement.classList.remove("hm-open");
      if (smLast) smLast.focus();
    };
    var smRender = function (view) {
      smBack.hidden = smStack.length < 2;
      smTitle.textContent = view.title; smBody.textContent = "Loading…";
      api("GET", view.url).then(function (r) {
        smBody.textContent = ""; view.draw(r); smBody.scrollTop = 0;
      }, function () { smBody.textContent = view.fail; });
    };
    var smPush = function (view) { smStack.push(view); smRender(view); };
    var smOpen = function (view, btn) {
      smLast = btn || null; smStack = []; sm.hidden = false; document.documentElement.classList.add("hm-open");
      smPush(view); $(".hm-close[data-sm-close]", sm).focus();
    };
    smBack.addEventListener("click", function () { smStack.pop(); smRender(smStack[smStack.length - 1]); });
    $$("[data-sm-close]", sm).forEach(function (b) { b.addEventListener("click", smClose); });
    // capture phase: runs before the cross-reference pop-up closes itself, so Escape closes only the top layer
    document.addEventListener("keydown", function (e) {
      var xm = $("#xmodal");
      if (e.key === "Escape" && !sm.hidden && (!xm || xm.hidden)) smClose();
    }, true);

    var entryView = function (sid, lemma) {
      return {
        title: lemma ? lemma + " · " + sid : sid, url: "/api/lexicon/" + encodeURIComponent(sid),
        fail: "No dictionary entry for " + sid + ".",
        draw: function (e) {
          smTitle.textContent = (e.lemma || e.id) + " · " + e.id;
          var head = mk("div", "ow-entry-head");
          var lem = mk("p", "ow-lemma", e.lemma);
          lem.lang = e.lang === "Hebrew" ? "he" : "grc"; lem.dir = e.lang === "Hebrew" ? "rtl" : "ltr";
          head.appendChild(lem);
          head.appendChild(mk("p", "ow-sub", [e.translit, e.gloss].filter(Boolean).join(" · ")));
          head.appendChild(mk("p", "hint", e.lang + " · used " + e.occurrences + " time" + (e.occurrences === 1 ? "" : "s") +
            " in " + e.verses_total + " verse" + (e.verses_total === 1 ? "" : "s")));
          smBody.appendChild(head);
          if (e.renderings.length) {
            smBody.appendChild(mk("h4", "ow-h", "How it's translated"));
            var chips = mk("p", "ws-chips");
            e.renderings.forEach(function (x) {
              var c = mk("span", "ws-chip", x.text + " "); c.appendChild(mk("small", null, String(x.count))); chips.appendChild(c);
            });
            smBody.appendChild(chips);
          }
          if (e.definition) {
            smBody.appendChild(mk("h4", "ow-h", "Dictionary"));
            var def = mk("div", "ws-def ow-def"); def.innerHTML = e.definition;  // server allows only b, i, br and reference links
            smBody.appendChild(def);
          }
          smBody.appendChild(mk("h4", "ow-h", "Where else it's used"));
          var ul = mk("ul", "ow-uses");
          e.verses.forEach(function (x) {
            var li = mk("li"); li.appendChild(refLink(x.label, x.book, x.chapter, x.verse));
            li.appendChild(mk("span", "ws-gloss", " “" + x.glosses + "”")); ul.appendChild(li);
          });
          smBody.appendChild(ul);
          var more = mk("p");
          var full = mk("a", "btn", e.verses_total > e.verses.length ? "See all " + e.verses_total + " verses" : "Open the full word study");
          full.href = e.url; more.appendChild(full); smBody.appendChild(more);
          smBody.appendChild(credit(e.credit, "https://www.STEPBible.org"));
        }
      };
    };

    var originalView = function (b, c, v) {
      return {
        title: "Original words", url: "/api/original/" + b + "/" + c + "/" + v,
        fail: "Couldn't load the original words for this verse.",
        draw: function (r) {
          smTitle.textContent = "Original words · " + r.reference;
          var lang = r.words.length ? r.words[r.words.length - 1].lang : "";
          smBody.appendChild(mk("p", "hint", lang + " · tap a word to see its meaning and where else it's used."));
          var list = mk("ol", "ow-words" + (lang === "Greek" ? "" : " is-hebrew"));
          var titleShown = false;
          r.words.forEach(function (w) {
            if (w.title && !titleShown) { list.appendChild(mk("li", "ow-group", "Psalm title")); titleShown = true; }
            if (!w.title && titleShown) { list.appendChild(mk("li", "ow-group", "Verse")); titleShown = false; }
            var li = mk("li", "ow-word");
            var btn = mk("button", "ow-btn"); btn.type = "button";
            var orig = mk("span", "ow-orig", w.word);
            orig.lang = w.lang === "Greek" ? "grc" : "he"; orig.dir = w.lang === "Greek" ? "ltr" : "rtl";
            btn.appendChild(orig);
            btn.appendChild(mk("span", "ow-tr", w.translit));
            btn.appendChild(mk("span", "ow-gloss", w.gloss));
            var meta = mk("span", "ow-meta", [w.strong, w.meaning && w.meaning !== w.gloss ? w.meaning : ""].filter(Boolean).join(" · "));
            btn.appendChild(meta);
            if (w.grammar) btn.appendChild(mk("span", "ow-gram", w.grammar));
            if (w.note) btn.appendChild(mk("span", "ow-note", w.note));
            if (w.strong) btn.addEventListener("click", function () { smPush(entryView(w.strong, w.lemma)); });
            else btn.disabled = true;
            li.appendChild(btn); list.appendChild(li);
          });
          smBody.appendChild(list);
          smBody.appendChild(credit(r.credit, r.credit_url));
        }
      };
    };

    var topicsView = function (b, c, v) {
      return {
        title: "Topics", url: "/api/topics/" + b + "/" + c + "/" + v,
        fail: "Couldn't load the topics for this verse.",
        draw: function (r) {
          smTitle.textContent = "Topics · " + r.reference;
          if (!r.topics.length) {
            smBody.appendChild(mk("p", null, "This verse isn't listed under any topic yet."));
          }
          var ul = mk("ul", "vt-list");
          r.topics.forEach(function (t) {
            var li = mk("li", "vt-item");
            var a = mk("a", "vt-name", t.name); a.href = t.url; li.appendChild(a);
            li.appendChild(mk("span", "topic-src", " " + t.source));
            if (t.labels.length) li.appendChild(mk("p", "vt-labels", t.labels.join(" · ")));
            if (t.doctrines.length) {
              var p = mk("p", "vt-doc", "Overview: ");
              t.doctrines.forEach(function (d, i) {
                var da = mk("a", null, d.name); da.href = d.url; p.appendChild(da);
                if (i < t.doctrines.length - 1) p.appendChild(document.createTextNode(", "));
              });
              li.appendChild(p);
            }
            ul.appendChild(li);
          });
          smBody.appendChild(ul);
          smBody.appendChild(credit(r.credit));
        }
      };
    };

    window.nbrStudy = {
      original: function (b, c, v, btn) { smOpen(originalView(b, c, v), btn); },
      topics: function (b, c, v, btn) { smOpen(topicsView(b, c, v), btn); }
    };
  }

  /* ---------- offline support ---------- */
  if (root.getAttribute("data-desktop") !== "1" && "serviceWorker" in navigator && window.isSecureContext) {
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(function () {});
  }
})();

// If this profile's sign-in runs out while a page is open, go back to the sign-in page.
(function () {
  if (location.pathname.indexOf("/account") === 0 || location.pathname.indexOf("/profiles") === 0) return;
  function check() {
    fetch("/api/account/expired", { headers: { Accept: "application/json" }, credentials: "same-origin" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (d && d.expired) location.replace("/account?expired=1&next=" + encodeURIComponent(location.pathname + location.search));
      })
      .catch(function () {});
  }
  setInterval(function () { if (document.visibilityState === "visible") check(); }, 60000);
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") check(); });
})();
