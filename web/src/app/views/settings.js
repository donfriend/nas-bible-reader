// Settings: display, backup (export and import, including the desktop app's backup), credits.
import { signedIn, api } from "../account.js";
import { el, clear, toast, prefs, todayISO } from "../util.js";
import * as data from "../data.js";
import * as store from "../store.js";
import { syncDisplay } from "../main.js";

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
        (n.prayer ? `, ${n.prayer} prayer requests` : "") + (n.reading_days ? `, ${n.reading_days} reading days` : "") + (n.devotionals ? `, ${n.devotionals} devotional days` : "") + ".";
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

  clear(view, el("h1.page-title", "Settings"), el("p.help-link", el("a.btn", { href: "/help" }, "How to use The Holy Bible"), " ", el("button", { type: "button", "data-tour-start": "" }, "Take the tour"), " ",
    el("a", { href: "/community?edit=1" }, "Community profile"), " · ", el("a", { href: "/terms" }, "Terms and disclosures"), " · ", el("a", { href: "/privacy" }, "Privacy")), el("div.settings-grid",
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
        el("label", "Translation ", trSel))),
    el("div.settings-col",
      signedIn() ?       el("section.panel#backup",
        el("h2", "Backup"),
        el("p", `On this device: ${counts.bookmarks} bookmarks, ${counts.highlights} highlights, ${counts.notes} notes, ${counts.plans} plans, ${counts.prayer} prayer requests and ${counts.reading_days} reading days.`),
        el("div.btnrow", el("button.primary", { type: "button", onclick: doExport }, "Export backup (JSON)")),
        el("h3", "Import from desktop app backup (JSON)"),
        el("p.hint", "In the Holy Bible desktop app, open Settings and choose Export (JSON). Then choose that file here. Items you already have are kept; newer copies win."),
        el("form.stack", { onsubmit: doImport },
          el("div.filepick", el("div.filepick-row", el("label.btn.filepick-btn", "Choose file", file), fileName)),
          el("button", { type: "submit" }, "Import")),
        result,
        el("h3", "Start over"),
        el("p", el("button.danger", { type: "button", onclick: wipe }, "Delete everything on this device"))) : el("section.panel#backup",
        el("h2", "Backup"),
        el("p", "With a free account, your notes, highlights, bookmarks, plans and prayer list are saved to your account and kept in step on all your devices. You can also export them or bring in a backup from the desktop app."),
        el("div.btnrow", el("a.btn.primary", { href: "/signup?next=/settings" }, "Create a free account"), el("a.btn", { href: "/signin?next=/settings" }, "Sign in"))),
      el("section.panel#desktop",
        el("h2", "Desktop app"),
        el("p", "The Holy Bible is also an app for your computer. It works offline, and your account keeps everything in step with this website."),
        el("div.btnrow",
          el("a.btn.primary", { href: "https://github.com/donfriend/nas-bible-reader/releases/latest/download/NAS-Bible-Reader-Mac.dmg", rel: "noopener" }, "Download for Mac"),
          el("a.btn.primary", { href: "https://github.com/donfriend/nas-bible-reader/releases/latest/download/NAS-Bible-Reader-Windows-Setup.exe", rel: "noopener" }, "Download for Windows")),
        el("p.hint", "On a Mac, open the download and drag The Holy Bible into Applications. The first time, right-click the app and choose Open. On Windows, run the installer; if Windows warns about an unknown publisher, choose More info, then Run anyway.")),
      el("section.panel",
        el("h2", "About and credits"),
        el("p", "The Holy Bible is free and always will be, from Friend Family Ministries."),
        el("p", meta.credits.scripture),
        el("p", "Hebrew, Aramaic and Greek words, glosses, grammar and lexicons: ",
          el("a", { href: meta.credits.words_url, target: "_blank", rel: "noopener" }, "STEP Bible"), " (Tyndale House Cambridge), ",
          el("a", { href: "https://creativecommons.org/licenses/by/4.0/", target: "_blank", rel: "noopener" }, "CC BY 4.0"),
          ". Our changes to their data are listed in scripts/words/build.py."),
        el("p", el("a", { href: meta.credits.topics_url, target: "_blank", rel: "noopener" }, meta.credits.topics)),
        el("p", meta.credits.devotional),
        el("p", meta.credits.xrefs),
        el("p", "History notes compiled for this app, with sources listed on each note. A study aid, not an authority.")))));
  syncDisplay();
  if (signedIn()) studioLink(view);
  return { title: "Settings" };
}

// Devotional Studio isn't in the menu; administrators get a link here.
async function studioLink(view) {
  try {
    const me = await api("/v1/admin/me");
    const row = view.querySelector(".help-link");
    if (me.admin && row && !row.querySelector("[data-studio]")) row.append(" · ", el("a", { href: "/studio", "data-studio": "" }, "Devotional Studio"));
  } catch (e) { /* offline or signed out: no link */ }
}
