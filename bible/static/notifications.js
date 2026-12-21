/* Notifications: a bell in the top bar with an unread count. It lists friend requests (answer them
   right there), comments and reactions on your posts, and friends who accepted your request. It
   checks every minute while the window is in view. A dot on the Community switch means something's new.
   (The website has the same thing in web/src/app/notify.js.) */
(function () {
  "use strict";
  var bell = document.querySelector("[data-notif-bell]");
  if (!bell) return;   // not signed in to the Community account
  var badge = bell.querySelector(".notif-badge"), last = null, EVERY = 60 * 1000;
  var meta = document.querySelector('meta[name="csrf-token"]'), csrf = meta ? meta.content : "";
  var ONE = { amen: "said Amen 🙏 to", love: "loved ❤️", praise: "praised God 🙌 for", encouraged: "was encouraged 💪 by", prayed: "prayed for" };
  var MANY = { amen: ONE.amen, love: ONE.love, praise: ONE.praise, encouraged: "were encouraged 💪 by", prayed: ONE.prayed };
  var KIND_ICON = { amen: "🙏", prayed: "🙏", love: "❤️", praise: "🙌", encouraged: "💪" };

  function el(tag, attrs) {
    var parts = tag.split("."), n = document.createElement(parts[0]);
    if (parts.length > 1) n.className = parts.slice(1).join(" ");
    var kids = [].slice.call(arguments, 2);
    if (attrs && (typeof attrs !== "object" || attrs.nodeType || Array.isArray(attrs))) { kids.unshift(attrs); attrs = null; }
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k]; if (v == null || v === false) return;
      if (k.slice(0, 2) === "on") n.addEventListener(k.slice(2), v); else if (k === "hidden") n.hidden = true; else n.setAttribute(k, v === true ? "" : v);
    });
    [].concat.apply([], kids).forEach(function (c) { if (c != null && c !== false) n.appendChild(c.nodeType ? c : document.createTextNode(String(c))); });
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); for (var i = 1; i < arguments.length; i++) if (arguments[i]) [].concat(arguments[i]).forEach(function (c) { if (c) n.appendChild(c); }); }
  function toast(msg) {
    var t = document.getElementById("toast");
    if (!t) return;
    t.textContent = msg; t.classList.add("show");
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("show"); }, 2600);
  }
  function api(path, opts) {
    opts = opts || {};
    var init = { method: opts.method || "GET", credentials: "same-origin", headers: { "X-CSRF-Token": csrf, "Accept": "application/json" } };
    if (opts.body) { init.headers["Content-Type"] = "application/json"; init.body = JSON.stringify(opts.body); }
    return fetch("/api/community/" + path, init).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) { var e = new Error(d.error || "Something went wrong."); e.code = d.code; e.status = r.status; throw e; }
        return d;
      });
    });
  }
  function ago(iso) {
    var s = (Date.now() - Date.parse(iso)) / 1000;
    if (s < 60) return "just now";
    if (s < 3600) return Math.floor(s / 60) + "m";
    if (s < 86400) return Math.floor(s / 3600) + "h";
    return Math.floor(s / 86400) + "d";
  }
  function describe(n) {
    var who = n.from ? n.from.name : (n.last_name || "Someone");
    if (n.type === "friend_request") return who + " wants to be friends";
    if (n.type === "friend_accepted") return who + " accepted your friend request";
    if (n.type === "comment") return who + " commented: “" + n.text + "”";
    if (n.type === "reaction") {
      var others = (n.count || 1) - 1;
      if (!others) return who + " " + (ONE[n.kind] || "reacted to") + " your post";
      return who + " and " + others + " other" + (others === 1 ? "" : "s") + " " + (MANY[n.kind] || "reacted to") + " your post";
    }
    return "Something new in Community";
  }
  function hrefFor(n) {
    if (n.type === "comment") return "/community?tab=mine&post=" + n.post + "&open=comments";
    if (n.type === "reaction") return "/community?tab=mine&post=" + n.post;
    return "/community?tab=people";
  }
  function paint(d) {
    last = d;
    var n = d ? d.unread : 0;
    bell.hidden = !d;
    badge.hidden = !n; badge.textContent = n > 9 ? "9+" : String(n);
    bell.setAttribute("aria-label", n ? "Notifications, " + n + " new" : "Notifications");
    var mode = document.querySelector('.modes a[data-mode="community"]');
    if (mode) mode.classList.toggle("has-dot", !!n);
  }
  function check() {
    if (document.visibilityState === "hidden") return Promise.resolve();
    return api("notifications").then(paint, function (e) {
      if (e.code === "profile_required" || e.status === 401 || e.status === 403) paint(null);
    });
  }

  // The same pop-up look as the rest of the app.
  function sheet(title) {
    var wrap = el("div.xmodal.ev-sheet", { role: "presentation" }), back = el("div.xmodal-backdrop");
    var x = el("button.xm-close", { type: "button", "aria-label": "Close" }, "×");
    var body = el("div.xmodal-body"), foot = el("div.xmodal-foot.ev-foot");
    var box = el("div.xmodal-box", { role: "dialog", "aria-modal": "true" }, el("div.xmodal-head", el("h2", title), x), body, foot);
    wrap.appendChild(back); wrap.appendChild(box); document.body.appendChild(wrap);
    document.documentElement.classList.add("xm-open");
    function esc(e) { if (e.key === "Escape") close(); }
    function close() { wrap.remove(); document.documentElement.classList.remove("xm-open"); document.removeEventListener("keydown", esc); }
    back.addEventListener("click", close); x.addEventListener("click", close); document.addEventListener("keydown", esc);
    setTimeout(function () { x.focus(); }, 0);
    return { body: body, foot: foot, close: close };
  }

  function openPanel() {
    var box = sheet("Notifications"), list = el("ul.notif-list");
    var markAll = el("button", { type: "button", onclick: function () { seen().then(draw); } }, "Mark all read");
    box.body.appendChild(list); box.foot.appendChild(markAll);
    function seen() { return api("notifications/seen", { method: "POST", body: {} }).catch(function () {}).then(check); }
    function row(n) {
      var text = el("span.notif-text", describe(n));
      if (n.type === "friend_request") {
        var answer = function (accept) {
          return function () {
            api("friends/respond", { method: "POST", body: { handle: n.from.handle, accept: accept } }).then(function () {
              toast(accept ? "You and " + n.from.name + " are friends" : "Request declined"); return check();
            }).then(draw, function (e) { toast(e.message); });
          };
        };
        return el(n.unread ? "li.notif.is-request.unread" : "li.notif.is-request", el("span.acct-badge", { "aria-hidden": "true" }, (n.from.name || "?").charAt(0).toUpperCase()),
          el("div.notif-main", text, el("span.cm-handle", "@" + n.from.handle), el("div.notif-actions",
            el("button.primary", { type: "button", onclick: answer(true) }, "Accept"), el("button", { type: "button", onclick: answer(false) }, "Decline"))));
      }
      return el(n.unread ? "li.notif.unread" : "li.notif",
        el("a.notif-link", { href: hrefFor(n), onclick: function () { box.close(); } }, el("span.notif-icon", { "aria-hidden": "true" },
          n.type === "comment" ? "💬" : n.type === "reaction" ? (KIND_ICON[n.kind] || "🙏") : "👥"), el("div.notif-main", text, el("span.notif-meta", ago(n.at)))));
    }
    function draw() {
      if (!last) { clear(list, el("li.notif-empty", "Join the Community to get notifications.")); markAll.hidden = true; return; }
      if (!last.items.length) { clear(list, el("li.notif-empty", "Nothing new yet. Friend requests, comments and reactions on your posts show up here.")); markAll.hidden = true; return; }
      clear(list, last.items.map(row));
      markAll.hidden = !last.items.some(function (n) { return n.unread && n.type !== "friend_request"; });
    }
    clear(list, el("li.notif-empty", "Loading…"));
    check().then(function () {
      draw();
      // Opening the list counts as seeing it (friend requests stay until they're answered).
      if (last && last.unread) setTimeout(seen, 1500);
    });
  }

  bell.addEventListener("click", openPanel);
  window.NBRNotify = { refresh: check, describe: describe, hrefFor: hrefFor };
  check();
  setInterval(check, EVERY);
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") check(); });
})();
