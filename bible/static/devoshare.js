/* Sharing devotionals (the same as the website's web/src/app/devoshare.js).
   "Share…" uses the system share sheet where there is one, otherwise copies the text and link.
   "Post to Community" posts it through this app's /api/community routes.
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
    // The link shows as a card (what it points to), not raw text; it's added back when posting.
    var PL = window.NBRPostLinks, pre = PL ? PL.split(asPost(s)) : { text: asPost(s), links: [], urls: [] }, urls = pre.urls.slice();
    var text = el("textarea", "cm-text"); text.rows = 3; text.maxLength = 2000; text.value = pre.text; text.setAttribute("aria-label", "Your post");
    var linkCards = PL && pre.links.length ? PL.cards(pre.links, function (i) { urls = urls.filter(function (u) { return u !== pre.urls[i]; }); }) : null;
    var vis = el("select"); vis.setAttribute("aria-label", "Who can see it");
    [["friends", "Friends"], ["public", "Everyone"]].forEach(function (o) { var op = el("option", "", o[1]); op.value = o[0]; vis.appendChild(op); });
    var row = el("div", "cm-compose-row"), lab = el("label", "cm-vis", "Who sees it ");
    var submit = el("button", "primary", "Post"); submit.type = "submit";
    var msg = el("p", "auth-msg"); msg.setAttribute("role", "status");
    lab.appendChild(vis); row.appendChild(lab); row.appendChild(submit);
    form.appendChild(text); if (linkCards) form.appendChild(linkCards); form.appendChild(row); form.appendChild(msg);
    form.addEventListener("submit", function (e) {
      e.preventDefault(); submit.disabled = true; msg.textContent = "";
      fetch("/api/community/posts", { method: "POST", credentials: "same-origin",
        headers: { "X-CSRF-Token": csrf, "Accept": "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "text", body: [text.value.trim()].concat(urls).filter(Boolean).join("\n"), visibility: vis.value }) })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) { var er = new Error(d.error || "Something went wrong."); er.code = d.code; throw er; } return d; }); },
              function () { throw new Error("Can't reach the community right now. Check your connection."); })
        .then(function () { toast(vis.value === "public" ? "Posted for everyone" : "Posted for your friends"); box.close(); },
              function (err) { msg.className = "auth-msg error"; msg.textContent = err.code === "profile_required" ? "Open Community to choose your name first." : err.message; submit.disabled = false; });
    });
    box.body.appendChild(form);
    setTimeout(function () { text.focus(); }, 0);
  }

  /* One "Share" button per place: it opens a small menu (share sheet or copy, Post to Community, Copy link). */
  var open = null;
  function closeMenu(focusBack) {
    if (!open) return;
    open.menu.hidden = true; open.btn.setAttribute("aria-expanded", "false");
    if (focusBack) open.btn.focus();
    open = null;
  }
  function data(box) { return { title: box.getAttribute("data-title"), text: box.getAttribute("data-text"), url: box.getAttribute("data-url") }; }
  function copyLink(s) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(s.url).then(function () { toast("Link copied."); }, function () { window.prompt("Copy this link:", s.url); });
    }
    window.prompt("Copy this link:", s.url);
  }

  document.addEventListener("click", function (e) {
    var n = e.target.closest && e.target.closest("[data-narration]");
    if (n) {
      var wrap = n.parentNode.querySelector(".turn-audio-player");
      wrap.hidden = false; n.hidden = true; n.setAttribute("aria-expanded", "true");
      var a = wrap.querySelector("audio"); if (a && a.play) { var p = a.play(); if (p && p.catch) p.catch(function () {}); }
      return;
    }
    var t = e.target.closest && e.target.closest("[data-share-toggle]");
    if (t) {
      var box = t.closest("[data-share]"), menu = box.querySelector(".share-menu");
      if (open && open.btn === t) { closeMenu(false); return; }
      closeMenu(false);
      var first = menu.querySelector('[data-share-act="share"]');
      if (first) first.textContent = navigator.share ? "Share…" : "Copy text and link";
      menu.hidden = false; t.setAttribute("aria-expanded", "true");
      open = { btn: t, menu: menu, box: box };
      var item = menu.querySelector(".share-item"); if (item) item.focus();
      return;
    }
    var act = e.target.closest && e.target.closest("[data-share-act]");
    if (act) {
      var s = data(act.closest("[data-share]")), what = act.getAttribute("data-share-act");
      closeMenu(false);
      if (what === "post") post(s); else if (what === "copy") copyLink(s); else share(s);
      return;
    }
    if (open && !open.box.contains(e.target)) closeMenu(false);
  });
  document.addEventListener("keydown", function (e) {
    if (!open) return;
    if (e.key === "Escape") { e.preventDefault(); closeMenu(true); return; }
    var items = Array.prototype.slice.call(open.menu.querySelectorAll(".share-item")), i = items.indexOf(document.activeElement);
    if (e.key === "ArrowDown") { e.preventDefault(); items[(i + 1) % items.length].focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
    else if (e.key === "Tab") closeMenu(false);
  });
})();
