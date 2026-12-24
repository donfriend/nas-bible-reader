// Family link: parents connected to their teens (13 to 17). A parent invites; the teen says yes. The parent
// sees friends, churches and reading progress (never messages, notes, prayers or journal), and the teen's
// account is in teen mode: found and added only by people from their church or family, posts to friends.
import { el, clear, toast, icon } from "../util.js";
import { api } from "../account.js";
import { go } from "../main.js";
import * as data from "../data.js";
import { avatar } from "../avatar.js";
import * as plansLib from "../plans.js";

const SEES = ["Their friends (and you can remove one)", "Their churches", "Their devotional and reading-plan progress, and how often they read"];
const NOT = ["Their messages", "Their notes, highlights and prayer list", "What they write in devotionals"];
const TEEN_MODE = ["Only people from your church or family can find you, see your profile or add you as a friend", "Your posts go to your friends, not everyone",
  "Messages are with friends only (as for everyone)"];

const person = (p, extra) => el("div.fam-person", avatar(p), el("div.fam-who", el("strong", p.name), el("span.hint", "@" + p.handle)), extra || null);
const list = (items, cls) => el("ul." + cls, items.map((t) => el("li", t)));
const ago = (iso) => { if (!iso) return ""; const d = Math.round((Date.now() - Date.parse(iso)) / 864e5); return d <= 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`; };

export async function render(view, { q }, _id, alive) {
  const f = await api("/v1/family");
  if (!alive()) return {};
  const reload = () => go("/family", { replace: true });
  const parts = [el("header.fam-head", el("h1", icon("people"), " Family"),
    el("p.hint", "Link a parent and a teen (13 to 17) so the parent can see how they’re doing and the teen gets a safer account."))];

  // ---- teen: invites to answer
  for (const inv of f.invites) parts.push(el("section.panel.fam-invite",
    el("h2", `${inv.name} wants to link as your parent`), person(inv),
    el("div.fam-cols",
      el("div", el("h3", icon("check"), " They’ll see"), list(SEES.map((s) => s.replace(" (and you can remove one)", " (and can remove one)")), "fam-yes")),
      el("div", el("h3", icon("close"), " They won’t see"), list(NOT, "fam-no"))),
    el("h3", icon("shield"), " Your account goes into teen mode"), list(TEEN_MODE, "fam-yes"),
    el("p.hint", "Only say yes if this is your parent or guardian. The link ends by itself the year you turn 18."),
    el("div.fam-actions",
      el("button.primary", { type: "button", onclick: async () => { try { await api("/v1/family/respond", { method: "POST", body: { id: inv.id, accept: true } }); toast("Linked"); reload(); } catch (e) { toast(e.message); } } }, "Yes, link us"),
      el("button", { type: "button", onclick: async () => { try { await api("/v1/family/respond", { method: "POST", body: { id: inv.id, accept: false } }); toast("Declined"); reload(); } catch (e) { toast(e.message); } } }, "No"))));

  // ---- teen: who you're linked with
  if (f.parents.length) parts.push(el("section.panel.fam-teenmode",
    el("h2", icon("shield"), " Teen mode is on"),
    el("p", "Linked with ", f.parents.map((p, i) => [i ? " and " : "", el("strong", p.name)]), "."),
    list(TEEN_MODE, "fam-yes"),
    el("p.hint", `${f.parents.length > 1 ? "They" : f.parents[0].name} can see your friends, churches and reading progress, never your messages, notes, prayer list or what you write in devotionals. Only a parent can unlink, and it ends by itself the year you turn 18.`)));

  // ---- parent: your teens
  if (f.teens.length) {
    const box = el("section.fam-teens", el("h2", "Your teens"));
    for (const t of f.teens) {
      const body = el("div.fam-detail");
      const unlink = el("button.linkbtn", { type: "button", onclick: async () => {
        if (!confirm(t.status === "pending" ? `Cancel the invite to ${t.name}?` : `Unlink ${t.name}? Their account leaves teen mode.`)) return;
        try { await api(`/v1/family/${t.id}`, { method: "DELETE" }); toast(t.status === "pending" ? "Invite cancelled" : "Unlinked"); reload(); } catch (e) { toast(e.message); }
      } }, t.status === "pending" ? "Cancel invite" : "Unlink");
      const card = el("div.panel.fam-teen", person(t, el("span.fam-state", t.status === "pending" ? "Waiting for them to say yes" : t.status === "ended" ? "Turned 18: link ended" : el("span.cl-badge", "Linked"))), body, el("div.fam-foot", unlink));
      box.append(card);
      if (t.status === "active") teenDetail(body, t, reload);
    }
    parts.push(box);
  }

  // ---- parent: link a teen
  if (!f.parents.length && !f.invites.length) {
    const handle = el("input", { type: "text", maxlength: 21, placeholder: "@their handle", autocapitalize: "none", autocomplete: "off", "aria-label": "Your teen's @handle" });
    const y = new Date().getFullYear();
    const born = el("select", { "aria-label": "Year they were born" }, el("option", { value: "" }, "Year they were born"),
      Array.from({ length: 5 }, (_, i) => y - 17 + i).map((v) => el("option", { value: v }, String(v))));
    const msg = el("p.auth-msg", { role: "status" });
    const addCard = el("section.panel.fam-add", el("h2", icon("plus"), f.teens.length ? " Link another teen" : " Link your teen"),
      el("p.hint", "They’ll get an invite to accept. Ask them for their @handle (it’s on their profile)."),
      el("form.fam-form", { onsubmit: async (e) => {
        e.preventDefault(); msg.textContent = "";
        if (!born.value) { msg.className = "auth-msg error"; msg.textContent = "Pick the year they were born."; return; }
        try { const r = await api("/v1/family/invite", { method: "POST", body: { handle: handle.value.trim(), birth_year: +born.value } }); toast(`Invite sent to ${r.teen.name}`); reload(); }
        catch (err) { msg.className = "auth-msg error"; msg.textContent = err.message; }
      } }, handle, born, el("button.primary", { type: "submit" }, "Send invite"), msg),
      el("div.fam-cols",
        el("div", el("h3", icon("check"), " You’ll see"), list(SEES, "fam-yes")),
        el("div", el("h3", icon("close"), " You won’t see"), list(NOT, "fam-no"))),
      el("p.hint", "Their account goes into teen mode: only people from their church or family can find them or add them, and their posts go to friends only."));
    parts.push(f.teens.length ? el("details.fam-more", el("summary", icon("plus"), " Link another teen"), addCard) : addCard);
  }
  clear(view, el("section.fam", parts));
  return { title: "Family" };
}

async function teenDetail(body, t, reload) {
  clear(body, el("p.hint", "Loading…"));
  let d;
  try { d = await api(`/v1/family/teen/${t.handle}`); } catch (e) { clear(body, el("p.hint", e.message)); return; }
  let titles = {};
  try { titles = ((await data.json("devotionals/index.json")) || {}).meta || {}; } catch (e) { /* offline */ }
  try { await plansLib.load(); } catch (e) { /* offline */ }
  const stat = (n, label) => el("div.fam-stat", el("strong", String(n)), el("span", label));
  const friendRow = (p) => person(p, el("button.fam-remove", { type: "button", "aria-label": `Remove ${p.name} from ${t.name}’s friends`, title: "Remove friend", onclick: async () => {
    if (!confirm(`Remove ${p.name} from ${t.name}’s friends?`)) return;
    try { await api(`/v1/family/teen/${t.handle}/unfriend`, { method: "POST", body: { handle: p.handle } }); toast("Removed"); reload(); } catch (e) { toast(e.message); }
  } }, icon("close")));
  clear(body,
    el("div.fam-stats", stat(d.reading.last30, "days read this month"), stat(d.friends.length, d.friends.length === 1 ? "friend" : "friends"), stat(d.churches.length, d.churches.length === 1 ? "church" : "churches")),
    d.reading.last ? el("p.hint", `Last read ${ago(d.reading.last + "T12:00:00")}.`) : null,
    d.devotionals.length ? el("div.fam-block", el("h3", icon("lamp"), " Devotionals"),
      el("ul.fam-list", d.devotionals.slice(0, 8).map((x) => el("li", el("span", (titles[x.id] && titles[x.id].title) || x.id), el("span.hint", `${x.done} day${x.done === 1 ? "" : "s"} done${x.last ? ` · ${ago(x.last)}` : ""}`))))) : null,
    d.plans.length ? el("div.fam-block", el("h3", icon("read"), " Reading plans"),
      el("ul.fam-list", d.plans.map((x) => { const p = plansLib.plan(x.id); return el("li", el("span", p ? p.title || p.name || x.id : x.id), el("span.hint", `${x.days_done} day${x.days_done === 1 ? "" : "s"} done`)); }))) : null,
    d.churches.length ? el("div.fam-block", el("h3", icon("church"), " Churches"), el("ul.fam-list", d.churches.map((c) => el("li", c.name)))) : null,
    el("div.fam-block", el("h3", icon("people"), " Friends"),
      d.friends.length ? el("div.fam-friends", d.friends.map(friendRow)) : el("p.hint", "No friends yet."),
      d.requests.length ? el("details.fam-req", el("summary", `${d.requests.length} friend request${d.requests.length === 1 ? "" : "s"} waiting`),
        el("div.fam-friends", d.requests.map((p) => person(p, el("span.hint", p.sent ? `${t.name} asked` : "Wants to be friends"))))) : null));
}
