// Church spaces in Community: the Church tab (join with a code, switch between your churches, the
// church's own feed) and, for a church's admins and moderators, its settings and members.
// Each church decides how people join and whether members may share a church post with everyone.
import { el, clear, toast, icon } from "./util.js";
import { api } from "./account.js";
import { go } from "./main.js";
import { sectionNav, sectionView } from "./churchlife.js";

const LAST = "nbr.church";
const remember = (id) => { try { localStorage.setItem(LAST, String(id)); } catch (e) { /* private mode */ } };
const recall = () => { try { return Number(localStorage.getItem(LAST)) || 0; } catch (e) { return 0; } };
const joinLink = (c) => `${location.origin}/community?tab=church&join=${c.code}`;

// helpers = { feed(main, scope, extra), composer(done, preset), me }
export async function churchTab(main, q, helpers) {
  let d;
  try { d = await api("/v1/churches"); } catch (err) { main.appendChild(el("p.auth-msg.error", err.message)); return; }
  const code = (q.get("join") || "").toUpperCase();
  if (code) return joinCard(main, d, code);
  // Administrators can manage any church from the admin hub, even one they don't belong to.
  const asked = Number(q.get("church"));
  if (q.get("manage") && d.can_create && asked && !d.churches.some((c) => c.id === asked && c.status === "active")) return manage(main, { id: asked });
  const active = d.churches.filter((c) => c.status === "active");
  if (!active.length) return startCard(main, d);
  const want = Number(q.get("church")) || recall();
  const c = active.find((x) => x.id === want) || active[0];
  remember(c.id);
  if (q.get("manage") && (c.can_moderate)) return manage(main, c);

  const waiting = d.churches.filter((x) => x.status === "pending");
  const L = c.listing || {};
  // Like a profile: a cover, the church's mark, its name (tap to switch churches), a short line about it,
  // when and where it meets, and two buttons.
  const initials = c.name.replace(/\b(the|of|and)\b/gi, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");
  const nameEl = true
    ? el("button.ch-switch", { type: "button", "aria-label": `${c.name}. ${active.length > 1 ? "Switch church" : "Your churches"}`, onclick: () => switchSheet(active, c, waiting) }, el("h1", c.name), icon("chev"))
    : el("h1", c.name);
  const meta = [L.denomination, `${c.members} member${c.members === 1 ? "" : "s"}`].filter(Boolean).join(" · ");
  const maps = L.address ? `https://maps.google.com/?q=${encodeURIComponent(L.address)}` : null;
  main.append(el("section.ch-head",
    el("div.ch-cover", { "data-photo": "church" }),
    el("div.ch-id",
      el("span.ch-mark", { "aria-hidden": "true" }, initials || icon("church")),
      el("div.ch-actions",
        el("button.pf-btn", { type: "button", onclick: () => invite(c) }, icon("send"), "Invite"),
        c.can_moderate ? el("a.pf-btn", { href: `/community?tab=church&church=${c.id}&manage=1` }, icon("gear"), c.waiting ? `Manage · ${c.waiting}` : "Manage") : null)),
    el("div.ch-names", nameEl, el("p.ch-meta", meta)),
    c.about ? el("p.ch-about", c.about) : null,
    L.service_times || L.address ? el("div.ch-facts",
      L.service_times ? el("span", icon("clock"), L.service_times) : null,
      L.address ? el("a", { href: maps, target: "_blank", rel: "noopener" }, icon("pin"), L.address) : null) : null));
  // The church's sections: Home (with its posts), Prayer, Events, Groups, Sermons, and More.
  const view = q.get("view") || "home";
  main.append(sectionNav(c, view));
  // Church admins: offer the tour of the church's tools once.
  if (c.can_moderate) import("./tour.js").then((T) => T.offer(T.churchTour(c.id), { title: "Your church's tools", text: "A quick tour of what you can do here: events and sign-ups, serving, people, kids check-in, giving and teams." })).catch(() => {});
  return sectionView(main, c, view === "feed" ? "home" : view, q, helpers);
}

// Invite: the phone's share sheet with the church's link, or copy it.
async function invite(c) {
  const url = joinLink(c);
  if (navigator.share) { try { await navigator.share({ title: c.name, text: `Join ${c.name} on Gather Bible`, url }); return; } catch (e) { if (e && e.name === "AbortError") return; } }
  copy(url, "Invite link copied");
}

// Switch between your churches, or join another.
async function switchSheet(active, c, waiting) {
  const { sheet } = await import("./everyday.js");
  const box = sheet("Your churches");
  box.body.append(...[el("div.ch-list", active.map((x) => el("a.ch-row", { href: `/community?tab=church&church=${x.id}`, "aria-current": x.id === c.id ? "page" : null, onclick: () => box.close() },
    el("span.ch-mark.small", { "aria-hidden": "true" }, x.name.replace(/\b(the|of|and)\b/gi, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("")),
    el("span", el("strong", x.name), el("span.hint", `${x.members} member${x.members === 1 ? "" : "s"}`)), x.id === c.id ? icon("check") : null))),
    waiting.length ? el("p.hint", "Waiting for approval: ", waiting.map((w) => w.name).join(", ")) : null].filter(Boolean));
  box.foot.appendChild(el("a.btn", { href: "/community?tab=church&join=new", onclick: () => box.close() }, icon("plus"), " Join another church"));
}

function copy(text, msg) {
  if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => toast(msg), () => window.prompt("Copy this:", text));
  else window.prompt("Copy this:", text);
}

// No church yet: join with a code (and, for administrators, add a church).
function startCard(main, d) {
  main.append(joinForm(""), d.can_create ? createForm() : null);
}

function joinForm(preset) {
  const input = el("input", { type: "text", maxlength: 20, autocapitalize: "characters", spellcheck: "false", placeholder: "Church code", value: preset,
    "aria-label": "Church code", oninput: () => { input.value = input.value.toUpperCase().replace(/[^A-Z0-9]/g, ""); } });
  const msg = el("p.auth-msg", { role: "status" });
  return el("section.panel.cm-church-join",
    el("h2", "Join your church"),
    el("p.hint", "Your church gives you a code or an invite link. You can belong to more than one church."),
    el("p", el("a.btn", { href: "/churches" }, icon("pin"), " Find a church near you")),
    el("form.cm-inline-form", { onsubmit: (e) => { e.preventDefault(); if (input.value) go(`/community?tab=church&join=${input.value}`); } },
      input, el("button.primary", { type: "submit" }, "Find church")), msg);
}

async function joinCard(main, d, code) {
  if (code === "NEW") return main.append(joinForm(""), d.can_create ? createForm() : null);
  let c;
  try { c = await api(`/v1/churches/lookup?code=${encodeURIComponent(code)}`); }
  catch (err) { main.append(el("p.auth-msg.error", err.message), joinForm(code)); return; }
  if (c.status === "active") return go(`/community?tab=church&church=${c.id}`, { replace: true });
  const msg = el("p.auth-msg", { role: "status" });
  const btn = el("button.primary", { type: "button", disabled: c.status === "pending", onclick: async () => {
    btn.disabled = true;
    try {
      const r = await api("/v1/churches/join", { method: "POST", body: { code } });
      if (r.status === "active") { toast(`Welcome to ${r.name}`); go(`/community?tab=church&church=${r.id}`, { replace: true }); }
      else { msg.className = "auth-msg"; msg.textContent = "Request sent. You'll be in once the church approves it."; }
    } catch (err) { msg.className = "auth-msg error"; msg.textContent = err.message; btn.disabled = false; }
  } }, c.status === "pending" ? "Request sent" : c.join_mode === "approval" ? "Ask to join" : "Join");
  main.append(el("section.panel.cm-church-join",
    el("h2", c.name),
    c.about ? el("p", c.about) : null,
    el("p.hint", `${c.members} member${c.members === 1 ? "" : "s"}`, c.join_mode === "approval" ? " · The church approves new members" : ""),
    el("div.cm-inline-form", btn, el("a.btn", { href: "/community?tab=church" }, "Not now")), msg));
}

function createForm() {
  const name = el("input", { type: "text", maxlength: 80, placeholder: "Church name", "aria-label": "Church name" });
  const code = el("input", { type: "text", maxlength: 20, placeholder: "Join code (optional)", "aria-label": "Join code",
    oninput: () => { code.value = code.value.toUpperCase().replace(/[^A-Z0-9]/g, ""); } });
  const msg = el("p.auth-msg", { role: "status" });
  return el("section.panel",
    el("h2", "Add a church"),
    el("p.hint", "Administrators only. You become its first admin and can add the church's own admins from Manage."),
    el("form.cm-inline-form", { onsubmit: async (e) => {
      e.preventDefault(); msg.textContent = "";
      try {
        const c = await api("/v1/churches", { method: "POST", body: { name: name.value, code: code.value || undefined } });
        toast(`${c.name} added`); go(`/community?tab=church&church=${c.id}&manage=1`);
      } catch (err) { msg.className = "auth-msg error"; msg.textContent = err.message; }
    } }, name, code, el("button.primary", { type: "submit" }, "Add church")), msg);
}

// ---------- settings and members (admins and moderators) ----------
async function manage(main, c) {
  let d;
  try { d = await api(`/v1/churches/${c.id}/members`); } catch (err) { main.appendChild(el("p.auth-msg.error", err.message)); return; }
  const ch = d.church, admin = d.can_manage;
  const back = el("p", el("a", { href: `/community?tab=church&church=${c.id}` }, `← Back to ${ch.name}`));
  const sections = [back];
  // A page set up ahead of time: hand it over to the church's pastor with a one-time code.
  if (ch.unclaimed) sections.push(el("section.panel.cc-handover",
    el("h2", "Waiting for its church"),
    el("p.hint", "Gather Bible set this page up from the map. Show the church's pastor a one-time code: they scan it, sign in, and become its admin."),
    el("button.primary", { type: "button", onclick: () => import("./churchclaim.js").then((m) => m.handOver(ch)) }, icon("qr"), " Hand over this page")));
  if (admin) sections.push(settingsForm(ch));
  else sections.push(el("section.panel", el("h2", ch.name), el("p.hint", "Join code: ", el("strong", ch.code), " · ",
    el("button.linkbtn", { type: "button", onclick: () => copy(joinLink(ch), "Invite link copied") }, "Copy invite link"))));
  const act = (h, body, done) => async () => {
    try { await api(`/v1/churches/${c.id}/members`, { method: "POST", body: { handle: h, ...body } }); toast(done); go(location.pathname + location.search, { replace: true }); }
    catch (err) { toast(err.message); }
  };
  const waiting = d.members.filter((m) => m.status === "pending");
  if (waiting.length) sections.push(el("section.panel", el("h2", `Waiting to join (${waiting.length})`),
    waiting.map((m) => row(m, [el("button.primary.small", { type: "button", onclick: act(m.handle, { action: "approve" }, `${m.name} approved`) }, "Approve"),
      el("button.small", { type: "button", onclick: act(m.handle, { action: "decline" }, "Declined") }, "Decline")]))));
  const active = d.members.filter((m) => m.status === "active");
  sections.push(el("section.panel", el("h2", `Members (${active.length})`),
    active.map((m) => {
      const tools = [];
      if (admin) {
        const sel = el("select.small", { "aria-label": `Role for ${m.name}`, onchange: () => act(m.handle, { action: "role", role: sel.value }, "Role changed")() },
          [["member", "Member"], ["moderator", "Moderator"], ["admin", "Admin"]].map(([v, l]) => el("option", { value: v, selected: m.role === v }, l)));
        tools.push(sel);
      } else if (m.role !== "member") tools.push(el("span.cm-role", m.role === "admin" ? "Admin" : "Moderator"));
      if (admin || m.role === "member") tools.push(el("button.linkbtn", { type: "button", onclick: () => {
        if (window.confirm(`Remove ${m.name} from ${ch.name}?`)) act(m.handle, { action: "remove" }, "Removed")();
      } }, "Remove"));
      return row(m, tools);
    }),
    admin ? addPerson(c.id) : null));
  main.append(...sections);
}

function row(m, tools) {
  return el("div.cm-person", el("span.acct-badge", (m.name || "?").trim()[0].toUpperCase()),
    el("div.cm-person-main", el("strong", m.name), " ", el("span.cm-handle", "@" + m.handle)), el("div.cm-person-actions", tools));
}

function addPerson(id) {
  const h = el("input", { type: "text", placeholder: "@handle", "aria-label": "@handle to add", autocapitalize: "none" });
  const role = el("select", { "aria-label": "Role" }, el("option", { value: "member" }, "Member"), el("option", { value: "moderator" }, "Moderator"), el("option", { value: "admin" }, "Admin"));
  return el("form.cm-inline-form.cm-add-person", { onsubmit: async (e) => {
    e.preventDefault();
    try { await api(`/v1/churches/${id}/members`, { method: "POST", body: { handle: h.value, action: "add", role: role.value } }); toast("Added"); go(location.pathname + location.search, { replace: true }); }
    catch (err) { toast(err.message); }
  } }, h, role, el("button", { type: "submit" }, "Add"));
}

function settingsForm(ch) {
  const name = el("input", { type: "text", maxlength: 80, value: ch.name });
  const about = el("textarea", { rows: 2, maxlength: 500 }, ch.about || "");
  const code = el("input", { type: "text", maxlength: 20, value: ch.code, oninput: () => { code.value = code.value.toUpperCase().replace(/[^A-Z0-9]/g, ""); } });
  const approval = el("input", { type: "checkbox", checked: ch.join_mode === "approval" });
  const share = el("input", { type: "checkbox", checked: ch.share_out });
  const L = ch.listing || {};
  const listed = el("input", { type: "checkbox", checked: !!L.listed });
  const address = el("input", { type: "text", maxlength: 200, value: L.address || "", placeholder: "Street, town, state and zip", autocomplete: "street-address" });
  const times = el("input", { type: "text", maxlength: 300, value: L.service_times || "", placeholder: "e.g. Sundays 9:00 and 11:00 am" });
  const site = el("input", { type: "url", maxlength: 300, value: L.website || "", placeholder: "yourchurch.org" });
  const phone = el("input", { type: "tel", maxlength: 40, value: L.phone || "" });
  const denom = el("input", { type: "text", maxlength: 60, value: L.denomination || "", placeholder: "e.g. Baptist, non-denominational" });
  const msg = el("p.auth-msg", { role: "status" });
  return el("section.panel",
    el("h2", "Church settings"),
    el("form.auth-form", { onsubmit: async (e) => {
      e.preventDefault(); msg.className = "auth-msg"; msg.textContent = "Saving…";
      try {
        await api(`/v1/churches/${ch.id}/settings`, { method: "POST", body: { name: name.value, about: about.value, code: code.value,
          join_mode: approval.checked ? "approval" : "open", share_out: share.checked,
          listed: listed.checked, address: address.value, service_times: times.value, website: site.value, phone: phone.value, denomination: denom.value } });
        msg.textContent = "Saved"; toast("Settings saved");
      } catch (err) { msg.className = "auth-msg error"; msg.textContent = err.message; }
    } },
      el("label.auth-field", el("span", "Name"), name),
      el("label.auth-field", el("span", "About (optional)"), about),
      el("label.auth-field", el("span", "Join code"), code, el("span.hint", "People type this code, or use your invite link: ",
        el("button.linkbtn", { type: "button", onclick: () => copy(joinLink({ code: code.value }), "Invite link copied") }, "Copy invite link"))),
      el("label.cm-check", approval, " Approve new members before they join"),
      el("label.cm-check", share, " Let members also share a church post with everyone"),
      el("fieldset.cm-listing", el("legend", "Find a church"),
        el("label.cm-check", listed, " List our church in Find a church, so people nearby can find and join it"),
        el("label.auth-field", el("span", "Address"), address, el("span.hint", "Used to show your church to people nearby.")),
        el("label.auth-field", el("span", "Service times"), times),
        el("label.auth-field", el("span", "Website"), site),
        el("label.auth-field", el("span", "Phone"), phone),
        el("label.auth-field", el("span", "Denomination (optional)"), denom)),
      el("button.primary.auth-submit", { type: "submit" }, "Save"), msg));
}
