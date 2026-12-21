/* Community: a feed of posts from friends (and, if you like, everyone), your friends list and
   finding people. Mirrors the website's Community page; calls go through the app's own
   /api/community/... routes, which add your sign-in. */
(function () {
  "use strict";
  var root = document.getElementById("community");
  if (!root) return;
  var csrf = (document.querySelector('meta[name="csrf-token"]') || {}).content || "";
  var TABS = [["friends", "Friends"], ["public", "Everyone"], ["mine", "My posts"], ["people", "People"]];

  function el(tag, attrs) {
    var parts = tag.split("."), n = document.createElement(parts[0] || "div");
    if (parts.length > 1) n.className = parts.slice(1).join(" ");
    var kids = Array.prototype.slice.call(arguments, 2);
    if (attrs && (typeof attrs !== "object" || attrs.nodeType || Array.isArray(attrs))) { kids.unshift(attrs); attrs = null; }
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k.slice(0, 2) === "on") n.addEventListener(k.slice(2), v);
      else if (k in n && k !== "list" && typeof v !== "string") n[k] = v;
      else n.setAttribute(k, v === true ? "" : v);
    });
    (function add(list) {
      list.forEach(function (c) {
        if (c == null || c === false) return;
        if (Array.isArray(c)) add(c); else n.appendChild(c.nodeType ? c : document.createTextNode(String(c)));
      });
    })(kids);
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); for (var i = 1; i < arguments.length; i++) if (arguments[i]) [].concat(arguments[i]).forEach(function (c) { if (c) n.appendChild(c); }); }
  function toast(msg) {
    var t = document.getElementById("toast");
    if (!t) { window.alert(msg); return; }
    t.textContent = msg; t.classList.add("show");
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("show"); }, 2600);
  }
  function api(path, opts) {
    opts = opts || {};
    var init = { method: opts.method || "GET", credentials: "same-origin", headers: { "X-CSRF-Token": csrf, "Accept": "application/json" } };
    if (opts.body) { init.headers["Content-Type"] = "application/json"; init.body = JSON.stringify(opts.body); }
    return fetch("/api/community/" + path, init).catch(function () {
      throw new Error("Can't reach the community right now. Check your connection.");
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) { var e = new Error(d.error || "Something went wrong."); e.code = d.code; throw e; }
        return d;
      });
    });
  }
  function ago(iso) {
    var s = (Date.now() - Date.parse(iso)) / 1000;
    if (s < 60) return "just now";
    if (s < 3600) return Math.floor(s / 60) + "m";
    if (s < 86400) return Math.floor(s / 3600) + "h";
    if (s < 7 * 86400) return Math.floor(s / 86400) + "d";
    return new Date(iso).toLocaleDateString();
  }
  // Links to the website inside a post open the same page in this app. Other text stays text.
  function siteLinks(text) {
    var re = /https:\/\/nas-bible-reader\.pages\.dev(\/[A-Za-z0-9\-._~\/?#=&%]*)?/g, out = [], last = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > last) out.push(text.slice(last, m.index));
      out.push(el("a", { href: m[1] || "/" }, m[0].replace(/^https:\/\//, "")));
      last = m.index + m[0].length;
    }
    if (last < text.length) out.push(text.slice(last));
    return out;
  }
  function initial(n) { return (n || "?").trim().charAt(0).toUpperCase() || "?"; }
  function pref(k, d) { try { return localStorage.getItem("nbr-" + k) || d; } catch (e) { return d; } }
  function setPref(k, v) { try { localStorage.setItem("nbr-" + k, v); } catch (e) { /* private mode */ } }
  var params = new URLSearchParams(location.search);
  function go(tab) { location.href = "/community" + (tab ? "?tab=" + tab : ""); }

  function render() {
    var tab = TABS.some(function (t) { return t[0] === params.get("tab"); }) ? params.get("tab") : "friends";
    api("profile").then(function (me) {
      if (!me.profile) return setup();
      if (params.get("edit")) return setup(me.profile);
      var main = el("div.cm-main");
      clear(root, el("div.cm",
        el("header.cm-head", el("h1.page-title", "Community"),
          el("p.cm-me", el("span.acct-badge", initial(me.profile.name)), " " + me.profile.name + " ", el("span.cm-handle", "@" + me.profile.handle),
            " ", el("button.linkbtn", { type: "button", onclick: function () { setup(me.profile); } }, "Edit"))),
        el("nav.cm-tabs", { "aria-label": "Community" }, TABS.map(function (t) {
          return el("a", { href: "/community?tab=" + t[0], "aria-current": t[0] === tab ? "page" : null }, t[1]);
        })),
        main));
      if (tab === "people") people(main, me.profile);
      else { if (tab !== "mine") main.appendChild(composer(function () { go(tab); }, me.profile.name)); feed(main, tab); }
    }, function (err) { clear(root, el("section.panel", el("h1", "Community"), el("p", err.message))); });
  }

  /* ---------- first visit: choose a name and @handle ---------- */
  function setup(current) {
    var name = el("input", { type: "text", maxlength: "40", required: true, autocomplete: "name", value: current ? current.name : "" });
    var handle = el("input", { type: "text", maxlength: "20", required: true, pattern: "[a-z0-9_]{3,20}", autocapitalize: "none", spellcheck: "false",
      value: current ? current.handle : "", oninput: function () { handle.value = handle.value.toLowerCase().replace(/[^a-z0-9_]/g, ""); } });
    var msg = el("p.auth-msg", { role: "status" });
    clear(root, el("div.auth-wrap", el("section.panel.auth-card",
      el("h1", current ? "Edit your profile" : "Join the community"),
      el("p.auth-intro", "Choose the name your friends will see and a @handle they can find you by."),
      el("form.auth-form", { onsubmit: function (e) {
        e.preventDefault(); msg.className = "auth-msg"; msg.textContent = "Saving…";
        api("profile", { method: "POST", body: { name: name.value, handle: handle.value } }).then(function () { go(); },
          function (err) { msg.className = "auth-msg error"; msg.textContent = err.message; });
      } },
        el("label.auth-field", el("span", "Your name"), name),
        el("label.auth-field", el("span", "@handle"), handle, el("span.hint", "3 to 20 lowercase letters, numbers or _")),
        el("button.primary.auth-submit", { type: "submit" }, current ? "Save" : "Continue"), msg))));
    name.focus();
  }

  /* ---------- writing a post ---------- */
  // Starts as one slim row (your initial and a "Share something encouraging…" pill), so the feed comes
  // first; tapping it opens the full composer, and Cancel or posting folds it away again.
  function composer(done, name) {
    var body = el("textarea.cm-text", { rows: "3", maxlength: "2000", placeholder: "Share something encouraging…" });
    var type = el("select", { "aria-label": "Kind of post", onchange: function () {
      body.placeholder = type.value === "prayer" ? "What can your friends pray about?" : "Share something encouraging…";
    } }, el("option", { value: "text" }, "Post"), el("option", { value: "prayer" }, "Prayer request"));
    var vis = el("select", { "aria-label": "Who can see it" },
      el("option", { value: "friends" }, "Friends"), el("option", { value: "public", selected: pref("postVis", "friends") === "public" }, "Everyone"));
    var msg = el("p.auth-msg", { role: "status" });
    var submit = el("button.primary", { type: "submit" }, "Post");
    var cancel = el("button", { type: "button", onclick: function () { close(); } }, "Cancel");
    var form = el("form.panel.cm-compose", { onsubmit: function (e) {
      e.preventDefault(); submit.disabled = true; msg.textContent = "";
      api("posts", { method: "POST", body: { kind: type.value, body: body.value, visibility: vis.value } }).then(function () {
        setPref("postVis", vis.value); body.value = "";
        toast(vis.value === "public" ? "Posted for everyone" : "Posted for your friends"); if (done) done();
      }, function (err) { msg.className = "auth-msg error"; msg.textContent = err.message; submit.disabled = false; });
    } }, body, el("div.cm-compose-row", type, el("label.cm-vis", "Who sees it ", vis), cancel, submit), msg);
    form.id = "cm-compose"; form.hidden = true;
    var pill = el("button.cm-pill", { type: "button", "aria-expanded": "false", "aria-controls": "cm-compose",
      onclick: function () { open(); } }, "Share something encouraging…");
    var bar = el("div.panel.cm-start", el("span.acct-badge", { "aria-hidden": "true" }, initial(name)), pill);
    function open() { bar.hidden = true; form.hidden = false; pill.setAttribute("aria-expanded", "true"); body.focus(); }
    function close() { form.hidden = true; bar.hidden = false; body.value = ""; msg.textContent = ""; pill.setAttribute("aria-expanded", "false"); pill.focus(); }
    return el("div.cm-composer", bar, form);
  }

  /* ---------- the feed ---------- */
  function attachment(p) {
    var d = p.data || {};
    var BG = window.NBRBackgrounds, drawImage = window.NBRDrawVerseImage;
    if (p.kind === "image" && d.text && BG && drawImage) {
      // Drawn from the same settings the poster previewed, so it's the same picture.
      var c = el("canvas.cm-image", { "aria-label": "Verse image: " + (d.ref || "") });
      try { drawImage(c, d.text, d.ref, BG.list[d.style] || BG.list[0], d.square !== false, translationName(d)); } catch (e) { /* shown as text below */ return quote(d); }
      return el("a.cm-image-link", { href: "/read/" + d.book + "/" + d.chapter + "#v" + d.verse }, c);
    }
    return quote(d, p.kind);
  }
  var TRANSLATION_NAMES = { kjv: "King James Version", web: "World English Bible", asv: "American Standard Version" };
  function translationName(d) {
    return d.translation_name || TRANSLATION_NAMES[(d.translation || "kjv").toLowerCase()] || (d.translation || "KJV").toUpperCase();
  }
  function quote(d, kind) {
    if ((kind === undefined || kind === "verse" || kind === "image") && d.text) {
      return el("blockquote.cm-verse", el("p", "“" + d.text + "”"),
        el("cite", el("a", { href: "/read/" + d.book + "/" + d.chapter + "#v" + d.verse }, d.ref || (d.book + ":" + d.chapter + ":" + d.verse))));
    }
    return null;
  }
  function postCard(p, refresh) {
    function reactBtn(kind, label) {
      var on = (p.reacted || []).indexOf(kind) >= 0, count = kind === "amen" ? p.amens : p.prayed;
      return el("button.cm-react", { type: "button", "aria-pressed": String(on), onclick: function (e) {
        var b = e.currentTarget; b.disabled = true;
        api("posts/" + p.id + "/react", { method: "POST", body: { kind: kind, on: !on } }).then(function (r) {
          if (kind === "amen") p.amens = r.count; else p.prayed = r.count;
          p.reacted = (p.reacted || []).filter(function (k) { return k !== kind; });
          if (r.on) p.reacted.push(kind);
          b.parentNode.replaceChild(reactBtn(kind, label), b);
        }, function (err) { toast(err.message); b.disabled = false; });
      } }, label, count ? el("span.cm-count", String(count)) : null);
    }
    var menu = [];
    if (p.can_delete) menu.push(el("button.linkbtn", { type: "button", onclick: function () {
      if (!window.confirm("Delete this post?")) return;
      api("posts/" + p.id, { method: "DELETE" }).then(function () { toast("Post deleted"); refresh(); }, function (err) { toast(err.message); });
    } }, "Delete"));
    if (!p.mine) menu.push(el("button.linkbtn", { type: "button", onclick: function () {
      if (!window.confirm("Report this post for review? Posts reported by several people are hidden.")) return;
      api("posts/" + p.id + "/report", { method: "POST", body: { reason: "" } }).then(function () { toast("Thanks. The post was reported."); },
        function (err) { toast(err.message); });
    } }, "Report"));
    return el("article.panel.cm-post", { id: "post-" + p.id },
      el("header.cm-post-head", el("span.acct-badge", initial(p.author.name)),
        el("div", el("strong", p.author.name), " ", el("span.cm-handle", "@" + p.author.handle),
          el("div.cm-meta", ago(p.created_at) + " · " + (p.visibility === "public" ? "Everyone" : "Friends") + (p.kind === "prayer" ? " · Prayer request" : "")))),
      p.body ? el("p.cm-body", siteLinks(p.body)) : null,
      attachment(p),
      el("footer.cm-actions", p.kind === "prayer" ? reactBtn("prayed", "🙏 I prayed") : reactBtn("amen", "Amen"), el("span.cm-spacer"), menu));
  }
  function feed(main, scope) {
    var list = el("div.cm-feed"), more = el("button", { type: "button", hidden: true }, "Show older posts"), before = "";
    main.appendChild(list); main.appendChild(el("p.cm-more", more));
    function refresh() { clear(list); before = ""; load(); }
    function load() {
      more.disabled = true;
      api("feed?scope=" + scope + (before ? "&before=" + encodeURIComponent(before) : "")).then(function (d) {
        if (!d.posts.length && !before) list.appendChild(el("section.panel.cm-empty", el("p",
          scope === "friends" ? "Nothing here yet. Add some friends from People, or write the first post." : scope === "mine" ? "You haven't posted yet." : "No public posts yet.")));
        d.posts.forEach(function (p) { list.appendChild(postCard(p, refresh)); });
        before = d.next || ""; more.hidden = !d.next; more.disabled = false;
      }, function (err) { list.appendChild(el("p.auth-msg.error", err.message)); more.disabled = false; });
    }
    more.addEventListener("click", load);
    load();
  }

  /* ---------- people: friends, requests, search ---------- */
  function personRow(u, actions) {
    return el("div.cm-person", el("span.acct-badge", initial(u.name)),
      el("div.cm-person-name", el("strong", u.name), el("span.cm-handle", "@" + u.handle)),
      el("div.cm-person-actions", actions.map(function (a) {
        return el(a[1] ? "button." + a[1] : "button", { type: "button", onclick: function (e) {
          var b = e.currentTarget; b.disabled = true;
          Promise.resolve().then(a[2]).catch(function (err) { toast(err.message); b.disabled = false; });
        } }, a[0]);
      })));
  }
  function people(main, me) {
    var results = el("div.cm-results"), lists = el("div"), t = null;
    var search = el("input", { type: "search", placeholder: "Find people by name or @handle", "aria-label": "Find people", autocapitalize: "none" });
    search.addEventListener("input", function () {
      clearTimeout(t);
      t = setTimeout(function () {
        var q = search.value.trim();
        if (q.length < 2) { clear(results); return; }
        api("users?q=" + encodeURIComponent(q)).then(function (d) {
          clear(results, d.users.length ? d.users.map(function (u) {
            return personRow(u, [["Add friend", "primary", function () {
              return api("friends/request", { method: "POST", body: { handle: u.handle } }).then(function (r) {
                toast(r.status === "friends" ? "You and " + u.name + " are now friends" : "Friend request sent to " + u.name); draw();
              });
            }]]);
          }) : el("p.hint", "Nobody found."));
        }, function (err) { clear(results, el("p.auth-msg.error", err.message)); });
      }, 250);
    });
    var invite = root.getAttribute("data-website") + "/community?tab=people&add=" + me.handle;
    main.appendChild(el("div.cm-people",
      el("section.panel", el("h2", "Find friends"), search, results,
        el("p.hint", "Or share your @handle: ", el("strong", "@" + me.handle), ". ",
          el("button.linkbtn", { type: "button", onclick: function () {
            if (navigator.clipboard) navigator.clipboard.writeText(invite).then(function () { toast("Invite link copied"); });
          } }, "Copy an invite link"))),
      lists));
    var add = params.get("add");
    if (add && add !== me.handle) { search.value = add; search.dispatchEvent(new Event("input")); }

    function draw() {
      api("friends").then(function (d) {
        function respond(u, accept) {
          return function () {
            return api("friends/respond", { method: "POST", body: { handle: u.handle, accept: accept } }).then(function () {
              toast(accept ? "You and " + u.name + " are now friends" : "Request declined"); draw();
            });
          };
        }
        clear(lists,
          d.incoming.length ? el("section.panel", el("h2", "Friend requests"),
            d.incoming.map(function (u) { return personRow(u, [["Accept", "primary", respond(u, true)], ["Decline", "", respond(u, false)]]); })) : null,
          el("section.panel", el("h2", "Friends (" + d.friends.length + ")"),
            d.friends.length ? d.friends.map(function (u) {
              return personRow(u, [["Remove", "", function () {
                if (!window.confirm("Remove " + u.name + " from your friends?")) return null;
                return api("friends/" + u.handle, { method: "DELETE" }).then(function () { toast("Removed"); draw(); });
              }], ["Block", "", function () {
                if (!window.confirm("Block " + u.name + "? You won't see each other's posts and they can't add you.")) return null;
                return api("blocks", { method: "POST", body: { handle: u.handle } }).then(function () { toast("Blocked"); draw(); });
              }]]);
            }) : el("p.hint", "No friends yet. Find people above.")),
          d.outgoing.length ? el("section.panel", el("h2", "Waiting for them to accept"), d.outgoing.map(function (u) { return personRow(u, []); })) : null);
      }, function (err) { clear(lists, el("p.auth-msg.error", err.message)); });
    }
    draw();
  }

  render();
})();
