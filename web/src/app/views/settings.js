// Settings: display, account and sync, backup (export and import, including the desktop app's backup), credits.
import { el, clear, toast, prefs, todayISO } from "../util.js";
import * as data from "../data.js";
import * as store from "../store.js";
import { syncDisplay } from "../main.js";
import * as account from "../account.js";

export async function render(view) {
  const meta = data.meta();
  const counts = Object.fromEntries(store.COLLECTIONS.map((c) => [c, store.list(c).length]));
  const result = el("p.hint", { role: "status" });
  const file = el("input", { type: "file", accept: "application/json,.json", "aria-label": "Backup file" });
  const fileName = el("span.filepick-name", "No file chosen");
  file.addEventListener("change", () => {
    fileName.textContent = file.files[0] ? file.files[0].name : "No file chosen";
    fileName.classList.toggle("has-file", !!file.files[0]);
  });

  async function doImport(e) {
    e.preventDefault();
    const f = file.files[0];
    if (!f) { toast("Choose a backup file first."); return; }
    if (f.size > 20 * 1024 * 1024) { result.textContent = "That file is too big to be a backup."; return; }
    try {
      const n = store.importBackup(JSON.parse(await f.text()));
      result.textContent = `Imported ${n.bookmarks} bookmarks, ${n.highlights} highlights, ${n.notes} notes, ${n.plans} plans` +
        (n.prayer ? `, ${n.prayer} prayer requests` : "") + (n.reading_days ? `, ${n.reading_days} reading days` : "") + ".";
      toast("Backup imported");
    } catch (err) {
      result.textContent = err instanceof SyntaxError ? "That file isn't valid JSON. Choose the .json backup file." : err.message;
    }
  }
  function doExport() {
    const blob = new Blob([JSON.stringify(store.exportAll(), null, 1)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = el("a", { href: url, download: `nas-bible-reader-backup-${todayISO()}.json` });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  function wipe() {
    if (!window.confirm("Delete all your notes, highlights, bookmarks, plans, prayer requests and reading days from this browser? Export a backup first if you want to keep them.")) return;
    store.wipe(); toast("Everything on this device was deleted"); render(view);
  }
  const trSel = el("select", { "aria-label": "Translation", onchange: () => { prefs.set("translation", trSel.value); toast("Translation: " + meta.translations[trSel.value][0]); } },
    Object.entries(meta.translations).map(([k, v]) => el("option", { value: k, selected: k === prefs.get("translation", "kjv") }, v[0])));

  clear(view, el("h1.page-title", "Settings"), el("div.settings-grid",
    el("div.settings-col",
      el("section.panel",
        el("h2", "Display"),
        el("div.aa-row", el("span.aa-label", "Text size"), el("div.seg",
          el("button", { type: "button", "data-font": "-1", "aria-label": "Smaller text" }, el("span.aa-small", "A")),
          el("button", { type: "button", "data-font": "1", "aria-label": "Larger text" }, el("span.aa-big", "A")))),
        el("div.aa-row", el("span.aa-label", "Theme"), el("div.seg.seg-4",
          ["light", "sepia", "dark", "auto"].map((t) => el("button", { type: "button", "data-theme-set": t }, t[0].toUpperCase() + t.slice(1))))),
        el("div.aa-row", el("span.aa-label", "Layout"), el("div.seg",
          el("button", { type: "button", "data-layout-set": "verse" }, "Verses"), el("button", { type: "button", "data-layout-set": "para" }, "Paragraph"))),
        el("label", "Translation ", trSel)),
      accountPanel(view)),
    el("div.settings-col",
      el("section.panel#backup",
        el("h2", "Backup"),
        el("p", `On this device: ${counts.bookmarks} bookmarks, ${counts.highlights} highlights, ${counts.notes} notes, ${counts.plans} plans, ${counts.prayer} prayer requests and ${counts.reading_days} reading days.`),
        el("div.btnrow", el("button.primary", { type: "button", onclick: doExport }, "Export backup (JSON)")),
        el("h3", "Import from desktop app backup (JSON)"),
        el("p.hint", "In the NAS Bible Reader desktop app, open Settings and choose Export (JSON). Then choose that file here. Items you already have are kept; newer copies win."),
        el("form.stack", { onsubmit: doImport },
          el("div.filepick", el("div.filepick-row", el("label.btn.filepick-btn", "Choose file", file), fileName)),
          el("button", { type: "submit" }, "Import")),
        result,
        el("h3", "Start over"),
        el("p", el("button.danger", { type: "button", onclick: wipe }, "Delete everything on this device"))),
      el("section.panel",
        el("h2", "About and credits"),
        el("p", "NAS Bible Reader is free and always will be, from Friend Family Ministries."),
        el("p", meta.credits.scripture),
        el("p", "Hebrew, Aramaic and Greek words, glosses, grammar and lexicons: ",
          el("a", { href: meta.credits.words_url, target: "_blank", rel: "noopener" }, "STEP Bible"), " (Tyndale House Cambridge), ",
          el("a", { href: "https://creativecommons.org/licenses/by/4.0/", target: "_blank", rel: "noopener" }, "CC BY 4.0"),
          ". Our changes to their data are listed in scripts/words/build.py."),
        el("p", el("a", { href: meta.credits.topics_url, target: "_blank", rel: "noopener" }, meta.credits.topics)),
        el("p", meta.credits.devotional),
        el("p", meta.credits.xrefs),
        el("p", "History notes prepared for this app by Claude (Anthropic), with sources listed on each note. A study aid, not an authority.")))));
  syncDisplay();
  return { title: "Settings" };
}

// ---------- account ----------
function when(iso) {
  if (!iso) return "not yet";
  const d = new Date(iso), mins = Math.round((Date.now() - d) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} minute${mins === 1 ? "" : "s"} ago`;
  return d.toLocaleString();
}

function accountPanel(view) {
  const panel = el("section.panel#account");
  const status = el("p.hint", { role: "status", "aria-live": "polite" });
  let off = null;
  const say = (msg) => { status.textContent = msg || ""; };

  function signedOut(mode = "in") {
    const email = el("input", { type: "email", autocomplete: "email", required: true, maxlength: 254, "aria-label": "Email" });
    const pw = el("input", { type: "password", autocomplete: mode === "up" ? "new-password" : "current-password", required: mode !== "forgot", minlength: 8, maxlength: 128, "aria-label": "Password" });
    const busy = (b) => form.querySelectorAll("button").forEach((x) => { x.disabled = b; });
    const form = el("form.stack", { onsubmit: async (e) => {
      e.preventDefault(); busy(true); say(mode === "forgot" ? "Sending…" : "Signing in…");
      try {
        if (mode === "in") { await account.signIn(email.value.trim(), pw.value); say(""); }
        else if (mode === "up") say(await account.signUp(email.value.trim(), pw.value));
        else say(await account.forgot(email.value.trim()));
      } catch (err) { say(err.message); }
      busy(false);
    } },
      el("label", "Email ", email),
      mode !== "forgot" ? el("label", "Password ", pw) : null,
      el("button.primary", { type: "submit" }, { in: "Sign in", up: "Create account", forgot: "Send reset link" }[mode]));
    clear(panel, el("h2", "Account"),
      el("p", "Sign in to keep your notes, highlights, bookmarks, plans and prayer list in step on your phone, tablet and computer. Everything also stays on this device, so it works offline."),
      form,
      el("p.linkrow",
        mode !== "in" ? el("button.linkbtn", { type: "button", onclick: () => signedOut("in") }, "Sign in") : null,
        mode !== "up" ? el("button.linkbtn", { type: "button", onclick: () => signedOut("up") }, "Create an account") : null,
        mode !== "forgot" ? el("button.linkbtn", { type: "button", onclick: () => signedOut("forgot") }, "Forgot password?") : null),
      status);
  }

  function signedIn(st, recovery) {
    const pw = el("input", { type: "password", autocomplete: "new-password", minlength: 8, maxlength: 128, required: true, "aria-label": "New password" });
    clear(panel, el("h2", "Account"),
      el("p", "Signed in as ", el("strong", st.email || "you"), "."),
      el("p", st.syncing ? "Syncing…" : `Last synced ${when(st.lastSync)}.`, navigator.onLine ? "" : " You're offline; changes will sync when you're back online."),
      st.error ? el("p.error", st.error) : null,
      el("div.btnrow",
        el("button.primary", { type: "button", onclick: () => account.sync() }, "Sync now"),
        el("button", { type: "button", onclick: () => { account.signOut(); toast("Signed out. Your notes stay on this device."); } }, "Sign out")),
      el("details", { open: !!recovery },
        el("summary", recovery ? "Choose a new password" : "Change password"),
        el("form.stack", { onsubmit: async (e) => {
          e.preventDefault();
          try { await account.newPassword(pw.value); pw.value = ""; say("Password changed."); } catch (err) { say(err.message); }
        } }, el("label", "New password ", pw), el("button", { type: "submit" }, "Save password"))),
      status);
  }

  let recovery = false;
  let seen = false;   // stop listening once the page has been left
  const draw = (st) => {
    if (panel.isConnected) seen = true;
    else if (seen && off) { off(); off = null; return; }
    st.signedIn ? signedIn(st, recovery) : signedOut();
  };
  const t = account.handleRedirect();
  const flag = (k) => { try { const v = sessionStorage.getItem(k); sessionStorage.removeItem(k); return !!v; } catch (e) { return false; } };
  if (t === "recovery" || flag("nbr.recovery")) recovery = true;
  if (t === "signup" || flag("nbr.confirmed")) setTimeout(() => toast("Your email is confirmed and you're signed in."), 300);
  off = account.onAccount(draw);
  draw(account.state());
  return panel;
}
