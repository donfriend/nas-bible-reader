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
  var PL = window.NBRPostLinks;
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
  /* Reactions: 🙏 ❤️ 🙌 💪, one per person per post; "I prayed" separately on prayer requests. */
  function reactionsRow(p) {
    var st = PL.reactionState(p), row = el("div.cm-reacts", { role: "group", "aria-label": "Reactions" });
    function paint() {
      clear(row, PL.REACTIONS.map(function (r) {
        var on = st.reaction === r[0], n = st.counts[r[0]];
        return el("button.cm-react", { type: "button", "aria-pressed": String(on), "aria-label": r[2] + (n ? ", " + n : ""), title: r[2],
          onclick: function () { send(r[0], !on); } }, el("span.cm-emoji", { "aria-hidden": "true" }, r[1]), n ? el("span.cm-count", String(n)) : null);
      }), p.kind === "prayer" ? el("button.cm-react.cm-prayed", { type: "button", "aria-pressed": String(st.prayed), onclick: function () { send("prayed", !st.prayed); } },
        "I prayed", st.counts.prayed ? el("span.cm-count", String(st.counts.prayed)) : null) : null);
    }
    function send(kind, on) {
      [].forEach.call(row.querySelectorAll("button"), function (b) { b.disabled = true; });
      api("posts/" + p.id + "/react", { method: "POST", body: { kind: kind, on: on } }).then(function (r) {
        if (r.counts) { Object.keys(r.counts).forEach(function (k) { st.counts[k] = r.counts[k]; }); st.reaction = r.reaction; }
        else { st.counts[kind] = r.count; if (kind !== "prayed") st.reaction = r.on ? kind : null; }
        if (kind === "prayed") st.prayed = r.on;
        paint();
      }, function (err) { toast(err.message); paint(); });
    }
    paint();
    return row;
  }

  /* Comments: anyone who can see a post can comment on it. */
  function commentLabel(n) { return n ? n + " comment" + (n === 1 ? "" : "s") : "Comment"; }
  function commentsBlock(p) {
    var total = p.comments || 0, open = false, loaded = false;
    var count = el("span", commentLabel(total));
    var toggle = el("button.cm-react.cm-comment-btn", { type: "button", "aria-expanded": "false", onclick: function () { if (open) hide(); else show(); } }, "💬 ", count);
    var list = el("ol.cm-comments");
    var allBtn = el("button.linkbtn", { type: "button", hidden: true, onclick: function () { load(true); } }, "View all comments");
    var input = el("input.cm-reply", { type: "text", maxlength: 1000, placeholder: "Write a comment…", "aria-label": "Write a comment",
      onkeydown: function (e) { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendIt(); } } });
    var sendBtn = el("button.primary", { type: "button", onclick: function () { sendIt(); } }, "Send");
    var panel = el("div.cm-thread", { hidden: true }, allBtn, list, el("div.cm-reply-row", input, sendBtn));
    function label() { count.textContent = commentLabel(total); }
    function show() { open = true; panel.hidden = false; toggle.setAttribute("aria-expanded", "true"); if (!loaded) load(false); input.focus(); }
    function hide() { open = false; panel.hidden = true; toggle.setAttribute("aria-expanded", "false"); }
    function load(all) {
      api("posts/" + p.id + "/comments" + (all ? "" : "?last=3")).then(function (d) {
        loaded = true; total = d.total; label();
        clear(list, d.comments.map(row));
        allBtn.hidden = all || d.total <= d.comments.length;
        allBtn.textContent = "View all " + d.total + " comments";
      }, function (err) { clear(list, el("li.auth-msg.error", err.message)); });
    }
    function sendIt() {
      var text = input.value.trim();
      if (!text) return;
      sendBtn.disabled = true; input.disabled = true;
      api("posts/" + p.id + "/comments", { method: "POST", body: { body: text } }).then(function (r) {
        list.appendChild(row(r.comment)); input.value = ""; total += 1; label();
        sendBtn.disabled = false; input.disabled = false; input.focus();
      }, function (err) { toast(err.message); sendBtn.disabled = false; input.disabled = false; });
    }
    function row(c) {
      var li, del = null;
      function drop() { li.remove(); total = Math.max(0, total - 1); label(); }
      if (c.mine && c.can_delete) del = el("button.linkbtn.cm-comment-del", { type: "button", "aria-label": "Delete comment", onclick: function () {
        if (!window.confirm("Delete this comment?")) return;
        api("comments/" + c.id, { method: "DELETE" }).then(drop, function (err) { toast(err.message); });
      } }, "Delete");
      else if (c.can_moderate) {
        // Someone else's comment: removing it lives behind ⋯, never as a plain Delete.
        var asMod = !p.mine;
        del = moreMenu([el("button.linkbtn", { type: "button", onclick: function () {
          if (!window.confirm("Remove " + c.author.name + "'s comment? This removes someone else's comment" + (asMod ? " as a moderator." : " from your post."))) return;
          api("comments/" + c.id, { method: "DELETE" }).then(function () { drop(); toast("Comment removed"); }, function (err) { toast(err.message); });
        } }, asMod ? "Remove comment (moderator)" : "Remove comment")], "More for this comment");
      }
      li = el("li.cm-comment", el("span.acct-badge", { "aria-hidden": "true" }, initial(c.author.name)),
        el("div.cm-comment-main",
          el("div.cm-comment-head", el("strong", c.author.name), " ", el("span.cm-handle", "@" + c.author.handle), " ", el("span.cm-meta", ago(c.created_at)), del),
          PL.tidy(c.body, "cm-comment-body")));
      return li;
    }
    return { toggle: toggle, panel: panel };
  }

  // A small "⋯" button that opens a list of less-common actions.
  function moreMenu(items, label) {
    var list = el("div.cm-more-menu", { role: "menu", hidden: true }, items), btn;
    btn = el("button.linkbtn.cm-more-btn", { type: "button", "aria-label": label, "aria-haspopup": "menu", "aria-expanded": "false", onclick: function (e) {
      e.stopPropagation(); var open = list.hidden; list.hidden = !open; btn.setAttribute("aria-expanded", String(open));
      if (open) setTimeout(function () { document.addEventListener("click", function () { list.hidden = true; btn.setAttribute("aria-expanded", "false"); }, { once: true }); });
    } }, "⋯");
    return el("span.cm-more-wrap", btn, list);
  }

  function postCard(p, refresh) {
    var menu = [];
    // Delete is only ever shown on your own post.
    if (p.mine && p.can_delete) menu.push(el("button.linkbtn", { type: "button", onclick: function () {
      if (!window.confirm("Delete this post?")) return;
      api("posts/" + p.id, { method: "DELETE" }).then(function () { toast("Post deleted"); refresh(); }, function (err) { toast(err.message); });
    } }, "Delete"));
    if (!p.mine) {
      var extra = [el("button.linkbtn", { type: "button", onclick: function () {
        if (!window.confirm("Report this post for review? Posts reported by several people are hidden.")) return;
        api("posts/" + p.id + "/report", { method: "POST", body: { reason: "" } }).then(function () { toast("Thanks. The post was reported."); },
          function (err) { toast(err.message); });
      } }, "Report")];
      if (p.can_moderate) extra.push(el("button.linkbtn.cm-mod", { type: "button", onclick: function () {
        if (!window.confirm("Remove " + p.author.name + "'s post? This removes someone else's post, as a moderator, for everyone. It can't be undone.")) return;
        api("posts/" + p.id, { method: "DELETE" }).then(function () { toast("Post removed"); refresh(); }, function (err) { toast(err.message); });
      } }, "Remove post (moderator)"));
      menu.push(moreMenu(extra, "More for this post"));
    }
    var comments = commentsBlock(p);
    return el("article.panel.cm-post", { id: "post-" + p.id },
      el("header.cm-post-head", el("span.acct-badge", initial(p.author.name)),
        el("div", el("strong", p.author.name), " ", el("span.cm-handle", "@" + p.author.handle),
          el("div.cm-meta", ago(p.created_at) + " · " + (p.visibility === "public" ? "Everyone" : "Friends") + (p.kind === "prayer" ? " · Prayer request" : "")))),
      p.body ? PL.tidy(p.body) : null,
      attachment(p),
      el("footer.cm-actions", reactionsRow(p), comments.toggle, el("span.cm-spacer"), menu),
      comments.panel);
  }
  // From a notification: bring that post into view (and open its comments).
  function focusPost() {
    var card = params.get("post") && document.getElementById("post-" + params.get("post"));
    if (!card) return;
    card.classList.add("cm-flash"); card.scrollIntoView({ block: "center" });
    if (params.get("open") === "comments") { var b = card.querySelector(".cm-comment-btn"); if (b) b.click(); }
    if (window.NBRNotify) window.NBRNotify.refresh();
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
        var first = !before;
        d.posts.forEach(function (p) { list.appendChild(postCard(p, refresh)); });
        before = d.next || ""; more.hidden = !d.next; more.disabled = false;
        if (first) focusPost();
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
