/* Sharing devotionals (the same as the website's web/src/app/devoshare.js).
   "Share…" uses the system share sheet where there is one, otherwise copies the text and link.
   "Post to friends" posts it to Community through this app's /api/community routes.
   Also: the "Listen to today's devotional" button opens the narration player. */
(function () {
  "use strict";
  var csrf = (document.querySelector('meta[name="csrf-token"]') || {}).content || "";

  function toast(msg) {
    var t = document.getElementById("toast");
    if (!t) { window.alert(msg); return; }
    t.textContent = msg; t.classList.add("show");
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("show"); }, 2600);
  }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function what(b) { return { title: b.getAttribute("data-title"), text: b.getAttribute("data-text"), url: b.getAttribute("data-url") }; }
  function asPost(s) { return s.text + "\n" + s.url; }

  function copy(all) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(all).then(function () { toast("Copied. Paste it into a message or email."); },
        function () { window.prompt("Copy this and send it:", all); });
    }
    window.prompt("Copy this and send it:", all);
  }
  function share(s) {
    if (navigator.share) {
      navigator.share({ title: s.title, text: s.text, url: s.url }).catch(function (e) { if (!e || e.name !== "AbortError") copy(asPost(s)); });
      return;
    }
    copy(asPost(s));
  }

  function sheet(title) {
    var wrap = el("div", "xmodal ev-sheet"); wrap.setAttribute("role", "presentation");
    var back = el("div", "xmodal-backdrop");
    var box = el("div", "xmodal-box"); box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-label", title);
    var head = el("div", "xmodal-head"), x = el("button", "xm-close", "×");
    x.type = "button"; x.setAttribute("aria-label", "Close");
    var body = el("div", "xmodal-body");
    head.appendChild(el("h2", "", title)); head.appendChild(x); box.appendChild(head); box.appendChild(body);
    wrap.appendChild(back); wrap.appendChild(box); document.body.appendChild(wrap);
    document.documentElement.classList.add("xm-open");
    var esc = function (e) { if (e.key === "Escape") close(); };
    var close = function () { wrap.remove(); document.documentElement.classList.remove("xm-open"); document.removeEventListener("keydown", esc); };
    back.addEventListener("click", close); x.addEventListener("click", close); document.addEventListener("keydown", esc);
    return { body: body, close: close };
  }

  function post(s) {
    var box = sheet("Post to friends");
    var form = el("form", "panel cm-compose");
    var text = el("textarea", "cm-text"); text.rows = 4; text.maxLength = 2000; text.value = asPost(s); text.setAttribute("aria-label", "Your post");
    var vis = el("select"); vis.setAttribute("aria-label", "Who can see it");
    [["friends", "Friends"], ["public", "Everyone"]].forEach(function (o) { var op = el("option", "", o[1]); op.value = o[0]; vis.appendChild(op); });
    var row = el("div", "cm-compose-row"), lab = el("label", "cm-vis", "Who sees it ");
    var submit = el("button", "primary", "Post"); submit.type = "submit";
    var msg = el("p", "auth-msg"); msg.setAttribute("role", "status");
    lab.appendChild(vis); row.appendChild(lab); row.appendChild(submit);
    form.appendChild(text); form.appendChild(row); form.appendChild(msg);
    form.addEventListener("submit", function (e) {
      e.preventDefault(); submit.disabled = true; msg.textContent = "";
      fetch("/api/community/posts", { method: "POST", credentials: "same-origin",
        headers: { "X-CSRF-Token": csrf, "Accept": "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "text", body: text.value, visibility: vis.value }) })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) { var er = new Error(d.error || "Something went wrong."); er.code = d.code; throw er; } return d; }); },
              function () { throw new Error("Can't reach the community right now. Check your connection."); })
        .then(function () { toast(vis.value === "public" ? "Posted for everyone" : "Posted for your friends"); box.close(); },
              function (err) { msg.className = "auth-msg error"; msg.textContent = err.code === "profile_required" ? "Open Community to choose your name first." : err.message; submit.disabled = false; });
    });
    box.body.appendChild(form);
    setTimeout(function () { text.focus(); }, 0);
  }

  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-devo-share], [data-devo-post], [data-narration]");
    if (!b) return;
    if (b.hasAttribute("data-narration")) {
      var wrap = b.parentNode.querySelector(".turn-audio-player");
      wrap.hidden = false; b.hidden = true; b.setAttribute("aria-expanded", "true");
      var a = wrap.querySelector("audio"); if (a && a.play) { var p = a.play(); if (p && p.catch) p.catch(function () {}); }
      return;
    }
    if (b.hasAttribute("data-devo-post")) post(what(b)); else share(what(b));
  });
})();
