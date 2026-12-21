// Waits while Google sign-in finishes in the computer's browser, then carries on in the app.
(function () {
  "use strict";
  const box = document.getElementById("google-wait");
  if (!box) return;
  const msg = document.getElementById("google-msg");
  let stop = false;
  async function check() {
    if (stop) return;
    try {
      const r = await fetch(box.dataset.status, { headers: { Accept: "application/json" }, cache: "no-store" });
      const d = await r.json();
      if (d.gone) { stop = true; msg.textContent = "This sign-in timed out. Go back and choose Continue with Google again."; return; }
      if (d.done && d.error) { stop = true; msg.textContent = d.error + " Please try again."; msg.classList.add("error"); return; }
      if (d.done) { stop = true; msg.textContent = "Signed in. Your notes are syncing…"; location.href = d.next || "/"; return; }
    } catch (e) { /* keep waiting */ }
    setTimeout(check, 2000);
  }
  setTimeout(check, 1500);
})();
