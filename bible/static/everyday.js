/* NAS Bible Reader — verse of the day, reading streaks, verse images and read aloud.
   Kept in its own file so it stays independent of app.js. */
(function () {
  "use strict";
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var csrf = ($('meta[name="csrf-token"]') || {}).content || "";
  var desktop = document.documentElement.getAttribute("data-desktop") === "1";

  function store(k, v) { try { localStorage.setItem("nbr." + k, v); } catch (e) {} }
  function load(k, d) { try { var v = localStorage.getItem("nbr." + k); return v === null ? d : v; } catch (e) { return d; } }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function today() { var d = new Date(); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function toast(msg) {
    var t = $("#toast"); if (!t) return;
    t.textContent = msg; t.classList.add("show");
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("show"); }, 3200);
  }
  function post(url, body) {
    return fetch(url, { method: "POST", credentials: "same-origin",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, "Accept": "application/json" },
      body: JSON.stringify(body || {}) }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
  }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  /* ---------- verse of the day ---------- */
  $$("[data-votd]").forEach(function (card) {
    var t = today();
    if (card.querySelector("[data-votd-close]") && load("votdHidden", "") === t) { card.hidden = true; return; }
    var close = card.querySelector("[data-votd-close]");
    if (close) close.addEventListener("click", function () { card.hidden = true; store("votdHidden", t); });
    if (card.dataset.votdDate === t) return;
    // The server (a NAS, say) may be in another time zone: follow this device's date.
    fetch("/api/votd?date=" + t, { credentials: "same-origin", headers: { "Accept": "application/json" } })
      .then(function (r) { return r.json(); }).then(function (v) {
        card.dataset.votdDate = v.date;
        $("[data-votd-text]", card).textContent = "\u201c" + v.text + "\u201d";
        var a = $("[data-votd-link]", card);
        a.textContent = v.label; a.href = v.url;
        a.dataset.ref = v.book + "/" + v.chapter + "/" + v.verse; a.dataset.to = v.to;
      }).catch(function () {});
  });

  /* ---------- reading streak ---------- */
  var article = $("article.scripture");
  if (article) {
    var key = "streakRead";
    var seconds = 0, timer = setInterval(function () {
      if (document.visibilityState !== "visible") return;
      seconds += 1;
      if (seconds >= 20) {
        clearInterval(timer);
        if (load(key, "") === today()) return;
        post("/api/streak", { kind: "read", date: today() }).then(function (s) {
          store(key, today());
          if (s.current > 1) toast(s.current + " days in a row. Keep going!");
        }).catch(function () {});
      }
    }, 1000);
  }
  var devoDone = $("[data-devo-done]");
  if (devoDone) {
    if (load("devoDone", "") === today()) { devoDone.disabled = true; devoDone.textContent = "✓ Read today"; }
    devoDone.addEventListener("click", function () {
      post("/api/devotional-read", { date: today() }).then(function () {
        store("devoDone", today()); devoDone.disabled = true; devoDone.textContent = "✓ Read today";
        toast("Marked as read. It counts towards your reading streak.");
      }).catch(function () { toast("Couldn't save that. Try again."); });
    });
  }

  /* ---------- a simple sheet (same look as the cross-reference pop-up) ---------- */
  function sheet(title) {
    var wrap = el("div", "xmodal ev-sheet"); wrap.setAttribute("role", "presentation");
    var back = el("div", "xmodal-backdrop");
    var box = el("div", "xmodal-box"); box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true");
    var head = el("div", "xmodal-head"), h = el("h2", "", title), x = el("button", "xm-close", "×");
    x.type = "button"; x.setAttribute("aria-label", "Close");
    var body = el("div", "xmodal-body"), foot = el("div", "xmodal-foot ev-foot");
    head.appendChild(h); head.appendChild(x); box.appendChild(head); box.appendChild(body); box.appendChild(foot);
    wrap.appendChild(back); wrap.appendChild(box); document.body.appendChild(wrap);
    document.documentElement.classList.add("xm-open");
    var close = function () { wrap.remove(); document.documentElement.classList.remove("xm-open"); document.removeEventListener("keydown", esc); };
    var esc = function (e) { if (e.key === "Escape") close(); };
    back.addEventListener("click", close); x.addEventListener("click", close); document.addEventListener("keydown", esc);
    setTimeout(function () { x.focus(); }, 0);
    return { body: body, foot: foot, close: close };
  }

  /* ---------- verse images ---------- */
  var STYLES = [
    { name: "Parchment", bg: ["#f6efe0", "#e9dcc0"], ink: "#3a2c1a", accent: "#8a5a1c" },
    { name: "Walnut", bg: ["#4a3a26", "#2c2217"], ink: "#f6eedd", accent: "#e0c08f" },
    { name: "Dawn", bg: ["#f3d9b8", "#c98b62"], ink: "#2f2016", accent: "#5a3313" },
    { name: "Night", bg: ["#1d2533", "#0f141d"], ink: "#eef1f6", accent: "#d9b779" }
  ];
  function verseText(v) {
    var t = v.querySelector(".vtext"); if (!t) return "";
    var c = t.cloneNode(true); $$("sup", c).forEach(function (s) { s.remove(); });
    return c.textContent.replace(/\s+/g, " ").trim();
  }
  function wrapLines(ctx, text, width) {
    var words = text.split(" "), lines = [], line = "";
    words.forEach(function (w) {
      var test = line ? line + " " + w : w;
      if (ctx.measureText(test).width > width && line) { lines.push(line); line = w; } else { line = test; }
    });
    if (line) lines.push(line);
    return lines;
  }
  function draw(canvas, text, ref, style, square) {
    var W = 1080, H = square ? 1080 : 1350, ctx = canvas.getContext("2d");
    canvas.width = W; canvas.height = H;
    var g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, style.bg[0]); g.addColorStop(1, style.bg[1]);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = style.accent; ctx.globalAlpha = .35; ctx.lineWidth = 3; ctx.strokeRect(48, 48, W - 96, H - 96); ctx.globalAlpha = 1;
    var size = 64, lines, margin = 130, serif = 'Georgia, "Times New Roman", serif';
    do {
      ctx.font = "italic " + size + "px " + serif;
      lines = wrapLines(ctx, "\u201c" + text + "\u201d", W - margin * 2);
      size -= 2;
    } while (lines.length * size * 1.45 > H - 420 && size > 26);
    size += 2;
    var lh = size * 1.45, top = (H - lines.length * lh - 120) / 2 + size;
    ctx.fillStyle = style.ink; ctx.textAlign = "center";
    lines.forEach(function (l, i) { ctx.fillText(l, W / 2, top + i * lh); });
    ctx.fillStyle = style.accent; ctx.font = "600 40px " + serif;
    ctx.fillText(ref, W / 2, top + lines.length * lh + 50);
    ctx.globalAlpha = .55; ctx.font = "26px system-ui, sans-serif"; ctx.fillStyle = style.ink;
    ctx.fillText("King James Version", W / 2, H - 92); ctx.globalAlpha = 1;
  }
  function shareImage(start) {
    var art = $("article.scripture"); if (!art || !start) return;
    var book = $("h1", art) ? $("h1", art).textContent.trim() : "";
    var verses = [start], s = sheet("Share as image");
    var canvas = el("canvas", "ev-canvas"); canvas.setAttribute("aria-label", "Preview of the verse image");
    var styleIdx = +load("imgStyle", "0") || 0, square = load("imgShape", "square") === "square";
    var controls = el("div", "ev-controls");
    var styles = el("div", "ev-styles"); styles.setAttribute("role", "group"); styles.setAttribute("aria-label", "Background");
    STYLES.forEach(function (st, i) {
      var b = el("button", "ev-style ev-style-" + i, st.name); b.type = "button";
      b.addEventListener("click", function () { styleIdx = i; store("imgStyle", i); render(); });
      styles.appendChild(b);
    });
    var shape = el("button", "", ""); shape.type = "button";
    var more = el("button", "", "+ Next verse"); more.type = "button";
    var fewer = el("button", "", "− Last verse"); fewer.type = "button";
    controls.appendChild(styles); controls.appendChild(shape); controls.appendChild(more); controls.appendChild(fewer);
    s.body.appendChild(canvas); s.body.appendChild(controls);
    var label = function () {
      var a = +verses[0].dataset.v, b = +verses[verses.length - 1].dataset.v;
      return book + ":" + a + (b > a ? "\u2013" + b : "");
    };
    function render() {
      draw(canvas, verses.map(verseText).join(" "), label(), STYLES[styleIdx], square);
      shape.textContent = square ? "Square" : "Portrait";
      $$(".ev-style", styles).forEach(function (b, i) { b.setAttribute("aria-pressed", i === styleIdx ? "true" : "false"); });
      fewer.disabled = verses.length < 2;
      var next = verses[verses.length - 1].parentNode && nextVerse(verses[verses.length - 1]);
      more.disabled = !next || verses.length >= 6;
    }
    function nextVerse(v) { var n = v.nextElementSibling; while (n && !n.classList.contains("verse")) n = n.nextElementSibling; return n; }
    shape.addEventListener("click", function () { square = !square; store("imgShape", square ? "square" : "portrait"); render(); });
    more.addEventListener("click", function () { var n = nextVerse(verses[verses.length - 1]); if (n) { verses.push(n); render(); } });
    fewer.addEventListener("click", function () { if (verses.length > 1) { verses.pop(); render(); } });
    var save = el("button", "primary", desktop ? "Save to Downloads" : "Download"); save.type = "button";
    save.addEventListener("click", function () {
      var name = label().replace(/[^A-Za-z0-9 _-]+/g, " ").trim(), png = canvas.toDataURL("image/png");
      if (desktop) {
        post("/api/save-image", { png: png, name: name }).then(function (r) { toast("Saved " + r.name + " in your Downloads folder."); })
          .catch(function () { toast("Couldn't save the image."); });
      } else {
        var a = el("a"); a.href = png; a.download = name + ".png"; document.body.appendChild(a); a.click(); a.remove();
      }
    });
    s.foot.appendChild(save);
    if (navigator.clipboard && window.ClipboardItem && canvas.toBlob) {
      var copy = el("button", "", "Copy image"); copy.type = "button";
      copy.addEventListener("click", function () {
        canvas.toBlob(function (blob) {
          navigator.clipboard.write([new ClipboardItem({ "image/png": blob })])
            .then(function () { toast("Image copied. Paste it into a message or post."); })
            .catch(function () { toast("Couldn't copy the image here. Use " + save.textContent + " instead."); });
        }, "image/png");
      });
      s.foot.appendChild(copy);
    }
    render();
  }
  $$("[data-share-image]").forEach(function (b) {
    b.addEventListener("click", function () { shareImage($(".verse.selected")); });
  });

  /* ---------- read aloud ----------
     The KJV has a recorded natural voice ("George", made with the free Kokoro voice) hosted at
     nas-bible-audio.pages.dev, with each verse's start time so the verse being read lights up.
     Other translations, chapters that can't be loaded (offline) and anyone who picks one of the
     computer's own voices use speech synthesis instead. */
  var AUDIO_BASE = "https://nas-bible-audio.pages.dev", NATURAL = "natural";
  var synth = window.speechSynthesis && window.SpeechSynthesisUtterance ? window.speechSynthesis : null;
  var listenBtn = $("[data-listen]"), listenFrom = $("[data-listen-from]");
  var recorded = article && article.getAttribute("data-code") === "kjv";
  if (article && listenBtn && (synth || recorded)) {
    listenBtn.hidden = false; if (listenFrom) listenFrom.hidden = false;
    var bar = null, queue = [], idx = 0, playing = false, paused = false, voices = [];
    var audio = null, times = null, cur = -1, fallback = false;
    var rate = parseFloat(load("ttsRate", "1")) || 1;
    function natural() { return recorded && !fallback && load("ttsVoice2", NATURAL) === NATURAL; }
    function pickVoices() {
      if (!synth) return [];
      voices = synth.getVoices().filter(function (v) { return /^en/i.test(v.lang); });
      if (!voices.length) voices = synth.getVoices();
      return voices;
    }
    function chosenVoice() {
      var name = load("ttsVoice2", ""), all = pickVoices();
      return all.filter(function (v) { return v.name === name; })[0] ||
        all.filter(function (v) { return /en[-_]US/i.test(v.lang) && v.localService; })[0] || all[0] || null;
    }
    function mark(v) {
      $$(".verse.speaking").forEach(function (x) { x.classList.remove("speaking"); });
      if (v) { v.classList.add("speaking"); v.scrollIntoView({ block: "center", behavior: "smooth" }); }
    }
    function verseNode(n) { return queue.filter(function (x) { return x.getAttribute("data-v") === String(n); })[0] || null; }
    function buildBar() {
      if (bar) return bar;
      bar = el("div", "tts-bar"); bar.setAttribute("role", "region"); bar.setAttribute("aria-label", "Read aloud");
      var pp = el("button", "primary tts-pp", "Pause"); pp.type = "button";
      var stop = el("button", "", "Stop"); stop.type = "button";
      var speed = el("select"); speed.setAttribute("aria-label", "Speed");
      [0.75, 0.9, 1, 1.15, 1.3, 1.5].forEach(function (r) { var o = el("option", "", r + "×"); o.value = r; if (r === rate) o.selected = true; speed.appendChild(o); });
      var voice = el("select", "tts-voice"); voice.setAttribute("aria-label", "Voice");
      function fillVoices() {
        voice.textContent = "";
        var nat = recorded && load("ttsVoice2", NATURAL) === NATURAL;
        if (recorded) { var o = el("option", "", "Natural voice (George)"); o.value = NATURAL; o.selected = nat; voice.appendChild(o); }
        var c = nat ? null : chosenVoice();
        pickVoices().forEach(function (v) { var o = el("option", "", v.name); o.value = v.name; if (c && v.name === c.name) o.selected = true; voice.appendChild(o); });
      }
      fillVoices(); if (synth && synth.onvoiceschanged !== undefined) synth.onvoiceschanged = fillVoices;
      var cont = el("label", "tts-cont"), cb = el("input"); cb.type = "checkbox"; cb.checked = load("ttsContinue", "0") === "1";
      cont.appendChild(cb); cont.appendChild(document.createTextNode(" Next chapter"));
      pp.addEventListener("click", function () {
        if (paused) {
          paused = false; pp.textContent = "Pause";
          if (audio && natural()) audio.play().catch(function () {}); else if (synth) synth.resume();
        } else {
          paused = true; pp.textContent = "Resume";
          if (audio && natural()) audio.pause(); else if (synth) synth.pause();
        }
      });
      stop.addEventListener("click", stopAll);
      speed.addEventListener("change", function () {
        rate = parseFloat(speed.value); store("ttsRate", rate);
        if (audio && natural()) audio.playbackRate = rate; else restartAt(idx);
      });
      voice.addEventListener("change", function () { store("ttsVoice2", voice.value); restartAt(currentIndex()); });
      cb.addEventListener("change", function () { store("ttsContinue", cb.checked ? "1" : "0"); });
      bar.appendChild(pp); bar.appendChild(stop); bar.appendChild(speed); bar.appendChild(voice); bar.appendChild(cont);
      document.body.appendChild(bar);
      return bar;
    }
    function currentIndex() {
      if (audio && times && cur >= 0) { var n = verseNode(times[cur][0]); if (n) return queue.indexOf(n); }
      return idx;
    }
    function finished() {
      playing = false; mark(null);
      var next = $('a[rel="next"]');
      if (next && load("ttsContinue", "0") === "1") { store("ttsAutostart", "1"); location.href = next.href; return; }
      stopAll();
    }
    function halt() {
      if (synth) synth.cancel();
      if (audio) { audio.pause(); audio.ontimeupdate = audio.onended = audio.onerror = null; audio = null; }
      cur = -1;
    }
    function useDeviceVoice(msg) {
      fallback = true;
      if (!synth) { toast(msg); stopAll(); return; }
      toast(msg + " Your computer's voice will read it instead.");
      speakNext();
    }
    function playRecorded() {
      var base = AUDIO_BASE + "/kjv/" + article.getAttribute("data-book") + "/" + article.getAttribute("data-chapter");
      var ready = times ? Promise.resolve(times) : fetch(base + ".json", { mode: "cors" }).then(function (r) {
        if (!r.ok) throw new Error("not recorded");
        return r.json();
      }).then(function (d) { times = d.verses; return times; });
      ready.then(function () {
        if (!playing) return;
        audio = new Audio(base + ".mp3"); audio.preload = "auto"; audio.playbackRate = rate;
        var from = queue[idx], hit = from ? times.filter(function (t) { return String(t[0]) === from.getAttribute("data-v"); })[0] : null;
        audio.ontimeupdate = function () {
          var t = audio.currentTime, i = -1;
          for (var k = 0; k < times.length && times[k][1] <= t + 0.05; k++) i = k;
          if (i !== cur) { cur = i; mark(i >= 0 ? verseNode(times[i][0]) : null); }
        };
        audio.onended = function () { if (playing) finished(); };
        audio.onerror = function () { if (playing) { halt(); useDeviceVoice("Couldn't load the recording."); } };
        var go = function () {
          if (hit && idx > 0) audio.currentTime = hit[1];
          audio.play().catch(function () { if (playing) { paused = true; $(".tts-pp", bar).textContent = "Resume"; } });
        };
        if (hit && idx > 0 && audio.readyState < 1) audio.addEventListener("loadedmetadata", go, { once: true }); else go();
      }).catch(function () { if (playing) useDeviceVoice("The recording couldn't be loaded (are you offline?)."); });
    }
    function speakNext() {
      if (!playing) return;
      if (idx >= queue.length) { finished(); return; }
      var v = queue[idx], u = new SpeechSynthesisUtterance(verseText(v));
      var voice = chosenVoice(); if (voice) { u.voice = voice; u.lang = voice.lang; }
      u.rate = rate;
      u.onend = function () { if (playing && !paused) { idx += 1; speakNext(); } };
      u.onerror = function (e) { if (e.error !== "interrupted" && e.error !== "canceled") { idx += 1; speakNext(); } };
      mark(v); synth.speak(u);
    }
    function begin() { if (natural()) playRecorded(); else if (synth) speakNext(); }
    function restartAt(i) {
      if (!playing) return;
      halt(); fallback = false; idx = Math.max(0, i); paused = false; $(".tts-pp", bar).textContent = "Pause";
      setTimeout(begin, 60);
    }
    function start(from) {
      halt(); fallback = false;
      queue = $$(".verse", article); idx = Math.max(0, queue.indexOf(from)); playing = true; paused = false;
      buildBar().hidden = false; $(".tts-pp", bar).textContent = "Pause";
      listenBtn.setAttribute("aria-pressed", "true");
      begin();
    }
    function stopAll() {
      playing = false; paused = false; halt(); mark(null);
      if (bar) bar.hidden = true; listenBtn.setAttribute("aria-pressed", "false");
    }
    function sounding() { return audio ? !audio.paused : !!(synth && synth.speaking); }
    listenBtn.addEventListener("click", function () { if (playing) stopAll(); else start(null); });
    if (listenFrom) listenFrom.addEventListener("click", function () { start($(".verse.selected")); });
    window.addEventListener("pagehide", halt);
    if (load("ttsAutostart", "0") === "1") {
      store("ttsAutostart", "0");
      // Some engines only play after a tap; offer a one-tap continue if it doesn't start.
      setTimeout(function () {
        start(null);
        setTimeout(function () {
          if (playing && !sounding()) { stopAll(); toast("Tap ▶ Listen to keep reading aloud."); }
        }, 2500);
      }, 400);
    }
  }
})();
