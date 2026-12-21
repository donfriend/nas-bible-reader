/* Joining the Community: the welcome page's "Change" and invite link, and the occasional
   reminder card on the reader and the Devotionals page (one tap Join, or Not now). */
(function () {
  "use strict";
  var csrf = (document.querySelector('meta[name="csrf-token"]') || {}).content || "";
  function post(url, body) {
    return fetch(url, { method: "POST", credentials: "same-origin",
      headers: { "X-CSRF-Token": csrf, "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify(body || {}) }).then(function (r) { return r.json().catch(function () { return {}; }); });
  }
  var change = document.querySelector("[data-cm-change]");
  if (change) change.addEventListener("click", function () {
    var f = document.querySelector("[data-cm-fields]"), who = document.querySelector("[data-cm-who]");
    if (f) { f.hidden = false; var i = f.querySelector("input"); if (i) i.focus(); }
    if (who) who.hidden = true;
  });
  var handle = document.querySelector('.cm-welcome input[name="handle"]');
  if (handle) handle.addEventListener("input", function () { handle.value = handle.value.toLowerCase().replace(/[^a-z0-9_]/g, ""); });
  var copy = document.querySelector("[data-copy-invite]");
  if (copy) copy.addEventListener("click", function () {
    var link = copy.getAttribute("data-copy-invite");
    (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject()).then(function () {
      copy.textContent = "Invite link copied";
    }, function () { window.prompt("Copy this invite link:", link); });
  });

  var card = document.querySelector("[data-cm-remind]");
  if (!card) return;
  post("/welcome/check").then(function (d) { if (d && d.show) card.hidden = false; else card.remove(); }, function () { card.remove(); });
  card.querySelector("[data-cm-later]").addEventListener("click", function () { card.remove(); post("/welcome/later"); });
  card.querySelector("[data-cm-join]").addEventListener("click", function (e) {
    var b = e.target; b.disabled = true;
    post("/welcome/join").then(function (d) {
      if (!d || !d.ok) { b.disabled = false; window.alert((d && d.error) || "Couldn't join right now."); return; }
      var p = d.profile || {};
      card.innerHTML = "";
      var t = document.createElement("div"); t.className = "cm-remind-text";
      var s = document.createElement("strong"); s.textContent = "You're in as @" + p.handle;
      var sp = document.createElement("span"); sp.textContent = "Your friends can find you in Community.";
      t.appendChild(s); t.appendChild(sp);
      var a = document.createElement("div"); a.className = "cm-remind-actions";
      [["Find friends", "/community?tab=people", "btn primary"], ["Edit profile", "/community?edit=1", "btn"]].forEach(function (x) {
        var l = document.createElement("a"); l.textContent = x[0]; l.href = x[1]; l.className = x[2]; a.appendChild(l);
      });
      card.appendChild(t); card.appendChild(a);
    }, function () { b.disabled = false; });
  });
})();
