// Church life: the sections of a church in Community, beyond its feed. Home (what's on), Feed,
// Prayer (the prayer wall), Events (RSVPs), Groups (small groups with their own feed), Plans
// (reading plans the church reads together, with a discussion each day), Sermons (with private
// notes) and Serve (sign-ups). A church's admins and moderators create and run each one from the
// same pages ("+ New …"); a group's leaders run their group.
import { el, clear, toast, icon } from "./util.js";
import { api } from "./account.js";
import { go } from "./main.js";
import { avatarStack } from "./avatar.js";
import * as data from "./data.js";

export const SECTIONS = [["home", "Home", "home"], ["prayer", "Prayer", "pray"], ["events", "Events", "calendar"], ["groups", "Groups", "people"],
  ["plans", "Reading", "plans"], ["sermons", "Sermons", "talks"], ["serve", "Serve", "serve"], ["schedule", "Schedule", "clock"], ["songs", "Set list", "music"], ["people", "People", "me"], ["checkin", "Kids", "smile"], ["give", "Give", "gift"], ["teams", "Teams", "shield"]];

const base = (c) => `/community?tab=church&church=${c.id}`;
const link = (c, view, extra = "") => `${base(c)}&view=${view}${extra}`;
const reload = () => go(location.pathname + location.search, { replace: true });
const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;

// ---------- dates ----------
export function whenText(iso, { end } = {}) {
  if (!iso) return "";
  const d = new Date(iso);
  const day = d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
  const time = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  let s = `${day}, ${time}`;
  if (end) {
    const e = new Date(end);
    s += e.toDateString() === d.toDateString() ? `–${e.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}` : ` – ${whenText(end)}`;
  }
  return s;
}
export function dateText(ymd) {
  if (!ymd) return "";
  return new Date(ymd + "T12:00:00").toLocaleDateString(undefined, { weekday: "short", month: "long", day: "numeric", year: "numeric" });
}
// <input type=datetime-local> value <-> ISO
const pad = (n) => String(n).padStart(2, "0");
export function localInput(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
const fromLocal = (v) => (v ? new Date(v).toISOString() : null);
const todayYMD = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

// A form from a list of fields: [{ k, label, type: text|textarea|datetime|date|number|check|select, value, options, hint }]
function form({ title, fields, submit = "Save", onSubmit, onCancel, extra }) {
  const inputs = {};
  const rows = fields.map((f) => {
    let input;
    if (f.type === "textarea") input = el("textarea", { rows: f.rows || 3, maxlength: f.max || 4000, placeholder: f.placeholder || "" }, f.value || "");
    else if (f.type === "check") input = el("input", { type: "checkbox", checked: !!f.value });
    else if (f.type === "select") input = el("select", f.options.map(([v, l]) => el("option", { value: v, selected: String(f.value ?? "") === String(v) }, l)));
    else input = el("input", { type: f.type === "datetime" ? "datetime-local" : f.type || "text", value: f.value ?? "", maxlength: f.max || 200,
      placeholder: f.placeholder || "", min: f.min, required: f.required });
    inputs[f.k] = input;
    if (f.type === "check") return el("label.cm-check", input, " ", f.label);
    return el("label.auth-field", el("span", f.label), input, f.hint ? el("span.hint", f.hint) : null);
  });
  const msg = el("p.auth-msg", { role: "status" });
  const btn = el("button.primary", { type: "submit" }, submit);
  const values = () => Object.fromEntries(fields.map((f) => {
    const i = inputs[f.k];
    if (f.type === "check") return [f.k, i.checked];
    if (f.type === "datetime") return [f.k, fromLocal(i.value)];
    if (f.type === "number") return [f.k, i.value === "" ? null : Number(i.value)];
    return [f.k, i.value];
  }));
  return el("section.panel.cl-form", title ? el("h2", title) : null,
    el("form.auth-form", { onsubmit: async (e) => {
      e.preventDefault(); btn.disabled = true; msg.className = "auth-msg"; msg.textContent = "";
      try { await onSubmit(values()); }
      catch (err) { msg.className = "auth-msg error"; msg.textContent = err.message; }
      btn.disabled = false;
    } }, rows, extra || null, el("div.cm-inline-form", btn, onCancel ? el("button", { type: "button", onclick: onCancel }, "Cancel") : null), msg));
}

// A "+ New …" button that opens a form in place.
function opener(label, make) {
  const box = el("div.cl-opener");
  const btn = el("button.cl-new", { type: "button", onclick: () => { btn.hidden = true; box.appendChild(make(() => { clear(box); btn.hidden = false; })); } }, "+ " + label);
  return el("div", btn, box);
}

const danger = (label, ask, fn) => el("button.linkbtn.cl-danger", { type: "button", onclick: async () => {
  if (!window.confirm(ask)) return;
  try { await fn(); } catch (err) { toast(err.message); }
} }, label);

const empty = (text) => el("section.panel.cm-empty", el("p", text));
const fail = (main, err) => main.appendChild(el("p.auth-msg.error", err.message));

// ---------- the section bar ----------
// The church's tabs, like a profile: the main five, and More for the rest (in a sheet).
const MAIN = ["home", "prayer", "events", "groups", "sermons"];
export function sectionNav(c, view) {
  if (view === "feed") view = "home";
  const by = Object.fromEntries(SECTIONS.map((x) => [x[0], x]));
  const tab = (k) => { const [, label, ic] = by[k]; return el("a.cl-tab", { href: k === "home" ? base(c) : link(c, k), "aria-current": k === view ? "page" : null }, icon(ic), el("span", label)); };
  // In one of More's sections, More shows that section's name (and still opens the rest).
  const inMore = !MAIN.includes(view) && by[view];
  const more = el("button.cl-tab.cl-more", { type: "button", "aria-haspopup": "dialog", "aria-current": inMore ? "page" : null, onclick: () => moreSheet(c, view) },
    icon(inMore ? by[view][2] : "grid"), el("span", inMore ? by[view][1] : "More"));
  return el("nav.cl-nav.cl-tabs", { "aria-label": `${c.name} sections` }, MAIN.map(tab), more);
}
async function moreSheet(c, view) {
  const { sheet } = await import("./everyday.js");
  const box = sheet(c.name);
  const rest = SECTIONS.filter(([k]) => !MAIN.includes(k) && k !== "feed");
  box.body.appendChild(el("div.cl-more-grid", rest.map(([k, label, ic]) => el("a.cl-more-tile", { href: link(c, k), "aria-current": k === view ? "page" : null, onclick: () => box.close() },
    el("span.cl-more-ic", icon(ic)), el("span", label))),
    // Church admins: a tour of the church's tools, any time.
    c.can_moderate ? el("button.cl-more-tile", { type: "button", onclick: async () => { box.close(); const T = await import("./tour.js"); T.start(T.churchTour(c.id)); } },
      el("span.cl-more-ic", icon("question")), el("span", "Tour")) : null));
}

export async function sectionView(main, c, view, q, helpers) {
  const C = `/v1/churches/${c.id}`;
  const item = q.get("item");
  try {
    if (view === "prayer") return await prayer(main, c, C, q);
    if (view === "events") return item ? await eventPage(main, c, C, item) : await eventList(main, c, C, q);
    if (view === "groups") return item ? await groupPage(main, c, C, item, helpers) : await groupList(main, c, C);
    if (view === "plans") return item ? (q.get("day") ? await planDay(main, c, C, item, q.get("day")) : await planPage(main, c, C, item)) : await planList(main, c, C);
    if (view === "sermons") return item ? await sermonPage(main, c, C, item) : await sermonList(main, c, C);
    if (view === "serve") return await serve(main, c, C, q);
    if (view === "teams") return await (await import("./churchteams.js")).teamsView(main, c, q, helpers);
    if (view === "schedule") return await (await import("./churchtools.js")).scheduleView(main, c, q);
    if (view === "people") return await (await import("./churchtools.js")).peopleView(main, c, q);
    if (view === "give") return await (await import("./churchtools.js")).giveView(main, c, q);
    if (view === "checkin") return await (await import("./churchtools.js")).checkinView(main, c, q);
    if (view === "songs") return await (await import("./churchtools.js")).songsView(main, c, q);
    if (view === "safety") return await (await import("./churchtools.js")).safetyView(main, c, q);
    return await home(main, c, C, helpers);
  } catch (err) { fail(main, err); }
}

// =====================================================================  home
async function home(main, c, C, helpers) {
  const d = await api(`${C}/home`);
  // Only what has something in it: what's coming up, today's reading, the latest sermon, where help is needed.
  const row = (href, ic, title, sub, badge) => el("a.cl-hi", { href }, el("span.cl-hi-ic", icon(ic)), el("span.cl-hi-text", el("strong", title), sub ? el("span", sub) : null), badge || null);
  const items = [
    ...d.events.map((e) => row(link(c, "events", `&item=${e.id}`), "calendar", e.title, [whenText(e.starts_at), e.place].filter(Boolean).join(" · "), e.mine === "yes" ? el("span.cl-badge", "Going") : null)),
    ...d.plans.map((p) => row(link(c, "plans", `&item=${p.id}&day=${p.day}`), "plans", p.reading, `${p.title} · day ${p.day} of ${p.of}`)),
    d.sermon ? row(link(c, "sermons", `&item=${d.sermon.id}`), "talks", d.sermon.title, ["Latest sermon", d.sermon.speaker].filter(Boolean).join(" · ")) : null,
    d.open_prayers ? row(link(c, "prayer"), "pray", `${plural(d.open_prayers, "prayer request")} to pray for`, "Prayer wall") : null,
    d.open_needs ? row(link(c, "serve"), "serve", `${plural(d.open_needs, "place")} where help is needed`, "Serve") : null,
  ].filter(Boolean);
  if (items.length) main.append(el("section.panel.cl-highlights", el("h2.cl-h", "Coming up"), el("div.cl-hi-list", items)));
  if (!helpers) return;
  main.appendChild(helpers.composer(() => go(base(c), { replace: true }), { collapsed: true, name: helpers.me.name, church: c }));
  await helpers.feed(main, "church", { church: c });
}

// =====================================================================  prayer wall
async function prayer(main, c, C, q) {
  const answered = q.get("show") === "answered";
  const d = await api(`${C}/prayers${answered ? "?status=answered" : ""}`);
  main.append(opener("Share a prayer request", (close) => form({ title: "Prayer request",
    fields: [{ k: "body", label: "What can your church pray about?", type: "textarea", max: 2000 },
      { k: "anonymous", label: "Don't show my name (your pastors still see it)", type: "check" },
      { k: "private", label: "Only for the pastors and church staff", type: "check" }],
    submit: "Share", onCancel: close,
    onSubmit: async (v) => { await api(`${C}/prayers`, { method: "POST", body: v }); toast(v.private ? "Shared with your pastors" : "Shared with your church"); reload(); } })));
  main.append(el("p.cl-toggle", el("a", { href: link(c, "prayer"), "aria-current": answered ? null : "page" }, "Praying for"), " · ",
    el("a", { href: link(c, "prayer", "&show=answered"), "aria-current": answered ? "page" : null }, "Answered")));
  if (!d.prayers.length) return main.append(empty(answered ? "No answered prayers yet." : "No requests right now. Share the first one."));
  main.append(el("div.cl-prayers", d.prayers.map((p) => prayerCard(c, C, p))));
}

function prayerCard(c, C, p) {
  const count = el("span", p.prayed ? ` (${p.prayed})` : "");
  const pray = el("button.cl-pray", { type: "button", "aria-pressed": String(p.i_prayed), onclick: async () => {
    try {
      const r = await api(`${C}/prayers/${p.id}/pray`, { method: "POST", body: { prayed: !p.i_prayed } });
      p.i_prayed = r.i_prayed; p.prayed = r.prayed;
      pray.setAttribute("aria-pressed", String(p.i_prayed)); label.textContent = p.i_prayed ? "🙏 I prayed" : "🙏 Pray"; count.textContent = p.prayed ? ` (${p.prayed})` : "";
      if (p.i_prayed) toast("Thank you for praying");
    } catch (err) { toast(err.message); }
  } });
  const label = el("span", p.i_prayed ? "🙏 I prayed" : "🙏 Pray");
  pray.append(label, count);
  const tools = el("div.cl-tools");
  if (p.mine) {
    const box = el("div");
    tools.append(
      p.status === "open" ? el("button.linkbtn", { type: "button", onclick: () => { clear(box, form({ fields: [{ k: "body", label: "Update", type: "textarea" }], submit: "Add update",
        onCancel: () => clear(box), onSubmit: async (v) => { await api(`${C}/prayers/${p.id}/update`, { method: "POST", body: v }); toast("Update added"); reload(); } })); } }, "Add an update") : null,
      p.status === "open" ? el("button.linkbtn", { type: "button", onclick: () => { clear(box, form({ fields: [{ k: "body", label: "How did God answer? (optional)", type: "textarea" }], submit: "Mark answered",
        onCancel: () => clear(box), onSubmit: async (v) => { await api(`${C}/prayers/${p.id}/update`, { method: "POST", body: { ...v, answered: true } }); toast("Praise God!"); reload(); } })); } }, "Answered!")
        : el("button.linkbtn", { type: "button", onclick: async () => { await api(`${C}/prayers/${p.id}/update`, { method: "POST", body: { reopen: true } }); reload(); } }, "Still praying"),
      box);
  }
  if (p.can_delete) tools.append(danger("Remove", "Remove this prayer request?", async () => { await api(`${C}/prayers/${p.id}`, { method: "DELETE" }); toast("Removed"); reload(); }));
  return el("article.panel.cl-prayer",
    el("div.cm-meta", p.by ? el("strong", p.by.name) : el("em", "Someone in your church"), " · ", new Date(p.created_at).toLocaleDateString(),
      p.private ? el("span.cl-badge", "Pastors only") : null, p.anonymous && p.by ? el("span.cl-badge", "Name hidden") : null),
    el("p.cl-body", p.body),
    p.updates.length ? el("ul.cl-updates", p.updates.map((u) => el("li", el("span.hint", new Date(u.at).toLocaleDateString(), ": "), u.body))) : null,
    p.status === "answered" ? el("p.cl-answer", el("strong", "Answered"), p.answer ? `: ${p.answer}` : "") : null,
    el("div.cl-row", p.status === "open" ? pray : el("span.hint", p.prayed ? `${plural(p.prayed, "person", "people")} prayed` : "")), tools);
}

// =====================================================================  events
function eventFields(e = {}, groups = [], teams = []) {
  const f = [{ k: "title", label: "What", value: e.title, required: true, max: 120 },
    { k: "starts_at", label: "Starts", type: "datetime", value: localInput(e.starts_at), required: true },
    { k: "ends_at", label: "Ends (optional)", type: "datetime", value: localInput(e.ends_at) },
    { k: "place", label: "Where", value: e.place },
    { k: "capacity", label: "Places (optional)", type: "number", value: e.capacity ?? "", hint: "Leave empty for no limit." },
    { k: "about", label: "Details (optional)", type: "textarea", value: e.about }];
  if (groups.length) f.push({ k: "group", label: "For", type: "select", value: e.group ? e.group.id : "", options: [["", "The whole church"], ...groups.map((g) => [g.id, g.name])] });
  if (teams.length && !e.id) f.push({ k: "team", label: "Added by", type: "select", value: "", options: [...(teams.staff ? [["", "The church"]] : []), ...teams.map((t) => [t.id, t.name])] });
  return f;
}
async function eventTeams(C) {
  try { return (await api(`${C}/teams`)).teams.filter((t) => t.my_role && t.can_events); } catch (e) { return []; }
}
async function leadGroups(C) {
  try { return (await api(`${C}/groups`)).groups.filter((g) => g.can_lead); } catch (e) { return []; }
}

async function eventList(main, c, C, q) {
  const past = q.get("show") === "past";
  const d = await api(`${C}/events${past ? "?past=1" : ""}`);
  const lead = await leadGroups(C);
  // Church teams you're on that may run events can add them for the whole church.
  const teams = await eventTeams(C); teams.staff = d.staff;
  if (d.staff || lead.length || teams.length) {
    main.append(opener("New event", (close) => form({ title: "New event", fields: eventFields({}, lead, teams), submit: "Add event", onCancel: close,
      onSubmit: async (v) => {
        if (!d.staff && !v.group && !v.team && !teams.length) v.group = lead[0].id;
        if (!d.staff && !v.group && !v.team && teams.length) v.team = teams[0].id;
        const r = await api(`${C}/events`, { method: "POST", body: { ...v, group: v.group || undefined, team: v.group ? undefined : (v.team || undefined) } });
        toast("Event added"); go(link(c, "events", `&item=${r.id}`));
      } })));
  }
  main.append(el("p.cl-toggle", el("a", { href: link(c, "events"), "aria-current": past ? null : "page" }, "Coming up"), " · ",
    el("a", { href: link(c, "events", "&show=past"), "aria-current": past ? "page" : null }, "Past")));
  if (!d.events.length) return main.append(empty(past ? "No past events." : "Nothing planned yet."));
  main.append(el("div.cl-events", d.events.map((e) => el("a.panel.cl-event", { href: link(c, "events", `&item=${e.id}`) },
    el("div.cl-date", el("span", new Date(e.starts_at).toLocaleDateString(undefined, { month: "short" })), el("strong", new Date(e.starts_at).getDate())),
    el("div", el("strong", e.title, e.cancelled ? " (cancelled)" : ""), el("p.hint", whenText(e.starts_at, { end: e.ends_at }), e.place ? ` · ${e.place}` : "", e.group ? ` · ${e.group.name}` : "", e.team ? ` · ${e.team.name}` : ""),
      el("p.hint", e.going ? `${e.going} going` : "", e.mine ? el("span.cl-badge", e.mine === "yes" ? "Going" : e.mine === "maybe" ? "Maybe" : "Not going") : null))))));
}

// "Are you coming?" as three big choices, your guests as a − n + stepper, and the faces of who's going.
function rsvpCard(e, send, getN, setN) {
  const pick = (a, ic, label) => el("button.rsvp-opt.rsvp-" + a, { type: "button", "aria-pressed": String(e.mine === a), onclick: () => send(a) },
    el("span.rsvp-ic", icon(ic)), el("span", label));
  const n = el("strong.rsvp-n", { "aria-live": "polite" }, String(getN()));
  const step = (d) => () => { const v = Math.max(0, Math.min(20, getN() + d)); if (v === getN()) return; setN(v); n.textContent = String(v); if (e.mine === "yes" || e.mine === "maybe") send(e.mine, true); };
  const going = e.people.filter((p) => p.answer === "yes");
  const status = e.mine === "yes" ? "You’re going" : e.mine === "maybe" ? "You might go" : e.mine === "no" ? "You can’t make it" : "Are you coming?";
  return el("div.rsvp", { role: "group", "aria-label": "Are you coming?" },
    el("p.rsvp-q", status),
    el("div.rsvp-opts", pick("yes", "check", "Going"), pick("maybe", "question", "Maybe"), pick("no", "close", "Can’t go")),
    e.mine === "no" ? null : el("div.rsvp-guests", el("span", icon("people"), " Bringing anyone?"),
      el("div.rsvp-step", el("button", { type: "button", "aria-label": "One fewer guest", onclick: step(-1) }, "−"), n,
        el("button", { type: "button", "aria-label": "One more guest", onclick: step(1) }, "+"))),
    going.length ? el("div.rsvp-who", avatarStack(going, { max: 7, go, onMore: () => { const d = document.querySelector(".cl-people"); if (d) { d.open = true; d.scrollIntoView({ behavior: "smooth", block: "center" }); } } }),
      el("span.hint", going.length === 1 ? `${going[0].name} is going` : `${going[0].name} and ${going.length - 1} more going`)) : null);
}

async function eventPage(main, c, C, id) {
  const e = await api(`${C}/events/${id}`);
  main.append(el("p", el("a", { href: link(c, "events") }, "← All events")));
  let guestN = Math.max(0, Math.min(20, e.my_guests || 0));
  const send = async (a, quiet) => {
    try { await api(`${C}/events/${e.id}/rsvp`, { method: "POST", body: { answer: a, guests: a === "no" ? 0 : guestN } });
      if (!quiet) toast(a === "yes" ? "See you there!" : a === "maybe" ? "We'll keep a seat warm" : "Thanks for letting them know"); reload(); }
    catch (err) { toast(err.message); }
  };
  const left = e.capacity ? Math.max(0, e.capacity - e.going) : null;
  main.append(el("section.panel.cl-event-page",
    el("h2", e.title, e.cancelled ? " (cancelled)" : ""),
    el("p", el("strong", whenText(e.starts_at, { end: e.ends_at }))),
    e.place ? el("p.cl-place", icon("pin"), " ", e.place) : null,
    e.group ? el("p.hint", "For ", el("a", { href: link(c, "groups", `&item=${e.group.id}`) }, e.group.name)) : null,
    e.about ? el("p.cl-body", e.about) : null,
    e.signup ? null : el("p.hint", `${e.going} going`, e.maybe ? ` · ${e.maybe} maybe` : "", left != null ? ` · ${plural(left, "place")} left` : ""),
    e.cancelled || e.signup ? null : rsvpCard(e, send, () => guestN, (n) => { guestN = n; }),
    e.people.length ? el("details.cl-people", el("summary", "Who's coming"), el("ul", e.people.map((p) => el("li", p.name, " ", el("span.hint", "@" + p.handle),
      p.answer === "maybe" ? " (maybe)" : "", p.guests ? ` +${p.guests}` : "")))) : null));
  // Sign-ups (registrations), and for the people running the event, setting them up.
  await (await import("./churchtools.js")).signupBlock(main, C, e);
  if (e.can_edit) {
    const box = el("div");
    main.append(el("section.panel.cl-staff", el("h2", "For the church staff"),
      el("div.cl-row", el("button", { type: "button", onclick: () => clear(box, form({ title: "Change event", fields: eventFields(e), onCancel: () => clear(box),
        onSubmit: async (v) => { await api(`${C}/events/${e.id}`, { method: "POST", body: v }); toast("Saved"); reload(); } })) }, "Edit"),
        el("button", { type: "button", onclick: async () => { await api(`${C}/events/${e.id}`, { method: "POST", body: { cancelled: !e.cancelled } }); toast(e.cancelled ? "Back on" : "Cancelled"); reload(); } }, e.cancelled ? "Un-cancel" : "Cancel event"),
        danger("Delete", "Delete this event and its RSVPs?", async () => { await api(`${C}/events/${e.id}`, { method: "DELETE" }); toast("Deleted"); go(link(c, "events")); })),
      box));
  }
}

// =====================================================================  small groups
function groupFields(g = {}, staff = false) {
  const f = [{ k: "name", label: "Name", value: g.name, required: true, max: 80 },
    { k: "meets", label: "When and where it meets", value: g.meets, placeholder: "Tuesdays 7pm, the Millers' house" },
    { k: "about", label: "About", type: "textarea", value: g.about },
    { k: "join_mode", label: "Joining", type: "select", value: g.join_mode || "open", options: [["open", "Anyone in the church can join"], ["request", "Leaders approve who joins"]] }];
  if (staff && !g.id) f.push({ k: "leader", label: "Leader's @handle (optional)", hint: "Leave empty to lead it yourself." });
  return f;
}

async function groupList(main, c, C) {
  const d = await api(`${C}/groups`);
  if (d.staff) main.append(opener("Start a group", (close) => form({ title: "New small group", fields: groupFields({}, true), submit: "Start group", onCancel: close,
    onSubmit: async (v) => { const r = await api(`${C}/groups`, { method: "POST", body: v }); toast("Group started"); go(link(c, "groups", `&item=${r.id}`)); } })));
  if (!d.groups.length) return main.append(empty(d.staff ? "No groups yet. Start the first one." : "Your church hasn't started any groups yet."));
  main.append(el("div.cl-groups", d.groups.map((g) => el("section.panel.cl-group",
    el("h2", el("a", { href: link(c, "groups", `&item=${g.id}`) }, g.name)),
    g.meets ? el("p.hint", g.meets) : null, g.about ? el("p", g.about) : null,
    el("div.cl-row", el("span.hint", plural(g.members, "member")), joinButton(C, g))))));
}

function joinButton(C, g) {
  if (g.my_status === "active") return el("span.cl-badge", g.my_role === "leader" ? "You lead this" : "You're in");
  if (g.my_status === "pending") return el("span.cl-badge", "Request sent");
  return el("button.small.primary", { type: "button", onclick: async () => {
    try { const r = await api(`${C}/groups/${g.id}/join`, { method: "POST", body: {} }); toast(r.status === "active" ? `Welcome to ${g.name}` : "Request sent to the leaders"); reload(); }
    catch (err) { toast(err.message); }
  } }, g.join_mode === "request" ? "Ask to join" : "Join");
}

async function groupPage(main, c, C, id, helpers) {
  const g = await api(`${C}/groups/${id}`);
  main.append(el("p", el("a", { href: link(c, "groups") }, "← All groups")));
  main.append(el("section.panel.cl-group-head", el("h2", g.name), g.meets ? el("p", "🗓 ", g.meets) : null, g.about ? el("p", g.about) : null,
    el("div.cl-row", el("span.hint", plural(g.members, "member")), joinButton(C, g),
      g.my_status ? el("button.linkbtn", { type: "button", onclick: async () => {
        if (!window.confirm(`Leave ${g.name}?`)) return;
        try { await api(`${C}/groups/${g.id}/leave`, { method: "POST", body: {} }); toast("You left the group"); reload(); } catch (err) { toast(err.message); }
      } }, "Leave") : null)));
  if (g.can_lead) {
    const lead = groupLeaders(c, C, g);
    main.append(lead);
    // Taking attendance at each meeting.
    lead.append(await (await import("./churchtools.js")).attendanceBox(C, g));
  }
  if (!g.can_see) return main.append(empty("Join the group to see what it's sharing."));
  main.appendChild(helpers.composer(reload, { collapsed: true, name: helpers.me.name, church: c, group: g }));
  await helpers.feed(main, "church", { church: c, group: g });
}

function groupLeaders(c, C, g) {
  const act = (handle, body, done) => async () => {
    try { await api(`${C}/groups/${g.id}/members`, { method: "POST", body: { handle, ...body } }); toast(done); reload(); } catch (err) { toast(err.message); }
  };
  const waiting = g.people.filter((p) => p.status === "pending"), active = g.people.filter((p) => p.status === "active");
  const h = el("input", { type: "text", placeholder: "@handle", "aria-label": "@handle to add", autocapitalize: "none" });
  const box = el("div");
  return el("details.panel.cl-staff", el("summary", el("strong", "Leading this group"), waiting.length ? ` · ${waiting.length} waiting` : ""),
    waiting.length ? el("div", el("h3", "Waiting to join"), waiting.map((p) => el("div.cm-person", el("strong", p.name), " ", el("span.cm-handle", "@" + p.handle),
      el("div.cm-person-actions", el("button.small.primary", { type: "button", onclick: act(p.handle, { action: "approve" }, "Approved") }, "Approve"),
        el("button.small", { type: "button", onclick: act(p.handle, { action: "decline" }, "Declined") }, "Decline"))))) : null,
    el("h3", "Members"), active.map((p) => el("div.cm-person", el("strong", p.name), " ", el("span.cm-handle", "@" + p.handle),
      el("div.cm-person-actions",
        el("button.linkbtn", { type: "button", onclick: act(p.handle, { action: "role", role: p.role === "leader" ? "member" : "leader" }, "Changed") }, p.role === "leader" ? "Leader ✓" : "Make leader"),
        el("button.linkbtn", { type: "button", onclick: act(p.handle, { action: "remove" }, "Removed") }, "Remove")))),
    el("form.cm-inline-form", { onsubmit: (e) => { e.preventDefault(); act(h.value, { action: "add" }, "Added")(); } }, h, el("button", { type: "submit" }, "Add to group")),
    el("div.cl-row", el("button", { type: "button", onclick: () => clear(box, form({ title: "Change group", fields: groupFields(g), onCancel: () => clear(box),
      onSubmit: async (v) => { await api(`${C}/groups/${g.id}`, { method: "POST", body: v }); toast("Saved"); reload(); } })) }, "Edit group"),
      el("a.btn", { href: link(c, "events") }, "Add a group event"), el("a.btn", { href: link(c, "plans") }, "Add a group reading plan")), box);
}

// =====================================================================  reading plans
async function planList(main, c, C) {
  const d = await api(`${C}/plans`);
  const lead = await leadGroups(C);
  if (d.staff || lead.length) {
    const f = [{ k: "title", label: "Name", required: true, placeholder: "The Gospel of John in 21 days" },
      { k: "starts_on", label: "Day 1 is", type: "date", value: todayYMD(), required: true },
      { k: "readings", label: "Readings, one a day", type: "textarea", rows: 8, max: 20000, placeholder: "John 1\nJohn 2 — the wedding at Cana\nJohn 3:1-21",
        hint: "One reading a line. Add a note after a dash." },
      { k: "about", label: "About (optional)", type: "textarea" }];
    if (lead.length) f.push({ k: "group", label: "For", type: "select", value: "", options: [...(d.staff ? [["", "The whole church"]] : []), ...lead.map((g) => [g.id, g.name])] });
    main.append(opener("New reading plan", (close) => form({ title: "New reading plan", fields: f, submit: "Start plan", onCancel: close,
      onSubmit: async (v) => { const r = await api(`${C}/plans`, { method: "POST", body: { ...v, group: v.group || undefined } }); toast(`Plan added: ${plural(r.length, "day")}`); go(link(c, "plans", `&item=${r.id}`)); } })));
  }
  if (!d.plans.length) return main.append(empty("No reading plans yet."));
  main.append(el("div.cl-plans", d.plans.map((p) => {
    const state = p.today < 1 ? `Starts ${dateText(p.starts_on)}` : p.today > p.length ? "Finished" : `Day ${p.today} of ${p.length}`;
    return el("a.panel.cl-plan", { href: link(c, "plans", `&item=${p.id}`) }, el("strong", p.title),
      el("p.hint", state, p.group ? ` · ${p.group.name}` : "", ` · you've read ${p.done} of ${p.length}`, p.readers ? ` · ${plural(p.readers, "reader")}` : ""),
      el("div.cl-progress", { role: "img", "aria-label": `${p.done} of ${p.length} read` }, el("span", { style: null, dataset: { w: Math.round((100 * p.done) / Math.max(1, p.length)) } })));
  })));
  for (const s of main.querySelectorAll(".cl-progress span")) s.style.width = s.dataset.w + "%";
}

async function planPage(main, c, C, id) {
  const p = await api(`${C}/plans/${id}`);
  main.append(el("p", el("a", { href: link(c, "plans") }, "← All reading plans")));
  main.append(el("section.panel", el("h2", p.title), p.about ? el("p", p.about) : null,
    el("p.hint", `Started ${dateText(p.starts_on)}`, p.group ? ` · ${p.group.name}` : "", ` · you've read ${p.done} of ${p.length}`)));
  const list = el("ol.cl-days");
  for (const dd of p.days) {
    const box = el("input", { type: "checkbox", checked: dd.done, "aria-label": `Read day ${dd.day}`, onchange: async () => {
      try { await api(`${C}/plans/${p.id}/progress`, { method: "POST", body: { day: dd.day, done: box.checked } }); } catch (err) { toast(err.message); box.checked = !box.checked; }
    } });
    const read = `/read/${dd.b}/${dd.c}${dd.v ? `#v${dd.v}` : ""}`;
    list.append(el(dd.day === p.today ? "li.cl-day.is-today" : "li.cl-day", box,
      el("span.cl-day-n", `Day ${dd.day}`), el("a", { href: read }, dd.label), dd.note ? el("span.hint", ` — ${dd.note}`) : null,
      el("a.cl-day-talk", { href: link(c, "plans", `&item=${p.id}&day=${dd.day}`) }, dd.comments ? `💬 ${dd.comments}` : "Discuss")));
  }
  main.append(el("section.panel", list));
  if (p.can_edit) main.append(el("section.panel.cl-staff", el("h2", "For the church staff"),
    danger("Delete this plan", "Delete this reading plan, everyone's progress and its discussion?", async () => { await api(`${C}/plans/${p.id}`, { method: "DELETE" }); toast("Deleted"); go(link(c, "plans")); })));
  const today = list.querySelector(".is-today");
  if (today) today.scrollIntoView({ block: "center" });
}

async function planDay(main, c, C, id, n) {
  const [p, d] = await Promise.all([api(`${C}/plans/${id}`), api(`${C}/plans/${id}/days/${n}/comments`)]);
  const dd = p.days[Number(n) - 1];
  if (!dd) return main.append(empty("That day isn't in this plan."));
  main.append(el("p", el("a", { href: link(c, "plans", `&item=${p.id}`) }, `← ${p.title}`)));
  const box = el("input", { type: "checkbox", checked: dd.done, onchange: async () => {
    try { await api(`${C}/plans/${p.id}/progress`, { method: "POST", body: { day: dd.day, done: box.checked } }); toast(box.checked ? "Marked as read" : "Unmarked"); } catch (err) { toast(err.message); }
  } });
  main.append(el("section.panel", el("p.hint", `Day ${dd.day} of ${p.length}`), el("h2", dd.label), dd.note ? el("p", dd.note) : null,
    el("div.cl-row", el("a.btn.primary", { href: `/read/${dd.b}/${dd.c}${dd.v ? `#v${dd.v}` : ""}` }, "Read it"), el("label.cm-check", box, " I've read it")),
    dd.readers ? el("p.hint", `${plural(dd.readers, "person", "people")} read this`) : null));
  const text = el("textarea", { rows: 3, maxlength: 2000, placeholder: "What stood out to you?" , "aria-label": "Your thoughts" });
  main.append(el("section.panel", el("h2", "Discussion"),
    d.comments.length ? el("ul.cl-comments", d.comments.map((m) => el("li", el("strong", m.by.name), " ", el("span.hint", new Date(m.at).toLocaleDateString()),
      el("p", m.body), m.can_delete ? el("button.linkbtn", { type: "button", onclick: async () => { await api(`${C}/plans/${p.id}/comments/${m.id}`, { method: "DELETE" }); reload(); } }, "Delete") : null)))
      : el("p.hint", "Nobody's shared yet. Be the first."),
    el("form.cl-reply", { onsubmit: async (e) => {
      e.preventDefault();
      if (!text.value.trim()) return;
      try { await api(`${C}/plans/${p.id}/days/${dd.day}/comments`, { method: "POST", body: { body: text.value } }); reload(); } catch (err) { toast(err.message); }
    } }, text, el("button.primary", { type: "submit" }, "Share"))));
}

// =====================================================================  sermons
function sermonFields(s = {}) {
  return [{ k: "title", label: "Title", value: s.title, required: true, max: 160 },
    { k: "speaker", label: "Preacher", value: s.speaker },
    { k: "preached_on", label: "Date", type: "date", value: s.preached_on || todayYMD() },
    { k: "passages", label: "Passages", value: s.passages, placeholder: "John 3:1-21; Romans 5" },
    { k: "video", label: "YouTube link (optional)", value: s.video ? `https://www.youtube.com/watch?v=${s.video}` : "" },
    { k: "summary", label: "Summary", type: "textarea", value: s.summary },
    { k: "outline", label: "Outline: one point a line", type: "textarea", rows: 6, max: 8000, value: s.outline }];
}

async function sermonList(main, c, C) {
  const d = await api(`${C}/sermons`);
  // Sunday mode: this week's sermon with the passages open and a place for notes, on one calm screen.
  main.append(el("a.panel.cl-sunday-go", { href: `/sunday?church=${c.id}` }, el("span.acct-badge", icon("church")),
    el("span", el("strong", "Sunday mode"), el("span.hint", "This week’s sermon, the passages to follow along, and your notes")), icon("chev")));
  if (d.staff) main.append(opener("Add a sermon", (close) => form({ title: "Add a sermon", fields: sermonFields(), submit: "Add sermon", onCancel: close,
    onSubmit: async (v) => { const r = await api(`${C}/sermons`, { method: "POST", body: v }); toast("Sermon added"); go(link(c, "sermons", `&item=${r.id}`)); } })));
  if (!d.sermons.length) return main.append(empty("No sermons yet."));
  main.append(el("div.cl-sermons", d.sermons.map((s) => el("a.panel.cl-sermon", { href: link(c, "sermons", `&item=${s.id}`) },
    el("strong", s.title), el("p.hint", [s.speaker, dateText(s.preached_on), s.passages].filter(Boolean).join(" · ")),
    s.has_notes ? el("span.cl-badge", "Your notes") : null, s.video ? el("span.cl-badge", "Video") : null))));
}

// "John 3:1-21" -> a link into the reader (plain text if it can't be read as a reference).
function passageLink(ref) {
  let r = null;
  try { r = data.meta() ? data.parseReference(ref) : null; } catch (e) { r = null; }
  return r ? el("a", { href: `/read/${r.book}/${r.chapter}${r.verse ? `#v${r.verse}` : ""}` }, ref) : el("span", ref);
}

async function sermonPage(main, c, C, id) {
  if (!data.meta()) { try { await data.loadMeta(); } catch (e) { /* links stay plain text */ } }
  const s = await api(`${C}/sermons/${id}`);
  main.append(el("p", el("a", { href: link(c, "sermons") }, "← All sermons")));
  const points = s.outline.split("\n").map((x) => x.trim()).filter(Boolean);
  main.append(el("section.panel.cl-sermon-page", el("h2", s.title),
    el("p.hint", [s.speaker, dateText(s.preached_on)].filter(Boolean).join(" · ")),
    s.passages ? el("p", "📖 ", s.passages.split(/;\s*/).map((ref, i) => [i ? "; " : "", passageLink(ref)])) : null,
    s.video ? el("div.cl-video", el("iframe", { src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(s.video)}?rel=0&modestbranding=1`, title: s.title,
      allow: "encrypted-media; picture-in-picture; fullscreen", loading: "lazy", referrerpolicy: "strict-origin-when-cross-origin" })) : null,
    s.summary ? el("p.cl-body", s.summary) : null,
    points.length ? el("ol.cl-outline", points.map((x) => el("li", x))) : null));
  const notes = el("textarea", { rows: 8, maxlength: 20000, placeholder: "Your notes: only you can see them.", "aria-label": "Your sermon notes" }, s.notes);
  const state = el("span.hint", { role: "status" }, s.notes_at ? `Saved ${new Date(s.notes_at).toLocaleString()}` : "");
  let t = null;
  const save = async () => {
    try { const r = await api(`${C}/sermons/${s.id}/notes`, { method: "POST", body: { body: notes.value } }); state.textContent = r.notes_at ? "Saved" : "Notes cleared"; }
    catch (err) { state.textContent = err.message; }
  };
  notes.addEventListener("input", () => { state.textContent = "…"; clearTimeout(t); t = setTimeout(save, 1200); });
  main.append(el("section.panel", el("h2", "My notes"), notes, el("div.cl-row", el("button", { type: "button", onclick: save }, "Save"), state)));
  if (s.can_edit) {
    const box = el("div");
    main.append(el("section.panel.cl-staff", el("h2", "For the church staff"),
      el("div.cl-row", el("button", { type: "button", onclick: () => clear(box, form({ title: "Change sermon", fields: sermonFields(s), onCancel: () => clear(box),
        onSubmit: async (v) => { await api(`${C}/sermons/${s.id}`, { method: "POST", body: v }); toast("Saved"); reload(); } })) }, "Edit"),
        danger("Delete", "Delete this sermon? Members' notes on it go too.", async () => { await api(`${C}/sermons/${s.id}`, { method: "DELETE" }); toast("Deleted"); go(link(c, "sermons")); })), box));
  }
}

// =====================================================================  serving
function needFields(n = {}) {
  return [{ k: "title", label: "What help is needed", value: n.title, required: true, max: 120, placeholder: "Greeters for Sunday" },
    { k: "when_at", label: "When (optional)", type: "datetime", value: localInput(n.when_at), hint: "Leave empty for something ongoing." },
    { k: "slots", label: "How many people", type: "number", value: n.slots || 1, min: 1 },
    { k: "about", label: "Details (optional)", type: "textarea", value: n.about }];
}

async function serve(main, c, C, q) {
  const showAll = q.get("show") === "all";
  const d = await api(`${C}/serve${showAll ? "?all=1" : ""}`);
  if (d.staff) {
    main.append(opener("Ask for help", (close) => form({ title: "A place to serve", fields: needFields(), submit: "Post it", onCancel: close,
      onSubmit: async (v) => { await api(`${C}/serve`, { method: "POST", body: v }); toast("Posted"); reload(); } })));
    main.append(el("p.cl-toggle", el("a", { href: link(c, "serve"), "aria-current": showAll ? null : "page" }, "Open"), " · ",
      el("a", { href: link(c, "serve", "&show=all"), "aria-current": showAll ? "page" : null }, "Everything, with who signed up")));
  }
  if (!d.needs.length) return main.append(empty("Nothing needs help right now. Thank you for asking!"));
  main.append(el("div.cl-needs", d.needs.map((n) => {
    const left = Math.max(0, n.slots - n.taken);
    const act = (path, msg) => async () => { try { await api(`${C}/serve/${n.id}/${path}`, { method: "POST", body: {} }); toast(msg); reload(); } catch (err) { toast(err.message); } };
    const box = el("div");
    return el("section.panel.cl-need", el("h2", n.title), n.when_at ? el("p", el("strong", whenText(n.when_at))) : el("p.hint", "Ongoing"),
      n.about ? el("p", n.about) : null,
      el("div.cl-row", el("span.hint", n.closed ? "Closed" : left ? `${plural(left, "spot")} open of ${n.slots}` : "Filled"),
        n.mine ? [el("span.cl-badge", "You're signed up"), el("button.linkbtn", { type: "button", onclick: act("withdraw", "Taken off the list") }, "I can't now")]
          : !n.closed && left ? el("button.primary.small", { type: "button", onclick: act("signup", "Thank you for serving!") }, "I can help") : null),
      n.people ? el("p.hint", n.people.length ? "Signed up: " + n.people.map((p) => p.name + (p.note ? ` (${p.note})` : "")).join(", ") : "Nobody yet.") : null,
      d.staff ? el("div.cl-row", el("button.linkbtn", { type: "button", onclick: () => clear(box, form({ fields: needFields(n), onCancel: () => clear(box),
        onSubmit: async (v) => { await api(`${C}/serve/${n.id}`, { method: "POST", body: v }); toast("Saved"); reload(); } })) }, "Edit"),
        el("button.linkbtn", { type: "button", onclick: async () => { await api(`${C}/serve/${n.id}`, { method: "POST", body: { closed: !n.closed } }); reload(); } }, n.closed ? "Reopen" : "Close"),
        danger("Delete", "Delete this and its sign-ups?", async () => { await api(`${C}/serve/${n.id}`, { method: "DELETE" }); toast("Deleted"); reload(); })) : null, box);
  })));
}
