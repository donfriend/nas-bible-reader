// Devotional Studio, online: write and publish devotionals, look after people's accounts, choose
// moderators and read the log of what administrators have looked at or changed. For Friend Family
// Ministries administrators only (the API checks every call); everyone else sees "not available".
// Not in the menu: Settings links here for administrators.
import { el, clear, toast } from "../util.js";
import { api } from "../account.js";
import * as data from "../data.js";
import { go } from "../main.js";
import * as S from "../studiolib.js";

const SITE = "https://nas-bible-reader.pages.dev";
const TABS = [["devotionals", "Devotionals"], ["users", "People"], ["moderators", "Moderators"], ["audit", "Log"]];
let ME = null;

const when = (iso) => (iso ? new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "—");
const day = (iso) => (iso ? new Date(iso).toLocaleDateString([], { dateStyle: "medium" }) : "—");
const badge = (text, kind) => el(`span.st-badge.st-${kind}`, text);
const enc = encodeURIComponent;

async function call(path, opts) {
  try { return await api("/v1/admin" + path, opts); } catch (e) { toast(e.message); throw e; }
}

let kjvP = null;
function kjv() {
  if (!kjvP) { kjvP = data.json("text/kjv/all.json").then(S.makeKjv); kjvP.catch(() => { kjvP = null; }); }
  return kjvP;
}

export async function render(view, p) {
  clear(view, el("p.hint", "Opening Devotional Studio…"));
  try { ME = ME || (await api("/v1/admin/me")); } catch (e) {
    clear(view, el("section.panel", el("h1", "Devotional Studio"), el("p", e.message))); return { title: "Devotional Studio" };
  }
  if (!ME.admin) {
    clear(view, el("section.panel", el("h1", "Not available"), el("p", "This page isn't available for your account."), el("p", el("a.btn", { href: "/" }, "Back to reading"))));
    return { title: "Not available" };
  }
  const tab = p.page === "devotional" ? "devotionals" : p.page === "user" ? "users" : (p.q.get("tab") || "devotionals");
  const body = el("div.st-body");
  clear(view, el("div.studio",
    el("h1.page-title", "Devotional Studio"),
    el("nav.st-tabs", { "aria-label": "Studio sections" }, TABS.map(([k, label]) =>
      el("a", { href: `/studio?tab=${k}`, "aria-current": k === tab ? "page" : null }, label))),
    body));
  if (p.page === "devotional") await editor(body, p.id);
  else if (p.page === "user") await person(body, p.id);
  else if (tab === "users") await people(body, p.q);
  else if (tab === "moderators") await moderators(body);
  else if (tab === "audit") await audit(body);
  else await devotionals(body);
  return { title: "Devotional Studio" };
}

// ---------------------------------------------------------------- devotionals

async function devotionals(body) {
  const r = await call("/devotionals");
  const filter = el("input", { type: "search", placeholder: "Find a devotional", "aria-label": "Find a devotional" });
  const cat = el("select", { "aria-label": "Category" }, el("option", { value: "" }, "All categories"), el("option", { value: "-" }, "Featured"),
    S.CATEGORIES.map((c) => el("option", { value: c }, c)));
  const list = el("div.st-list");
  const draw = () => {
    const q = filter.value.trim().toLowerCase();
    const rows = r.devotionals.filter((d) => (!q || (d.title + " " + d.id).toLowerCase().includes(q)) &&
      (!cat.value || (cat.value === "-" ? !d.category : d.category === cat.value)));
    clear(list, rows.length ? rows.map((d) => el("a.st-row", { href: `/studio/devotionals/${d.id}` },
      el("span.st-row-main", el("strong", d.title || d.id), el("span.hint", ` ${d.category || "Featured"} · ${d.type === "daily" ? "daily readings" : `${d.days} days`}`)),
      el("span.st-row-side", d.published ? (d.changed ? badge("Changes not published", "warn") : badge("Published", "ok")) : badge("Draft", "draft"))))
      : el("p.hint", r.devotionals.length ? "Nothing matches." : "No devotionals here yet. Choose Import from website to bring in the ones on the site now."));
  };
  filter.addEventListener("input", draw); cat.addEventListener("change", draw);
  async function newOne() {
    const title = window.prompt("Title of the new devotional");
    if (!title) return;
    let id = S.slugify(title);
    if (r.devotionals.some((d) => d.id === id)) id = `${id}-${Date.now().toString(36).slice(-4)}`;
    const dev = S.normalize({ id, title, days: [S.blankDay(1)] });
    await call(`/devotionals/${id}`, { method: "POST", body: { devotional: dev } });
    go(`/studio/devotionals/${id}`);
  }
  async function importSite() {
    if (!window.confirm("Copy the devotionals on the website into the Studio? Ones already here are left alone.")) return;
    const j = await call("/devotionals/import", { method: "POST", body: {} });
    toast(`Imported ${j.imported.length}` + (j.skipped.length ? `, ${j.skipped.length} already here` : "") + (j.failed.length ? `, ${j.failed.length} couldn't be read` : ""));
    go("/studio?tab=devotionals", { replace: true });
  }
  clear(body,
    el("div.st-bar", el("button.primary", { type: "button", onclick: newOne }, "New devotional"),
      el("button", { type: "button", onclick: importSite }, "Import from website"), filter, cat),
    list);
  draw();
}

function field(label, input, hint) {
  return el("label.st-field", el("span.st-label", label), input, hint ? el("span.hint", hint) : null);
}
const text = (value, attrs = {}) => el("input", { type: "text", value: value || "", ...attrs });
const area = (value, rows = 3, attrs = {}) => { const t = el("textarea", { rows, ...attrs }); t.value = value || ""; return t; };

async function editor(body, id) {
  const meta = data.meta() || (await data.loadMeta());
  let rec = await call(`/devotionals/${id}`);
  let dev = structuredClone(rec.draft);
  let dirty = false;
  const status = el("p.st-status", { role: "status" });
  const warnings = el("div.st-warnings");
  const preview = el("div.st-preview");
  const mark = () => { dirty = true; status.textContent = "Not saved yet."; };

  const showState = () => {
    status.textContent = "";
    clear(stateBox, rec.published ? (rec.changed ? badge("Published · changes not published", "warn") : badge("Published", "ok")) : badge("Draft", "draft"),
      " ", el("span.hint", `Saved ${when(rec.updated_at)} by ${rec.updated_by || "—"}`),
      rec.published ? [" · ", el("a", { href: `${SITE}/devotionals/${id}`, target: "_blank", rel: "noopener" }, "Open on the website")] : null);
  };
  const stateBox = el("p.st-state");

  // ---- the whole devotional
  const top = {};
  const put = (k, input, read = (x) => x.value) => { top[k] = input; input.addEventListener("input", () => { dev[k] = read(input); mark(); }); return input; };
  const catSel = el("select", null, el("option", { value: "" }, "Featured (no category)"), S.CATEGORIES.map((c) => el("option", { value: c, selected: dev.category === c }, c)));
  catSel.addEventListener("change", () => { dev.category = catSel.value || null; mark(); });
  const daily = dev.type === "daily";
  const days = el("div.st-days");
  const jsonBox = area("", 18, { class: "st-json", spellcheck: "false", "aria-label": "Devotional as JSON" });
  const jsonPane = el("div.st-jsonpane", { hidden: true }, jsonBox,
    el("div.btnrow", el("button", { type: "button", onclick: () => {
      try { dev = JSON.parse(jsonBox.value); dev.id = id; mark(); drawDays(); toast("Applied. Save to keep it."); } catch (e) { toast("That isn't valid JSON: " + e.message); }
    } }, "Apply JSON")));

  function drawDays() {
    if (daily) { clear(days, el("p.hint", "This is a daily-readings devotional. Its readings come in month files; edit its details here or as JSON.")); return; }
    clear(days, (dev.days || []).map((d, i) => dayCard(d, i)),
      el("button", { type: "button", onclick: () => { dev.days.push(S.blankDay(dev.days.length + 1)); mark(); drawDays(); } }, "Add a day"));
  }

  function dayCard(d, i) {
    const set = (k, v) => { d[k] = v; mark(); };
    const inp = (k, label, hint) => { const x = text(d[k], { "aria-label": label }); x.addEventListener("input", () => set(k, x.value)); return field(label, x, hint); };
    const big = (k, label, rows = 2) => { const x = area(d[k], rows); x.addEventListener("input", () => set(k, x.value)); return field(label, x); };
    const readingInput = text(d.reading ? d.reading.label : (d.chapter ? `chapter ${d.chapter}` : ""), { placeholder: "Psalm 55:1-8" });
    const readingNote = el("span.hint", d.reading ? `${d.reading.label}` : "");
    readingInput.addEventListener("change", async () => {
      const r = S.parseRef(meta, readingInput.value, await kjv().catch(() => null));
      if (r) { d.reading = r; readingNote.textContent = `Reads ${r.label}`; readingInput.value = r.label; }
      else { readingNote.textContent = "That reference wasn't recognized (for example: Psalm 55:1-8 or John 3)."; }
      mark();
    });
    const verse = (k, label) => {
      const ref = text(d[k] && d[k].ref, { placeholder: "John 14:27", "aria-label": `${label} reference` });
      const body = area(d[k] && d[k].text, 2, { "aria-label": `${label} text` });
      const upd = () => { d[k] = { ref: ref.value, text: body.value }; mark(); };
      ref.addEventListener("input", upd); body.addEventListener("input", upd);
      const fill = el("button", { type: "button", onclick: async () => {
        const k2 = await kjv().catch(() => null);
        const t = k2 && S.passageText(meta, k2, ref.value);
        if (!t) { toast("Couldn't find that reference in the KJV."); return; }
        body.value = t; upd();
      } }, "Fill KJV text");
      return el("fieldset.st-verse", el("legend", label), el("div.st-inline", ref, fill), body);
    };
    const refl = area((d.reflection || []).join("\n\n"), 8);
    refl.addEventListener("input", () => set("reflection", S.paragraphs(refl.value)));
    const move = (by) => { const j = i + by; if (j < 0 || j >= dev.days.length) return; [dev.days[i], dev.days[j]] = [dev.days[j], dev.days[i]]; dev.days.forEach((x, n) => (x.day = n + 1)); mark(); drawDays(); };
    return el("details.panel.st-day", { open: dev.days.length <= 1 || !d.title ? true : null },
      el("summary", el("strong", `Day ${i + 1}`), " ", d.title || el("span.hint", "untitled")),
      inp("title", "Title"), inp("theme", "Theme", "Optional"),
      field("Reading", el("div", readingInput, " ", readingNote)),
      verse("keyVerse", "Today's verse"), verse("jesus", "Words of Jesus"),
      big("openingPrayer", "Opening prayer (optional)"),
      field("Reflection", refl, "Leave a blank line between paragraphs. Put Scripture in “quotes” so it can be checked."),
      big("question", "Question (optional)"), big("turn", "The turn (optional)"), big("todo", "Something to do (optional)"), big("prayer", "Closing prayer"),
      el("div.btnrow", el("button", { type: "button", onclick: () => move(-1), disabled: i === 0 }, "Move up"),
        el("button", { type: "button", onclick: () => move(1), disabled: i === dev.days.length - 1 }, "Move down"),
        el("button.danger", { type: "button", onclick: () => { if (window.confirm(`Remove day ${i + 1}?`)) { dev.days.splice(i, 1); dev.days.forEach((x, n) => (x.day = n + 1)); mark(); drawDays(); } } }, "Remove this day")));
  }

  async function save() {
    dev = S.normalize({ ...dev, id });
    const r = await call(`/devotionals/${id}`, { method: "POST", body: { devotional: dev, updated_at: rec.updated_at } });
    rec = await call(`/devotionals/${id}`); dev = structuredClone(rec.draft); dirty = false;
    showState(); drawDays(); versions();
    toast(r.problems.length ? "Saved. Some things still need filling in before it can be published." : "Saved");
    showProblems();
    return r;
  }
  function showProblems() {
    const todo = S.problems(S.normalize({ ...dev, id }));
    clear(warnings, todo.length ? el("div.st-todo", el("h3", "Before publishing"), el("ul", todo.map((t) => el("li", t)))) : null);
  }
  async function check() {
    const k = await kjv().catch(() => null);
    if (!k) { toast("Couldn't load the KJV text to check against."); return; }
    const w = S.checkQuotes(S.normalize({ ...dev, id }), k);
    showProblems();
    warnings.append(el("div.st-check", el("h3", "Quote check"), w.length
      ? [el("p", "These quoted words aren't word for word in the KJV. That's fine for your own words; otherwise check them."),
        el("ul", w.map((x) => el("li", el("strong", x.where), ": “", x.quote, "”")))]
      : el("p", "Every quoted verse matches the KJV word for word.")));
  }
  async function publish() {
    if (dirty) await save();
    const todo = S.problems(dev);
    if (todo.length) { showProblems(); toast("Fill in what's listed first."); return; }
    if (!window.confirm(rec.published ? "Publish these changes? Readers see them straight away." : "Publish this devotional? It appears on the website and in the desktop app straight away.")) return;
    await call(`/devotionals/${id}/publish`, { method: "POST", body: {} });
    rec = await call(`/devotionals/${id}`); showState(); versions(); toast("Published");
  }
  async function unpublish() {
    if (!window.confirm("Take this devotional off the website and the desktop app? People's progress is kept.")) return;
    await call(`/devotionals/${id}/unpublish`, { method: "POST", body: {} });
    rec = await call(`/devotionals/${id}`); showState(); toast("Taken off the website");
  }
  async function remove() {
    if (rec.published) { toast("Take it off the website first."); return; }
    if (!window.confirm("Delete this draft and its history? This can't be undone.")) return;
    await call(`/devotionals/${id}`, { method: "DELETE" });
    toast("Deleted"); go("/studio?tab=devotionals");
  }
  function showPreview() {
    const d = S.normalize({ ...dev, id });
    clear(preview, el("article.panel.st-previewcard", el("h2", d.title), d.subtitle ? el("p.hint", d.subtitle) : null, d.lede ? el("p", d.lede) : null,
      (d.days || []).map((x) => el("section",
        el("h3", `Day ${x.day}: ${x.title || ""}`), x.reading ? el("p.hint", `Read ${x.reading.label}`) : null,
        x.keyVerse && x.keyVerse.text ? el("blockquote", x.keyVerse.text, el("cite", " ", x.keyVerse.ref)) : null,
        x.openingPrayer ? el("p", el("em", x.openingPrayer)) : null,
        (x.reflection || []).map((t) => el("p", t)),
        x.jesus && x.jesus.text ? el("blockquote", x.jesus.text, el("cite", " ", x.jesus.ref)) : null,
        x.question ? el("p", el("strong", "Ask yourself: "), x.question) : null,
        x.turn ? el("p", el("strong", "The turn: "), x.turn) : null,
        x.todo ? el("p", el("strong", "Today: "), x.todo) : null,
        x.prayer ? el("p", el("em", x.prayer)) : null))));
    preview.scrollIntoView({ behavior: "smooth" });
  }
  const versionBox = el("div.st-versions");
  function versions() {
    clear(versionBox, el("h3", "Published versions"), rec.versions.length ? el("ul", rec.versions.map((v) => el("li",
      `${when(v.published_at)} by ${v.published_by || "—"} `,
      el("button.linkish", { type: "button", onclick: async () => {
        if (!window.confirm("Bring this version back as the draft? Publish afterwards to make it live.")) return;
        await call(`/devotionals/${id}/restore`, { method: "POST", body: { version: v.id } });
        rec = await call(`/devotionals/${id}`); dev = structuredClone(rec.draft); dirty = false; render0();
        toast("Restored as the draft");
      } }, "Restore")))) : el("p.hint", "Not published yet."));
  }

  function render0() {
    clear(body,
      el("p", el("a", { href: "/studio?tab=devotionals" }, "← All devotionals")),
      el("h2", dev.title || id), stateBox,
      el("div.st-actions",
        el("button.primary", { type: "button", onclick: save }, "Save draft"),
        el("button", { type: "button", onclick: check }, "Check quotes"),
        el("button", { type: "button", onclick: showPreview }, "Preview"),
        el("button.primary", { type: "button", onclick: publish }, "Publish"),
        rec.published ? el("button", { type: "button", onclick: unpublish }, "Unpublish") : el("button.danger", { type: "button", onclick: remove }, "Delete draft"),
        el("button", { type: "button", onclick: () => { jsonBox.value = JSON.stringify(S.normalize({ ...dev, id }), null, 1); jsonPane.hidden = !jsonPane.hidden; } }, "Edit as JSON")),
      status, warnings, jsonPane,
      el("section.panel.st-top",
        field("Title", put("title", text(dev.title))),
        field("Subtitle", put("subtitle", text(dev.subtitle)), "Optional"),
        field("Tagline", put("tagline", text(dev.tagline)), "Optional; shown on the card"),
        field("Lede", put("lede", area(dev.lede, 3)), "Optional; the opening paragraph"),
        field("Source", put("source", text(dev.source)), "Optional; for classic devotionals"),
        field("Author", put("author", text(dev.author || S.DEFAULT_AUTHOR))),
        field("Category", catSel),
        field("Tags", put("tags", text((dev.tags || []).join(", ")), (x) => S.cleanTags(x.value)), "Separate with commas; used by search")),
      days, versionBox, preview);
    showState(); drawDays(); versions(); showProblems();
  }
  render0();
}

// ---------------------------------------------------------------- people

const COLLS = [["notes", "Notes"], ["prayer", "Prayer requests"], ["highlights", "Highlights"], ["bookmarks", "Bookmarks"],
  ["plans", "Reading plans"], ["reading_days", "Reading days"], ["devotionals", "Devotional progress and journal"], ["settings", "Settings"]];
const total = (u) => Object.values(u.counts).reduce((a, b) => a + b, 0);

async function people(body, q) {
  const search = el("input", { type: "search", placeholder: "Search by email, name or @handle", value: q.get("q") || "", "aria-label": "Search people" });
  const list = el("div.st-tablewrap");
  let r = null, sort = q.get("sort") || "seen", dir = -1;
  const KEYS = { seen: (u) => u.seen_at || u.last_sign_in || "", created: (u) => u.created_at || "", email: (u) => (u.email || "").toLowerCase(), items: total, posts: (u) => u.posts };
  const draw = () => {
    const rows = [...r.users].sort((a, b) => { const x = KEYS[sort](a), y = KEYS[sort](b); return (x < y ? -1 : x > y ? 1 : 0) * dir; });
    const th = (k, label) => el("th", el("button.linkish", { type: "button", onclick: () => { dir = sort === k ? -dir : (k === "email" ? 1 : -1); sort = k; draw(); } }, label, sort === k ? (dir > 0 ? " ▲" : " ▼") : ""));
    clear(list, el("p.hint", `${rows.length} ${rows.length === 1 ? "person" : "people"}`),
      el("table.st-table", el("thead", el("tr", th("email", "Person"), th("created", "Joined"), th("seen", "Last seen"), th("items", "Saved items"), th("posts", "Posts"), el("th", ""))),
        el("tbody", rows.map((u) => el("tr", { onclick: () => go(`/studio/users/${enc(u.id)}`) },
          el("td", el("a", { href: `/studio/users/${enc(u.id)}` }, u.email || u.id), el("br"), el("span.hint", [u.display_name || u.name, u.handle && "@" + u.handle, u.provider].filter(Boolean).join(" · "))),
          el("td", day(u.created_at)), el("td", day(u.seen_at || u.last_sign_in)), el("td", String(total(u))), el("td", String(u.posts)),
          el("td", u.admin ? badge("Moderator", "ok") : null, u.banned ? badge("Paused", "warn") : null, u.synced === false ? badge("Never synced", "draft") : null))))));
  };
  const load = async () => {
    r = await call("/users" + (search.value.trim() ? "?q=" + enc(search.value.trim()) : ""));
    draw();
  };
  let t = 0;
  search.addEventListener("input", () => { clearTimeout(t); t = setTimeout(load, 350); });
  clear(body, setupNote(), el("div.st-bar", search), list);
  await load();
}

function setupNote() {
  if (ME.setup && ME.setup.supabase_key) return null;
  return el("p.st-note", "This list shows everyone who has synced or set up Community. To also see people who signed up but never synced, and to delete sign-ins, add the Supabase service key to the API once: in the Cloudflare dashboard open Workers & Pages → nas-bible-api → Settings → Variables and Secrets → Add, choose Secret, name it SUPABASE_SERVICE_ROLE_KEY and paste the service_role key from Supabase (Project Settings → API keys).");
}

async function person(body, idRaw) {
  const id = decodeURIComponent(idRaw);
  const r = await call(`/users/${enc(id)}`);
  const u = r.user;
  const sec = (title, n, ...kids) => el("details.panel.st-sec", { open: n && n < 30 ? true : null }, el("summary", el("strong", title), " ", el("span.hint", `(${n})`)), ...kids);
  const item = (c, x) => el("li", el("div", S.describeItem(c, x)), el("details", el("summary.hint", "Everything saved"), el("pre.st-pre", JSON.stringify(x, null, 1))));
  const reload = () => go(`/studio/users/${enc(id)}`, { replace: true });
  async function pause(on) {
    const note = on ? window.prompt("Pause this person's Community access? They can still read and keep their notes. Add a note for the log (optional):", "") : "";
    if (on && note === null) return;
    await call(`/users/${enc(id)}/${on ? "ban" : "unban"}`, { method: "POST", body: { note } });
    toast(on ? "Community access paused" : "Community access restored"); reload();
  }
  async function delPost(pid) {
    if (!window.confirm("Remove this post for everyone? This can't be undone.")) return;
    await call(`/posts/${pid}`, { method: "DELETE" }); toast("Post removed"); reload();
  }
  async function delAccount() {
    const signIn = ME.setup && ME.setup.supabase_key && window.confirm("Also delete their sign-in, so they can't sign in with this email any more? (Cancel keeps the sign-in.)");
    if (window.prompt(`This deletes everything ${u.email || "this person"} has saved and shared${signIn ? ", and their sign-in" : ""}. It can't be undone. Type DELETE to confirm.`) !== "DELETE") return;
    const j = await call(`/users/${enc(id)}${signIn ? "?sign_in=1" : ""}`, { method: "DELETE" });
    toast(j.sign_in === "failed" ? "Account data deleted; the sign-in couldn't be deleted." : "Deleted"); go("/studio?tab=users");
  }
  const c = r.community;
  clear(body,
    el("p", el("a", { href: "/studio?tab=users" }, "← Everyone")),
    el("section.panel",
      el("h2", u.display_name || u.name || u.email || u.id),
      el("p", u.admin ? badge("Moderator", "ok") : null, " ", u.banned ? badge("Community paused", "warn") : null),
      el("dl.st-dl",
        el("dt", "Email"), el("dd", u.email || "—"),
        el("dt", "Handle"), el("dd", u.handle ? "@" + u.handle : "No Community profile"),
        el("dt", "Joined"), el("dd", when(u.created_at)),
        el("dt", "Last seen"), el("dd", when(u.seen_at || (u.auth && u.auth.last_sign_in))),
        el("dt", "Signs in with"), el("dd", u.auth ? `${u.auth.provider}${u.auth.confirmed ? "" : " (email not confirmed)"}` : "Unknown (add the Supabase service key to see this)"),
        el("dt", "Account id"), el("dd", el("code", u.id)),
        u.note ? [el("dt", "Note"), el("dd", u.note)] : null),
      el("div.btnrow",
        u.banned ? el("button", { type: "button", onclick: () => pause(false) }, "Restore Community access") : el("button", { type: "button", onclick: () => pause(true) }, "Pause Community access"),
        el("button.danger", { type: "button", onclick: delAccount }, "Delete account data")),
      el("p.hint", "Looking at this page is recorded in the log.")),
    COLLS.map(([k, label]) => sec(label, (r.data[k] || []).length, (r.data[k] || []).length ? el("ul.st-items", r.data[k].map((x) => item(k, x))) : el("p.hint", "None."))),
    sec("Community posts", c.posts.length, c.posts.length ? el("ul.st-items", c.posts.map((x) => el("li",
      el("div", el("span.hint", `${when(x.created_at)} · ${x.kind} · ${x.visibility}${x.hidden ? " · hidden" : ""}${x.reports ? ` · ${x.reports} reports` : ""}`)),
      el("div", x.body || (x.data && (x.data.text || x.data.ref)) || ""),
      el("button.danger", { type: "button", onclick: () => delPost(x.id) }, "Remove post")))) : el("p.hint", "None.")),
    sec("Comments", c.comments.length, c.comments.length ? el("ul.st-items", c.comments.map((x) => el("li", el("span.hint", `${when(x.created_at)}${x.deleted ? " · deleted" : ""} `), x.body))) : el("p.hint", "None.")),
    sec("Friends", c.friends.length, el("p", c.friends.map((f) => `${f.name} (@${f.handle})`).join(", ") || "None."),
      c.requests_in.length ? el("p.hint", "Waiting for them: " + c.requests_in.map((f) => "@" + f.handle).join(", ")) : null,
      c.requests_out.length ? el("p.hint", "Asked by them: " + c.requests_out.map((f) => "@" + f.handle).join(", ")) : null,
      c.blocked.length ? el("p.hint", "Blocked: " + c.blocked.map((f) => "@" + f.handle).join(", ")) : null));
}

// ---------------------------------------------------------------- moderators and the log

async function moderators(body) {
  const r = await call("/moderators");
  const email = el("input", { type: "email", placeholder: "Their sign-in email", "aria-label": "Email", required: true });
  const add = async (e) => {
    e.preventDefault();
    if (!window.confirm(`Make ${email.value} a moderator? They'll be able to open this Studio, see everyone's account data and remove posts.`)) return;
    await call("/moderators", { method: "POST", body: { email: email.value } }); toast("Added"); go("/studio?tab=moderators", { replace: true });
  };
  const remove = async (m) => {
    if (!window.confirm(`Remove ${m.email} as a moderator?`)) return;
    await call(`/moderators/${enc(m.email)}`, { method: "DELETE" }); toast("Removed"); go("/studio?tab=moderators", { replace: true });
  };
  clear(body, el("section.panel",
    el("h2", "Moderators"),
    el("p.hint", "Moderators can use this Studio: publish devotionals, see everyone's account data, pause Community access and remove posts. There's always at least one."),
    el("ul.st-items", r.moderators.map((m) => el("li", el("strong", m.email), " ", el("span.hint", `since ${day(m.granted_at)}${m.granted_by && m.granted_by !== "setup" ? ` (added by ${m.granted_by})` : ""}`), " ",
      r.moderators.length > 1 ? el("button.linkish", { type: "button", onclick: () => remove(m) }, "Remove") : null))),
    el("form.st-inline", { onsubmit: add }, email, el("button.primary", { type: "submit" }, "Add moderator"))));
}

const ACTIONS = {
  view_user: "Viewed account", list_users: "Listed people", ban: "Paused Community access", unban: "Restored Community access",
  delete_post: "Removed a post", delete_user: "Deleted account data", grant: "Added moderator", revoke: "Removed moderator",
  publish: "Published", unpublish: "Unpublished", create_devotional: "Created devotional", delete_devotional: "Deleted devotional",
  restore_version: "Restored a version", import_devotionals: "Imported from website", reorder: "Reordered devotionals",
};

async function audit(body) {
  const rows = el("tbody");
  const more = el("button", { type: "button", hidden: true }, "Show older");
  let next = null;
  const load = async () => {
    const r = await call("/audit" + (next ? `?before=${next}` : ""));
    rows.append(...r.entries.map((e) => el("tr", el("td", when(e.at)), el("td", e.actor), el("td", ACTIONS[e.action] || e.action),
      el("td", e.target.length > 30 && !e.target.includes("@") ? el("a", { href: `/studio/users/${enc(e.target)}` }, e.target.slice(0, 12) + "…") : e.target),
      el("td.hint", e.detail))));
    next = r.next; more.hidden = !next;
  };
  more.addEventListener("click", load);
  clear(body, el("p.hint", "Every look at someone's account and every change made here, newest first."),
    el("div.st-tablewrap", el("table.st-table", el("thead", el("tr", el("th", "When"), el("th", "Who"), el("th", "What"), el("th", "About"), el("th", "Details"))), rows)), more);
  await load();
}
