/* Community posts: links to the website and reactions (the same as the website's web/src/app/postlinks.js).
   A link to gatherbible.app (or the earlier nas-bible-reader.pages.dev) inside a post or comment isn't shown as raw text: it becomes a
   small card saying what it points to (looked up by this app at /api/link-info), and tapping it opens
   the page here. Links to other sites stay as plain text. */
(function () {
  "use strict";
  var SITE = "https://gatherbible.app";
  var OWN = /https?:\/\/(?:www\.)?(?:gatherbible\.app|nas-bible-reader\.pages\.dev)(\/[A-Za-z0-9\-._~\/?#=&%:+]*)?/g;
  var ICON = { "devo-day": "☀", devo: "☀", devos: "☀", verse: "📖", community: "👥", page: "✦" };
  var cache = {};

  function split(text) {
    var links = [], urls = [];
    var rest = String(text || "").replace(OWN, function (m, path) {
      var tail = /[.,;:!?)]+$/.exec(path || "");
      var p = (path || "/").slice(0, tail ? -tail[0].length : undefined) || "/";
      if (links.indexOf(p) < 0) { links.push(p); urls.push(SITE + (p === "/" ? "" : p)); }
      return tail ? tail[0] : "";
    });
    var clean = rest.split("\n").map(function (l) { return l.replace(/[ \t]+$/, ""); }).join("\n").replace(/\n{3,}/g, "\n\n").trim();
    return { text: clean, links: links, urls: urls };
  }
  function kindOf(path) {
    var p = String(path).split("#")[0].split("?")[0];
    if (/^\/devotionals\/[a-z0-9-]+\/day\/\d+\/?$/.test(p)) return "devo-day";
    if (/^\/devotionals\/[a-z0-9-]+\/?$/.test(p)) return "devo";
    if (/^\/devotionals?\/?$/.test(p)) return "devos";
    if (/^\/read\/\d+\/\d+\/?$/.test(p)) return "verse";
    if (/^\/community/.test(p)) return "community";
    return "page";
  }
  function info(path) {
    if (!cache[path]) cache[path] = fetch("/api/link-info?path=" + encodeURIComponent(path), { credentials: "same-origin", headers: { Accept: "application/json" } })
      .then(function (r) { return r.ok ? r.json() : { title: "Open in Gather Bible", sub: "" }; })
      .catch(function () { return { title: "Open in Gather Bible", sub: "" }; });
    return cache[path];
  }
  function mk(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function card(path, onRemove) {
    var a = mk("a", "cm-link"); a.href = path;
    var icon = mk("span", "cm-link-icon", ICON[kindOf(path)]); icon.setAttribute("aria-hidden", "true");
    var text = mk("span", "cm-link-text"), title = mk("strong", "", "…"), sub = mk("span", "cm-link-sub");
    text.appendChild(title); text.appendChild(sub); a.appendChild(icon); a.appendChild(text);
    info(path).then(function (d) { title.textContent = d.title; sub.textContent = d.sub || ""; sub.hidden = !d.sub; });
    if (!onRemove) return a;
    var wrap = mk("div", "cm-link-wrap"), x = mk("button", "cm-link-x", "×");
    x.type = "button"; x.setAttribute("aria-label", "Remove link"); x.addEventListener("click", function () { wrap.hidden = true; onRemove(); });
    wrap.appendChild(a); wrap.appendChild(x);
    return wrap;
  }
  function cards(paths, onRemove) {
    var box = mk("div", "cm-links");
    paths.forEach(function (p, i) { box.appendChild(card(p, onRemove ? function () { onRemove(i); } : null)); });
    return box;
  }
  // A post's or comment's text with our links tidied away, then their cards.
  function tidy(text, cls) {
    var s = split(text), out = [];
    if (s.text) out.push(mk("p", cls || "cm-body", s.text));
    if (s.links.length) out.push(cards(s.links));
    return out;
  }

  // Reactions: one per person per post (another switches it); "I prayed" is separate. Older posts' Amen shows as 🙏.
  var REACTIONS = [["amen", "🙏", "Amen"], ["love", "❤️", "Love"], ["praise", "🙌", "Praise God"], ["encouraged", "💪", "Encouraged"]];
  function reactionState(p) {
    var counts = { amen: 0, love: 0, praise: 0, encouraged: 0, prayed: 0 };
    var given = p.counts || { amen: p.amens || 0, prayed: p.prayed || 0 };
    Object.keys(given).forEach(function (k) { counts[k] = given[k]; });
    var reacted = p.reacted || [], reaction = p.reaction;
    if (reaction === undefined) { reaction = null; REACTIONS.forEach(function (r) { if (!reaction && reacted.indexOf(r[0]) >= 0) reaction = r[0]; }); }
    return { counts: counts, reaction: reaction, prayed: reacted.indexOf("prayed") >= 0 };
  }

  window.NBRPostLinks = { SITE: SITE, split: split, card: card, cards: cards, tidy: tidy, REACTIONS: REACTIONS, reactionState: reactionState };
})();
