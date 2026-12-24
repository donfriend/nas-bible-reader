// Church tools on a church's pages: event sign-ups, serving schedules and run sheets, the
// directory, kids check-in and volunteer safety, giving, and the band's set list with its CCLI report.
import { el, clear, toast, icon } from "./util.js";
import { api } from "./account.js";
import { go } from "./main.js";

const reload = () => go(location.pathname + location.search, { replace: true });
const pad = (n) => String(n).padStart(2, "0");
const localInput = (iso) => { if (!iso) return ""; const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const whenShort = (iso) => new Date(iso).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

// =====================================================================  event sign-ups
// On an event's page: sign up (or change / cancel), and for its leaders, setting it up and the list.
export async function signupBlock(main, C, e) {
  let s;
  try { s = await api(`${C}/events/${e.id}/signup`); } catch (err) { return; }
  if (s.on) main.append(signupForm(C, e, s));
  if (s.can_lead) main.append(signupLeader(C, e, s));
}

function signupForm(C, e, s) {
  const mine = s.mine;
  const head = el("input", { type: "number", min: 1, max: 20, value: mine ? mine.headcount : 1, "aria-label": "How many are coming", class: "cl-guests" });
  const inputs = s.questions.map((q) => {
    const v = mine ? mine.answers[q.id] : undefined;
    let input;
    if (q.kind === "check") input = el("input", { type: "checkbox", checked: v ? true : null });
    else if (q.kind === "choice") input = el("select", { required: q.required || null }, el("option", { value: "" }, "Choose…"), q.options.map((o) => el("option", { value: o, selected: v === o || null }, o)));
    else input = el("input", { type: "text", maxlength: 500, value: v || "", required: q.required || null });
    input.dataset.q = q.id;
    return q.kind === "check" ? el("label.cm-check", input, " ", q.label) : el("label.auth-field", el("span", q.label, q.required ? " *" : ""), input);
  });
  const status = !mine ? null : mine.status === "confirmed" ? el("p.tl-status.ok", icon("check"), " You're signed up", s.mode === "family" ? ` · ${mine.headcount} coming` : "")
    : el("p.tl-status.wait", icon("clock"), ` You're on the waitlist (number ${mine.waitlist_place}). We'll let you know if a place opens.`);
  const left = s.capacity ? (s.left ? `${s.left} of ${s.capacity} places left` : "Full" + (s.waitlist ? ", join the waitlist" : "")) : `${s.taken} signed up`;
  const btn = el("button.primary", { type: "submit" }, mine ? "Update my sign-up" : s.capacity && !s.left && s.waitlist ? "Join the waitlist" : "Sign up");
  const form = el("form.auth-form", { onsubmit: async (ev) => {
    ev.preventDefault();
    const answers = {};
    for (const i of form.querySelectorAll("[data-q]")) answers[i.dataset.q] = i.type === "checkbox" ? i.checked : i.value;
    btn.disabled = true;
    try {
      const r = await api(`${C}/events/${e.id}/signup`, { method: "POST", body: { headcount: Number(head.value) || 1, answers } });
      toast(r.mine.status === "confirmed" ? "You're signed up!" : "You're on the waitlist"); reload();
    } catch (err) { toast(err.message); btn.disabled = false; }
  } }, s.mode === "family" ? el("label.auth-field", el("span", "How many are coming (with you)?"), head) : null, inputs, el("div.cm-inline-form", btn,
    mine ? el("button", { type: "button", onclick: async () => {
      if (!window.confirm("Cancel your sign-up?")) return;
      try { await api(`${C}/events/${e.id}/signup`, { method: "DELETE" }); toast("Sign-up cancelled"); reload(); } catch (err) { toast(err.message); }
    } }, "Cancel my sign-up") : null));
  return el("section.panel.tl-signup", { "aria-label": "Sign up" },
    el("h2", icon("check"), " Sign up"),
    el("p.hint", left, s.deadline ? ` · sign up by ${whenShort(s.deadline)}` : "", s.waiting ? ` · ${s.waiting} waiting` : ""),
    status, s.closed && !mine ? el("p", "Sign-ups are closed.") : s.closed ? null : form);
}

function signupLeader(C, e, s) {
  const box = el("div");
  const on = el("input", { type: "checkbox", checked: s.on || null });
  const mode = el("select", { "aria-label": "Who signs up" }, el("option", { value: "person", selected: s.mode === "person" || null }, "One person per sign-up"),
    el("option", { value: "family", selected: s.mode === "family" || null }, "A family or group, with how many are coming"));
  const cap = el("input", { type: "number", min: 1, value: s.capacity ?? "", placeholder: "No limit", "aria-label": "Places" });
  const wait = el("input", { type: "checkbox", checked: s.waitlist || null });
  const dead = el("input", { type: "datetime-local", value: localInput(s.deadline), "aria-label": "Sign up by" });
  const qs = el("div.tl-questions");
  const addQ = (q = { kind: "text", label: "", options: [], required: false }) => {
    const kind = el("select", { "aria-label": "Kind of question" }, [["text", "Short answer"], ["choice", "Choice"], ["check", "Tick box"]].map(([v, l]) => el("option", { value: v, selected: q.kind === v || null }, l)));
    const label = el("input", { type: "text", maxlength: 200, value: q.label, placeholder: "Question", "aria-label": "Question" });
    const opts = el("input", { type: "text", value: (q.options || []).join(", "), placeholder: "Choices, separated by commas", "aria-label": "Choices", hidden: q.kind !== "choice" || null });
    const req = el("input", { type: "checkbox", checked: q.required || null });
    kind.addEventListener("change", () => { opts.hidden = kind.value !== "choice"; });
    const row = el("div.tl-q", kind, label, opts, el("label.cm-check", req, " Required"),
      el("button.linkbtn", { type: "button", "aria-label": "Remove this question", onclick: () => row.remove() }, icon("trash")));
    row.read = () => ({ kind: kind.value, label: label.value, options: opts.value, required: req.checked });
    qs.append(row);
  };
  for (const q of s.questions) addQ(q);
  const save = async (ev) => {
    ev.preventDefault();
    try {
      await api(`${C}/events/${e.id}/signups`, { method: "POST", body: { on: on.checked, mode: mode.value, capacity: cap.value === "" ? null : Number(cap.value),
        waitlist: wait.checked, deadline: dead.value ? new Date(dead.value).toISOString() : null, questions: [...qs.children].map((r) => r.read()) } });
      toast("Sign-ups saved"); reload();
    } catch (err) { toast(err.message); }
  };
  const list = async () => {
    const d = await api(`${C}/events/${e.id}/signups`);
    const total = d.people.filter((p) => p.status === "confirmed").reduce((n, p) => n + p.headcount, 0);
    const csv = () => {
      const q = d.questions;
      const rows = [["Name", "Handle", "Status", "Coming", "Signed up", ...q.map((x) => x.label)],
        ...d.people.map((p) => [p.name, "@" + p.handle, p.status, p.headcount, new Date(p.signed_up).toLocaleString(), ...q.map((x) => (x.kind === "check" ? (p.answers[x.id] ? "Yes" : "") : p.answers[x.id] || ""))])];
      const text = rows.map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\r\n");
      const a = el("a", { href: URL.createObjectURL(new Blob(["\ufeff" + text], { type: "text/csv" })), download: `${e.title.replace(/[^\w ]+/g, "").trim() || "sign-ups"}.csv` });
      document.body.append(a); a.click(); a.remove();
    };
    clear(box, el("div.cl-row", el("strong", `${total} coming`), d.people.some((p) => p.status === "waitlist") ? el("span.hint", ` · ${d.people.filter((p) => p.status === "waitlist").length} waiting`) : null,
      el("button.small", { type: "button", onclick: csv }, icon("download"), " Spreadsheet")),
      d.people.length ? el("div.tl-table-wrap", el("table.tl-table", el("thead", el("tr", el("th", "Name"), el("th", "Coming"), d.questions.map((q) => el("th", q.label)))),
        el("tbody", d.people.map((p) => el("tr", el("td", p.name, " ", el("span.hint", "@" + p.handle), p.status === "waitlist" ? el("span.cl-badge", "Waiting") : null),
          el("td", String(p.headcount)), d.questions.map((q) => el("td", q.kind === "check" ? (p.answers[q.id] ? "✓" : "") : p.answers[q.id] || ""))))))) : el("p.hint", "Nobody yet."));
  };
  return el("details.panel.cl-staff.tl-lead", el("summary", el("strong", "Sign-ups"), s.on ? ` · ${s.taken} coming` : " · off"),
    el("form.auth-form", { onsubmit: save },
      el("label.cm-check", on, " Take sign-ups for this event"),
      el("label.auth-field", el("span", "Who signs up"), mode),
      el("label.auth-field", el("span", "Places (leave empty for no limit)"), cap),
      el("label.cm-check", wait, " Keep a waitlist when it's full"),
      el("label.auth-field", el("span", "Sign up by (optional)"), dead),
      el("h3", "Questions"), qs,
      el("button", { type: "button", onclick: () => addQ() }, icon("plus"), " Add a question"),
      el("div.cm-inline-form", el("button.primary", { type: "submit" }, "Save sign-ups"))),
    s.on ? el("div", el("h3", "Who's signed up"), el("button", { type: "button", onclick: () => list().catch((err) => toast(err.message)) }, "Show the list"), box) : null);
}

// =====================================================================  serving schedules
const base = (c) => `/community?tab=church&church=${c.id}`;
const sched = (c, extra = "") => `${base(c)}&view=schedule${extra}`;
const ymdLocal = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dayText = (ymd) => new Date(ymd + "T12:00:00").toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
const STATUS = { pending: ["Asked", "clock"], accepted: ["Serving", "check"], declined: ["Can't", "close"] };
const badge = (st) => el(`span.tl-badge.${st}`, icon(STATUS[st][1]), " ", STATUS[st][0]);

function answerButtons(C, sid, assignment, after) {
  const go2 = (answer) => async () => {
    let note = "";
    if (answer === "decline") { note = window.prompt("Want to say why? (optional)") ?? null; if (note === null) return; }
    try { await api(`${C}/services/${sid}/respond`, { method: "POST", body: { assignment, answer, note } }); toast(answer === "accept" ? "Thank you for serving!" : "Thanks for letting them know"); after(); }
    catch (err) { toast(err.message); }
  };
  return el("span.tl-answer", el("button.small.primary", { type: "button", onclick: go2("accept") }, icon("check"), " Accept"),
    el("button.small", { type: "button", onclick: go2("decline") }, "Decline"));
}

export async function scheduleView(main, c, q) {
  const C = `/v1/churches/${c.id}`;
  const item = q.get("item");
  if (item) return servicePage(main, c, C, item);
  const [d, me] = await Promise.all([api(`${C}/services${q.get("show") === "past" ? "?past=1" : ""}`), api(`${C}/services/mine`)]);
  // My schedule first: what I've been asked, what I've said yes to, and when I'm away.
  const asked = me.schedule.filter((x) => x.status === "pending");
  main.append(el("section.panel.tl-sec", el("h2", icon("calendar"), " My schedule"),
    me.schedule.length ? el("ul.tl-list", me.schedule.map((x) => el("li",
      el("a", { href: sched(c, `&item=${x.service.id}`) }, el("strong", x.service.title)), el("span.hint", ` · ${whenShort(x.service.starts_at)} · ${x.position} (${x.team})`), " ", badge(x.status),
      x.status === "pending" ? answerButtons(C, x.service.id, x.assignment, reload) : null))) : el("p.hint", "You're not scheduled to serve yet."),
    asked.length ? el("p.hint", `${asked.length} waiting for your answer.`) : null,
    awayBox(C, me)));
  if (d.can_plan) {
    const last = d.services[d.services.length - 1];
    const title = el("input", { type: "text", maxlength: 120, value: "Sunday Worship", "aria-label": "Service name", required: true });
    const at = el("input", { type: "datetime-local", required: true, "aria-label": "Date and time" });
    const copy = el("select", { "aria-label": "Start from" }, el("option", { value: "" }, "Start with an empty run sheet"),
      d.services.map((v) => el("option", { value: v.id, selected: v === last || null }, `Copy the run sheet from ${v.title}, ${whenShort(v.starts_at)}`)));
    main.append(el("details.panel.tl-sec", el("summary", el("strong", icon("plus"), " Plan a service")),
      el("form.auth-form", { onsubmit: async (e) => {
        e.preventDefault();
        try { const r = await api(`${C}/services`, { method: "POST", body: { title: title.value, starts_at: new Date(at.value).toISOString(), copy_from: copy.value || undefined } }); go(sched(c, `&item=${r.id}`)); }
        catch (err) { toast(err.message); }
      } }, el("label.auth-field", el("span", "Name"), title), el("label.auth-field", el("span", "When"), at), d.services.length ? el("label.auth-field", el("span", "Run sheet"), copy) : null,
        el("button.primary", { type: "submit" }, "Plan it"))));
  }
  main.append(el("p.cl-toggle", el("a", { href: sched(c), "aria-current": q.get("show") === "past" ? null : "page" }, "Coming up"), " · ",
    el("a", { href: sched(c, "&show=past"), "aria-current": q.get("show") === "past" ? "page" : null }, "Past")));
  main.append(d.services.length ? el("div.cl-events", d.services.map((v) => el("a.panel.cl-event", { href: sched(c, `&item=${v.id}`) },
    el("div.cl-date", el("span", new Date(v.starts_at).toLocaleDateString(undefined, { month: "short" })), el("strong", new Date(v.starts_at).getDate())),
    el("div", el("strong", v.title), el("p.hint", whenShort(v.starts_at), ` · ${v.filled} serving`, v.pending ? ` · ${v.pending} asked` : ""),
      v.mine.length ? el("p", v.mine.map((m) => el("span", `${m.position} `, badge(m.status)))) : null))))
    : el("section.panel.cm-empty", el("p", d.can_plan ? "No services planned yet. Plan the first one above." : "No services planned yet.")));
  if (d.teams.some((t) => t.can_lead)) main.append(positionsBox(C, d.teams.filter((t) => t.can_lead)));
  else if (!d.teams.length && d.can_plan) main.append(el("p.hint", "Make teams (like the Band or Tech) in Teams, then give them positions here."));
}

function awayBox(C, me) {
  const from = el("input", { type: "date", min: ymdLocal(), required: true, "aria-label": "First day away" });
  const to = el("input", { type: "date", min: ymdLocal(), "aria-label": "Last day away" });
  const note = el("input", { type: "text", maxlength: 120, placeholder: "Note (optional)", "aria-label": "Note" });
  return el("details.tl-away", el("summary", `Dates I'm away${me.blockouts.length ? ` (${me.blockouts.length})` : ""}`),
    me.blockouts.length ? el("ul.tl-list", me.blockouts.map((b) => el("li", dayText(b.starts_on), b.ends_on !== b.starts_on ? ` – ${dayText(b.ends_on)}` : "", b.note ? el("span.hint", ` · ${b.note}`) : null,
      el("button.linkbtn", { type: "button", "aria-label": "Remove these dates", onclick: async () => { await api(`${C}/services/away/${b.id}`, { method: "DELETE" }); reload(); } }, icon("trash"))))) : null,
    el("form.tl-away-form", { onsubmit: async (e) => {
      e.preventDefault();
      try { await api(`${C}/services/away`, { method: "POST", body: { starts_on: from.value, ends_on: to.value || from.value, note: note.value } }); toast("Saved. Leaders will see you're away."); reload(); }
      catch (err) { toast(err.message); }
    } }, el("label", el("span", "From"), from), el("label", el("span", "To"), to), note, el("button", { type: "submit" }, "Add")));
}

function positionsBox(C, teams) {
  return el("details.panel.tl-sec", el("summary", el("strong", "Team positions")),
    el("p.hint", "The spots people are scheduled into, like Lead vocals, Keys, Drums, Bass, Sound or Greeter."),
    teams.map((t) => {
      const name = el("input", { type: "text", maxlength: 60, placeholder: "New position", "aria-label": `New position for ${t.name}`, required: true });
      return el("div.tl-team", el("h3", t.name),
        el("ul.tl-chips", t.positions.map((p) => el("li", p.name, el("button.linkbtn", { type: "button", "aria-label": `Remove ${p.name}`, onclick: async () => {
          if (!window.confirm(`Remove ${p.name}? Anyone scheduled for it is taken off.`)) return;
          await api(`${C}/services/positions/${p.id}`, { method: "DELETE" }); reload();
        } }, icon("close"))))),
        el("form.cm-inline-form", { onsubmit: async (e) => {
          e.preventDefault();
          try { await api(`${C}/services/positions`, { method: "POST", body: { team: t.id, name: name.value } }); reload(); } catch (err) { toast(err.message); }
        } }, name, el("button", { type: "submit" }, icon("plus"), " Add")));
    }));
}

const KEYS = ["", "C", "C#", "Db", "D", "Eb", "E", "F", "F#", "Gb", "G", "Ab", "A", "Bb", "B", "Cm", "C#m", "Dm", "Ebm", "Em", "Fm", "F#m", "Gm", "G#m", "Am", "Bbm", "Bm"];

async function servicePage(main, c, C, id) {
  const v = await api(`${C}/services/${id}`);
  main.append(el("p", el("a", { href: sched(c) }, "← Schedule")));
  const total = v.items.reduce((n, i) => n + (i.minutes || 0), 0);
  main.append(el("section.panel.tl-sec", el("h2", v.title), el("p", el("strong", whenShort(v.starts_at))), v.notes ? el("p.cl-body", v.notes) : null));
  // The run sheet.
  const order = el("section.panel.tl-sec", el("h2", icon("music"), " Run sheet", total ? el("span.hint", ` · ${total} min`) : null),
    v.items.length ? el("ul.tl-order", (() => { let n = 0; return v.items.map((i) => i.kind === "header" ? el("li.tl-head", i.title)
      : el("li", el("span.tl-n", `${++n}.`), i.song_id ? el("a", { href: songLink(c, i.song_id, i.key, i.arrangement) }, el("strong", i.title)) : el("strong", i.title),
        i.kind === "song" && i.key ? el("span.tl-key", i.key) : null, i.minutes ? el("span.hint", ` · ${i.minutes} min`) : null,
        i.person ? el("span.hint", ` · ${i.person}`) : null, i.notes ? el("p.hint", i.notes) : null)); })()) : el("p.hint", "Nothing on the run sheet yet."));
  main.append(order);
  if (v.can_plan) {
    let lib = [];
    try { lib = (await api(`${C}/songs`)).songs; } catch (err) { /* the library is optional */ }
    order.append(orderEditor(C, v, lib, c));
  }
  // Who's serving, position by position.
  main.append(el("section.panel.tl-sec", el("h2", icon("people"), " Lineup"),
    v.positions.length ? v.positions.map((p) => {
      const h = el("input", { type: "text", placeholder: "@handle", autocapitalize: "none", "aria-label": `Schedule someone for ${p.name}`, required: true });
      const add = async (force, force_safety) => {
        try { await api(`${C}/services/${v.id}/assign`, { method: "POST", body: { position: p.id, handle: h.value, force, force_safety } }); toast("Asked. They'll get a notification."); reload(); }
        catch (err) {
          if (err.code === "blocked_out" && window.confirm(`${err.message} Schedule them anyway?`)) return add(true, force_safety);
          if (err.code === "safety_warning" && window.confirm(`${err.message} This team serves with children. Schedule them anyway?`)) return add(force, true);
          toast(err.message);
        }
      };
      return el("div.tl-pos", el("h3", p.name, el("span.hint", ` · ${p.team.name}`)),
        p.people.length ? el("ul.tl-list", p.people.map((x) => el("li", el("strong", x.name), " ", el("span.hint", "@" + x.handle), " ", badge(x.status),
          x.away ? el("span.tl-badge.declined", "Away") : null, x.note ? el("span.hint", ` · “${x.note}”`) : null,
          x.me && x.status !== "accepted" ? answerButtons(C, v.id, x.assignment, reload) : null,
          x.me && x.status === "accepted" ? el("button.small", { type: "button", onclick: async () => {
            const note = window.prompt("Want to say why? (optional)"); if (note === null) return;
            try { await api(`${C}/services/${v.id}/respond`, { method: "POST", body: { assignment: x.assignment, answer: "decline", note } }); toast("Thanks for letting them know"); reload(); } catch (err) { toast(err.message); }
          } }, "I can't now") : null,
          p.can_schedule ? el("button.linkbtn", { type: "button", "aria-label": `Take ${x.name} off ${p.name}`, onclick: async () => {
            await api(`${C}/services/${v.id}/assign/${x.assignment}`, { method: "DELETE" }); reload();
          } }, icon("close")) : null))) : el("p.hint", "Nobody yet."),
        p.can_schedule ? el("form.cm-inline-form", { onsubmit: (e) => { e.preventDefault(); add(false); } }, h, el("button", { type: "submit" }, "Schedule")) : null);
    }) : el("p.hint", "No positions yet. Team leads add them on the Schedule page.")));
  if (v.can_plan) main.append(el("section.panel.cl-staff", el("h2", "Planning"),
    el("button.linkbtn.cl-danger", { type: "button", onclick: async () => {
      if (!window.confirm("Delete this service, its run sheet and its lineup?")) return;
      await api(`${C}/services/${v.id}`, { method: "DELETE" }); go(sched(c));
    } }, "Delete this service")));
}

function orderEditor(C, v, lib = [], c) {
  const rows = el("div.tl-rows");
  const byId = new Map(lib.map((x) => [x.id, x]));
  const add = (i = { kind: "item", title: "", key: "", minutes: null, person: "", notes: "", song_id: null, arrangement: "" }) => {
    const kind = el("select", { "aria-label": "Kind" }, [["item", "Item"], ["song", "Song"], ["header", "Section"]].map(([k, l]) => el("option", { value: k, selected: i.kind === k || null }, l)));
    const title = el("input", { type: "text", maxlength: 120, value: i.title, placeholder: "Title", "aria-label": "Title" });
    const key = el("select", { "aria-label": "Key", hidden: i.kind !== "song" || null }, KEYS.map((k) => el("option", { value: k, selected: i.key === k || null }, k || "Key")));
    const min = el("input", { type: "number", min: 0, max: 600, value: i.minutes ?? "", placeholder: "Min", "aria-label": "Minutes" });
    const person = el("input", { type: "text", maxlength: 80, value: i.person, placeholder: "Who", "aria-label": "Who leads it" });
    const notes = el("input", { type: "text", maxlength: 1000, value: i.notes, placeholder: "Notes", "aria-label": "Notes" });
    // A song can come from the library: its title, its arrangements, and a key for this service.
    const pick = el("select.tl-pick", { "aria-label": "Song from the set list", hidden: !lib.length || null },
      el("option", { value: "" }, lib.length ? "From the set list…" : ""), lib.map((x) => el("option", { value: x.id, selected: Number(i.song_id) === x.id || null }, x.title)));
    const arr = el("select", { "aria-label": "Arrangement" });
    const fillArr = (keep) => {
      const x = byId.get(Number(pick.value));
      clear(arr, el("option", { value: "" }, "Arrangement"), ...(x ? x.arrangements : []).map((a) => el("option", { value: a.id, selected: keep === a.id || null }, a.name + (a.key ? ` (${a.key})` : ""))));
      arr.hidden = !(x && x.arrangements.length);
    };
    pick.addEventListener("change", () => {
      const x = byId.get(Number(pick.value));
      if (x) { title.value = x.title; if (!key.value && x.default_key) key.value = x.default_key; }
      fillArr("");
    });
    arr.addEventListener("change", () => { const x = byId.get(Number(pick.value)); const a = x && x.arrangements.find((y) => y.id === arr.value); if (a && a.key) key.value = a.key; });
    fillArr(i.arrangement || "");
    const shape = () => { key.hidden = kind.value !== "song"; pick.hidden = kind.value !== "song" || !lib.length; if (kind.value !== "song") arr.hidden = true; else fillArr(arr.value);
      for (const x of [min, person, notes]) x.hidden = kind.value === "header"; };
    kind.addEventListener("change", shape);
    const row = el("div.tl-row", kind, pick, title, key, arr, min, person, notes,
      el("div.tl-row-act", el("button.linkbtn", { type: "button", "aria-label": "Move up", onclick: () => row.previousSibling && rows.insertBefore(row, row.previousSibling) }, "↑"),
        el("button.linkbtn", { type: "button", "aria-label": "Move down", onclick: () => row.nextSibling && rows.insertBefore(row.nextSibling, row) }, "↓"),
        el("button.linkbtn", { type: "button", "aria-label": "Remove", onclick: () => row.remove() }, icon("trash"))));
    row.read = () => ({ kind: kind.value, title: title.value, key: key.value, minutes: min.value, person: person.value, notes: notes.value,
      song_id: kind.value === "song" && pick.value ? Number(pick.value) : null, arrangement: kind.value === "song" && pick.value ? arr.value : "" });
    shape();
    rows.append(row);
  };
  v.items.forEach(add);
  if (!v.items.length) add();
  return el("details.tl-edit", el("summary", icon("edit"), " Edit the run sheet"),
    lib.length ? null : el("p.hint", "Add songs to the ", c ? el("a", { href: `${base(c)}&view=songs` }, "set list") : "set list", " to pick them here with their keys and arrangements."), rows,
    el("div.cm-inline-form", el("button", { type: "button", onclick: () => add() }, icon("plus"), " Add"),
      el("button.primary", { type: "button", onclick: async () => {
        try { await api(`${C}/services/${v.id}`, { method: "POST", body: { items: [...rows.children].map((r) => r.read()) } }); toast("Saved"); reload(); } catch (err) { toast(err.message); }
      } }, "Save run sheet")));
}

// =====================================================================  people: the directory
export async function peopleView(main, c, q) {
  const C = `/v1/churches/${c.id}`;
  const { avatar } = await import("./avatar.js");
  const search = el("input", { type: "search", placeholder: "Search by name", "aria-label": "Search the directory", value: q.get("q") || "" });
  const list = el("div.tl-people", { "aria-live": "polite" });
  let tag = q.get("tag") || "";
  const tagBar = el("div.tl-chips.tl-tagbar");
  const draw = async () => {
    let d;
    try { d = await api(`${C}/people?q=${encodeURIComponent(search.value.trim())}&tag=${encodeURIComponent(tag)}`); }
    catch (err) { clear(list, el("p.auth-msg.error", err.message)); return; }
    clear(tagBar, d.tags.length ? [el("button.tl-tag", { type: "button", "aria-pressed": String(!tag), onclick: () => { tag = ""; draw(); } }, "Everyone"),
      ...d.tags.map((t) => el("button.tl-tag", { type: "button", "aria-pressed": String(tag === t), onclick: () => { tag = t; draw(); } }, t))] : null);
    clear(list, d.people.length ? d.people.map((p) => {
      const card = el("article.panel.tl-person", avatar(p),
        el("div.tl-person-main", el("strong", p.name, p.me ? el("span.hint", " (you)") : null), el("span.hint", "@" + p.handle),
          p.role || p.tags.length ? el("div.tl-chips", p.role ? el("span.tl-badge", p.role === "admin" ? "Church admin" : "Moderator") : null, p.tags.map((t) => el("span.tl-badge", t))) : null,
          p.about ? el("p", p.about) : null,
          p.phone || p.email ? el("p.tl-contact", p.phone ? el("a", { href: `tel:${p.phone.replace(/[^0-9+]/g, "")}` }, icon("phone"), " ", p.phone) : null,
            p.email ? el("a", { href: `mailto:${p.email}` }, icon("mail"), " ", p.email) : null) : null),
        el("div.tl-person-act", p.me ? null : el("a.btn.small", { href: `/community?tab=messages&with=${p.handle}`, "aria-label": `Message ${p.name}` }, icon("send")),
          el("a.btn.small", { href: `/u/${p.handle}`, "aria-label": `${p.name}'s profile` }, icon("me"))));
      if (d.staff) {
        const t = el("input", { type: "text", value: p.tags.join(", "), placeholder: "Elder, Greeter", "aria-label": `Tags for ${p.name}` });
        card.append(el("details.tl-tags-edit", el("summary", "Tags"), el("form.cm-inline-form", { onsubmit: async (e) => {
          e.preventDefault();
          try { await api(`${C}/people/tags`, { method: "POST", body: { handle: p.handle, tags: t.value } }); toast("Tags saved"); draw(); } catch (err) { toast(err.message); }
        } }, t, el("button", { type: "submit" }, "Save"))));
      }
      return card;
    }) : el("section.panel.cm-empty", el("p", "Nobody found.")));
  };
  let timer;
  search.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(draw, 250); });
  main.append(el("div.tl-search", icon("search"), search), tagBar, await cardEditor(C), list);
  await draw();
}

async function cardEditor(C) {
  const me = await api(`${C}/people/me`);
  const listed = el("input", { type: "checkbox", checked: me.listed || null });
  const phone = el("input", { type: "tel", value: me.phone, maxlength: 30, placeholder: "Phone (optional)", "aria-label": "Phone" });
  const email = el("input", { type: "email", value: me.email, maxlength: 120, placeholder: "Email (optional)", "aria-label": "Email" });
  const about = el("input", { type: "text", value: me.about, maxlength: 200, placeholder: "A line about you (optional)", "aria-label": "About you" });
  return el("details.panel.tl-sec", el("summary", el("strong", icon("me"), " My card in the directory")),
    el("p.hint", "Only people in this church see the directory. Your phone and email show only if you add them here."),
    el("form.auth-form", { onsubmit: async (e) => {
      e.preventDefault();
      try { await api(`${C}/people/me`, { method: "POST", body: { listed: listed.checked, phone: phone.value, email: email.value, about: about.value } }); toast("Saved"); reload(); }
      catch (err) { toast(err.message); }
    } }, el("label.cm-check", listed, " Show me in the directory"), phone, email, about, el("button.primary", { type: "submit" }, "Save my card")));
}

// =====================================================================  small groups: attendance
export async function attendanceBox(C, g) {
  let d;
  try { d = await api(`${C}/groups/${g.id}/meetings`); } catch (err) { return el("div"); }
  const date = el("input", { type: "date", value: ymdLocal(), "aria-label": "Meeting date", required: true });
  const notes = el("input", { type: "text", maxlength: 1000, placeholder: "Notes (optional)", "aria-label": "Notes" });
  const boxes = d.members.map((m) => { const i = el("input", { type: "checkbox", value: m.handle }); return el("label.cm-check", i, " ", m.name, el("span.hint", ` · came ${m.came} of the last ${Math.min(12, d.meetings.length)}`)); });
  return el("details.tl-sec.tl-attend", el("summary", el("strong", "Attendance"), d.meetings.length ? ` · last met ${dayText(d.meetings[0].met_on)} (${d.meetings[0].present})` : ""),
    el("form.auth-form", { onsubmit: async (e) => {
      e.preventDefault();
      const present = boxes.map((l) => l.querySelector("input")).filter((i) => i.checked).map((i) => i.value);
      try { await api(`${C}/groups/${g.id}/meetings`, { method: "POST", body: { met_on: date.value, notes: notes.value, present } }); toast(`Saved: ${present.length} here`); reload(); }
      catch (err) { toast(err.message); }
    } }, el("label.auth-field", el("span", "Date"), date), el("fieldset.tl-who", el("legend", "Who came"), boxes.length ? boxes : el("p.hint", "No members yet.")), notes,
      el("button.primary", { type: "submit" }, "Save attendance")),
    d.meetings.length ? el("ul.tl-list", d.meetings.slice(0, 12).map((m) => el("li", el("strong", dayText(m.met_on)), el("span.hint", ` · ${m.present} came`), m.notes ? el("span.hint", ` · ${m.notes}`) : null,
      el("button.linkbtn", { type: "button", "aria-label": `Delete the ${dayText(m.met_on)} meeting`, onclick: async () => {
        if (!window.confirm("Delete this meeting's attendance?")) return;
        await api(`${C}/groups/${g.id}/meetings/${m.id}`, { method: "DELETE" }); reload();
      } }, icon("trash"))))) : null);
}

// =====================================================================  kids check-in
const ageText = (m) => (m == null ? "" : m < 24 ? `${m} mo` : `${Math.floor(m / 12)} yrs`);
const alert = (k) => (k.allergies || k.medical ? el("span.ck-alert", { role: "note" }, "⚠ ", [k.allergies && `Allergies: ${k.allergies}`, k.medical && `Medical: ${k.medical}`].filter(Boolean).join(" · ")) : null);

export async function checkinView(main, c, q) {
  const C = `/v1/churches/${c.id}/checkin`;
  const d = await api(C);
  const tab = d.leader ? q.get("mode") || "station" : "family";
  if (d.leader) {
    const t = (k, label, ic) => el("a", { href: `${base(c)}&view=checkin&mode=${k}`, "aria-current": tab === k ? "page" : null }, icon(ic), " ", label);
    main.append(el("nav.ck-tabs", { "aria-label": "Check-in" }, t("station", "Check in", "check"), t("roster", "Rooms", "people"), t("family", "My family", "heart"),
      d.staff ? t("setup", "Set up", "gear") : null, t("log", "Log", "clock"), t("safety", "Safety", "shield")));
  }
  if (tab === "station") return station(main, C, d);
  if (tab === "roster") return rosterView(main, C);
  if (tab === "setup") return setupView(main, C, d);
  if (tab === "log") return logView(main, C);
  if (tab === "safety") return safetyView(main, c);
  return familyView(main, C, d);
}

function childForm(C, fid, after) {
  const f = (k, label, type = "text", extra = {}) => { const i = el("input", { type, maxlength: 500, ...extra }); i.dataset.k = k; return el("label.auth-field", el("span", label), i); };
  const form = el("form.auth-form", { onsubmit: async (e) => {
    e.preventDefault();
    const body = Object.fromEntries([...form.querySelectorAll("[data-k]")].map((i) => [i.dataset.k, i.value]));
    try { await api(`${C}/families/${fid}/children`, { method: "POST", body }); toast("Added"); after(); } catch (err) { toast(err.message); }
  } }, f("first_name", "First name", "text", { required: true, maxlength: 40 }), f("last_name", "Last name", "text", { maxlength: 40 }), f("birthday", "Birthday", "date", { max: ymdLocal() }),
    f("allergies", "Allergies (shown on their tag)"), f("medical", "Medical needs"), f("notes", "Anything else leaders should know"),
    el("button.primary", { type: "submit" }, icon("plus"), " Add child"));
  return form;
}

async function familyView(main, C, d) {
  main.append(el("p.hint.ck-privacy", icon("shield"), " Your children's details are only seen by you and this church's check-in leaders."));
  for (const f of d.families) {
    main.append(el("section.panel.tl-sec", el("h2", icon("heart"), " ", f.name),
      f.children.length ? el("ul.ck-kids", f.children.map((k) => el("li",
        el("div", el("strong", k.first_name, " ", k.last_name), el("span.hint", ` · ${ageText(k.age_months)}`), alert(k)),
        k.checked_in ? el("p.ck-in", icon("check"), ` Checked in${k.checked_in.room ? ` to ${k.checked_in.room}` : ""} · pickup code `, el("strong.ck-code", k.checked_in.code)) : null,
        el("button.linkbtn", { type: "button", "aria-label": `Remove ${k.first_name}`, onclick: async () => {
          if (!window.confirm(`Remove ${k.first_name} and their check-in history?`)) return;
          await api(`${C}/children/${k.id}`, { method: "DELETE" }); reload();
        } }, icon("trash"))))) : el("p.hint", "No children added yet."),
      el("details.tl-edit", el("summary", icon("plus"), " Add a child"), childForm(C, f.id, reload)),
      el("details.tl-edit", el("summary", "Other guardians"), el("p", f.guardians.map((g) => `${g.name} (@${g.handle})`).join(", ")),
        (() => { const h = el("input", { type: "text", placeholder: "@handle", "aria-label": "Another guardian's @handle", autocapitalize: "none" });
          return el("form.cm-inline-form", { onsubmit: async (e) => { e.preventDefault(); try { await api(`${C}/families/${f.id}/guardians`, { method: "POST", body: { handle: h.value } }); toast("Added"); reload(); } catch (err) { toast(err.message); } } },
            h, el("button", { type: "submit" }, "Add guardian")); })()),
      el("button.linkbtn.cl-danger", { type: "button", onclick: async () => {
        if (!window.confirm(`Remove ${f.name}? Your children's details and check-in history are deleted.`)) return;
        await api(`${C}/families/${f.id}`, { method: "DELETE" }); toast("Removed"); reload();
      } }, "Remove this family")));
  }
  const name = el("input", { type: "text", maxlength: 80, placeholder: "The Millers", "aria-label": "Family name", required: true });
  main.append(el("section.panel.tl-sec", el("h2", icon("plus"), d.families.length ? " Add another family" : " Set up your family"),
    el("p.hint", "Add your children once, and check-in on Sunday takes seconds."),
    el("form.cm-inline-form", { onsubmit: async (e) => { e.preventDefault(); try { await api(`${C}/families`, { method: "POST", body: { name: name.value } }); reload(); } catch (err) { toast(err.message); } } },
      name, el("button.primary", { type: "submit" }, "Start"))));
}

async function station(main, C, d) {
  const search = el("input", { type: "search", placeholder: "Family or child's name", "aria-label": "Find a family", autocomplete: "off" });
  const service = el("input", { type: "text", maxlength: 80, placeholder: "Service (like 9:00)", "aria-label": "Service", value: localStorage.getItem("ck.service") || "" });
  const results = el("div.ck-results", { "aria-live": "polite" });
  const out = el("div");
  const find = async () => {
    const q = search.value.trim();
    if (q.length < 2) return clear(results);
    const r = await api(`${C}/search?q=${encodeURIComponent(q)}`);
    clear(results, r.families.length ? r.families.map((f) => {
      const boxes = f.children.map((k) => { const i = el("input", { type: "checkbox", value: k.id, checked: !k.checked_in || null }); return el("label.ck-child", i,
        el("span", el("strong", k.first_name, " ", k.last_name), el("span.hint", ` · ${ageText(k.age_months)}`), k.checked_in ? el("span.tl-badge.accepted", `In${k.checked_in.room ? `: ${k.checked_in.room}` : ""}`) : null, alert(k))); });
      return el("section.panel.ck-family", el("h3", f.name), el("p.hint", f.guardians.map((g) => g.name).join(", ")), boxes.length ? boxes : el("p.hint", "No children added."),
        boxes.length ? el("button.primary.ck-go", { type: "button", onclick: async () => {
          const ids = boxes.map((l) => l.querySelector("input")).filter((i) => i.checked).map((i) => Number(i.value));
          if (!ids.length) return toast("Choose who's checking in");
          localStorage.setItem("ck.service", service.value);
          try { const t = await api(`${C}/in`, { method: "POST", body: { children: ids, service: service.value } }); clear(out, tagsView(t)); clear(results); search.value = ""; out.scrollIntoView({ block: "start" }); }
          catch (err) { toast(err.message); }
        } }, icon("check"), " Check in") : null);
    }) : el("p.hint", "No family found. Add them below."));
  };
  let timer;
  search.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(find, 250); });
  const fname = el("input", { type: "text", maxlength: 80, placeholder: "The Millers", "aria-label": "New family's name" });
  const parent = el("input", { type: "text", placeholder: "Parent's @handle (optional)", "aria-label": "Parent's @handle", autocapitalize: "none" });
  main.append(el("section.panel.tl-sec.ck-station", el("h2", icon("check"), " Check-in station"), service, el("div.tl-search", icon("search"), search), results), out,
    el("details.panel.tl-sec", el("summary", el("strong", icon("plus"), " New family")),
      el("form.auth-form", { onsubmit: async (e) => {
        e.preventDefault();
        try { const f = await api(`${C}/families`, { method: "POST", body: { name: fname.value, guardian: false, guardian_handle: parent.value || undefined } });
          clear(e.target.parentNode.querySelector(".ck-newkids") || e.target, el("div.ck-newkids", el("p", el("strong", f.name), " added. Now add the children:"), childForm(C, f.id, () => { search.value = f.name; find(); })));
        } catch (err) { toast(err.message); }
      } }, fname, parent, el("button.primary", { type: "submit" }, "Add family"))));
}

// Tags: one per child (name, room, allergies, the code) and the parent's pickup tag with the same code.
function tagsView(t) {
  const when = new Date(t.at).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const tags = el("div.ck-print",
    t.tags.map((x) => el("div.ck-tag", el("div.ck-tag-name", x.child.first_name), el("div.ck-tag-sub", x.child.name !== x.child.first_name ? x.child.name : "", x.room ? ` · ${x.room}` : ""),
      x.child.allergies || x.child.medical ? el("div.ck-tag-alert", "⚠ ", [x.child.allergies, x.child.medical].filter(Boolean).join(" · ")) : null,
      el("div.ck-tag-foot", el("span", `${t.church} · ${when}${t.service ? ` · ${t.service}` : ""}`), el("strong.ck-tag-code", t.code)))),
    el("div.ck-tag.ck-parent", el("div.ck-tag-name", "Pickup"), el("div.ck-tag-sub", t.tags.map((x) => x.child.first_name).join(", ")),
      el("div.ck-tag-foot", el("span", `${t.family} · ${when}`), el("strong.ck-tag-code", t.code))));
  return el("section.panel.tl-sec.ck-done", el("h2", icon("check"), ` Checked in: ${t.tags.map((x) => x.child.first_name).join(", ")}`),
    el("p", "Pickup code ", el("strong.ck-code", t.code), ". Give the parent their pickup tag; the code must match to check out."),
    el("button.primary", { type: "button", onclick: () => { document.documentElement.classList.add("ck-printing"); window.print(); setTimeout(() => document.documentElement.classList.remove("ck-printing"), 500); } }, icon("download"), " Print tags"),
    tags);
}

async function rosterView(main, C) {
  const box = el("div", { "aria-live": "polite" });
  const draw = async () => {
    const r = await api(`${C}/roster`);
    clear(box, el("p.hint", `${r.total} checked in`, " · ", el("button.linkbtn", { type: "button", onclick: draw }, "Refresh")),
      r.rooms.length ? r.rooms.map((room) => el("section.panel.tl-sec", el("h2", room.name, el("span.hint", ` · ${room.kids.length}`), room.alerts ? el("span.ck-alert", ` ⚠ ${room.alerts}`) : null),
        el("ul.ck-kids", room.kids.map((k) => el("li", el("div", el("strong", k.name), el("span.hint", ` · ${ageText(k.age_months)} · ${k.family}`), alert(k), k.notes ? el("p.hint", k.notes) : null),
          el("button.small", { type: "button", onclick: async () => {
            const code = window.prompt(`Pickup code for ${k.name}? (on the parent's tag)`);
            if (!code) return;
            try { await api(`${C}/out`, { method: "POST", body: { checkin: k.checkin, code } }); toast(`${k.name} checked out`); draw(); } catch (err) { toast(err.message); }
          } }, "Check out")))))) : el("section.panel.cm-empty", el("p", "Nobody is checked in right now.")));
  };
  main.append(box);
  await draw();
  const t = setInterval(() => { if (!box.isConnected) clearInterval(t); else draw().catch(() => {}); }, 20000);
}

async function setupView(main, C, d) {
  const name = el("input", { type: "text", maxlength: 60, placeholder: "Nursery", required: true, "aria-label": "Room name" });
  const mn = el("input", { type: "number", min: 0, max: 240, placeholder: "From (months)", "aria-label": "Youngest age in months" });
  const mx = el("input", { type: "number", min: 0, max: 240, placeholder: "To (months)", "aria-label": "Oldest age in months" });
  const range = (r) => (r.min_months == null && r.max_months == null ? "any age" : `${ageText(r.min_months ?? 0)} to ${r.max_months == null ? "any" : ageText(r.max_months)}`);
  main.append(el("section.panel.tl-sec", el("h2", icon("gear"), " Rooms"), el("p.hint", "Children go to the room that fits their age. Leaders can change it when checking in."),
    d.rooms.length ? el("ul.tl-list", d.rooms.map((r) => el("li", el("strong", r.name), el("span.hint", ` · ${range(r)}`),
      el("button.linkbtn", { type: "button", "aria-label": `Remove ${r.name}`, onclick: async () => { await api(`${C}/rooms/${r.id}`, { method: "DELETE" }); reload(); } }, icon("trash"))))) : el("p.hint", "No rooms yet."),
    el("form.auth-form", { onsubmit: async (e) => {
      e.preventDefault();
      try { await api(`${C}/rooms`, { method: "POST", body: { name: name.value, min_months: mn.value, max_months: mx.value } }); reload(); } catch (err) { toast(err.message); }
    } }, name, el("div.ck-range", mn, mx), el("button.primary", { type: "submit" }, icon("plus"), " Add room"))),
    el("p.hint", "To let volunteers run check-in, turn on “Run kids check-in” for their team in Teams."));
}

async function logView(main, C) {
  const r = await api(`${C}/log`);
  const words = { in: "checked in", out: "checked out", wrong_code: "wrong pickup code for" };
  main.append(el("section.panel.tl-sec", el("h2", icon("clock"), " Check-in log"),
    r.log.length ? el("ul.tl-list", r.log.map((l) => el("li", el("span.hint", new Date(l.at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })), " ",
      l.by || "Someone", ` ${words[l.action] || l.action} `, el("strong", l.child || "a child"), l.detail ? el("span.hint", ` · ${l.detail}`) : null))) : el("p.hint", "Nothing yet.")));
}

// =====================================================================  giving (a link to the church's own provider)
export async function giveView(main, c) {
  const C = `/v1/churches/${c.id}/give`;
  const g = await api(C);
  const sec = el("section.panel.tl-sec.gv", el("h2", icon("gift"), " Give"));
  if (g.url) {
    const host = new URL(g.url).hostname.replace(/^www\./, "");
    sec.append(g.note ? el("p.gv-note", g.note) : null,
      el("a.btn.primary.gv-go", { href: g.url, target: "_blank", rel: "noopener noreferrer external" }, icon("link"), ` Give to ${g.church}`, el("span.sr-only", " (opens in a new tab)")),
      el("p.hint.gv-out", icon("globe"), ` Opens ${host}, ${g.church}'s giving page. Gifts go straight to the church; Gather Bible never sees or handles your payment.`));
  } else sec.append(el("p.hint", g.can_edit ? "Add your church's giving link below so members can give from here." : "Your church hasn't added a giving link yet."));
  if (g.funds.length) sec.append(el("h3", "Where gifts go"), el("ul.gv-funds", g.funds.map((f) => el("li", el("strong", f.name), f.about ? el("span", f.about) : null))));
  main.append(sec);
  if (!g.can_edit) return;
  const url = el("input", { type: "url", inputmode: "url", placeholder: "https://", value: g.url, maxlength: 500, pattern: "https://.+", "aria-describedby": "gv-url-hint" });
  const note = el("textarea", { rows: 3, maxlength: 1500, placeholder: "A word of thanks, or ways to give in person." }, g.note);
  const rows = el("div.gv-rows");
  const addRow = (f = {}) => rows.append(el("div.gv-row",
    el("input", { type: "text", maxlength: 60, placeholder: "Fund (like Missions)", "aria-label": "Fund name", value: f.name || "" }),
    el("input", { type: "text", maxlength: 240, placeholder: "What it supports", "aria-label": "What this fund supports", value: f.about || "" }),
    el("button.linkbtn", { type: "button", "aria-label": "Remove this fund", onclick: (e) => e.currentTarget.parentNode.remove() }, icon("trash"))));
  (g.funds.length ? g.funds : [{}]).forEach(addRow);
  main.append(el("details.panel.tl-sec", { open: !g.url || null }, el("summary", el("strong", icon("edit"), " Giving page settings")),
    el("form.auth-form", { onsubmit: async (e) => {
      e.preventDefault();
      const funds = [...rows.children].map((r) => { const [n, a] = r.querySelectorAll("input"); return { name: n.value, about: a.value }; });
      try { await api(C, { method: "POST", body: { url: url.value, note: note.value, funds } }); toast("Giving page saved"); reload(); } catch (err) { toast(err.message); }
    } },
      el("label.auth-field", el("span", "Your giving page link"), url),
      el("p.hint", { id: "gv-url-hint" }, "Paste the https:// link from the giving service your church already uses (for example its online giving page). Gather Bible links to it and takes no payments itself."),
      el("label.auth-field", el("span", "A note for givers"), note),
      el("fieldset.gv-funds-edit", el("legend", "Funds and causes"), rows, el("button.linkbtn", { type: "button", onclick: () => addRow() }, icon("plus"), " Add a fund")),
      el("button.primary", { type: "submit" }, "Save"))));
}

// =====================================================================  set list (the band's songs)
// Song details, keys, arrangements and rehearsal links. No lyrics or chord charts are kept: the band
// opens charts on SongSelect or PraiseCharts under the church's own licence, and the app links out.
const songsHref = (c, extra = "") => `${base(c)}&view=songs${extra}`;
const songLink = (c, id, key, arr) => songsHref(c, `&item=${id}${key ? `&key=${encodeURIComponent(key)}` : ""}${arr ? `&arr=${encodeURIComponent(arr)}` : ""}`);
const TIMES = ["", "4/4", "3/4", "6/8", "2/4", "5/4", "6/4", "7/8", "9/8", "12/8", "2/2"];
const LINK_LABEL = { youtube: "YouTube", spotify: "Spotify", apple: "Apple Music", multitracks: "MultiTracks", link: "Rehearsal track" };
const LINK_ICON = { youtube: "video", spotify: "music", apple: "music", multitracks: "music", link: "link" };

// Where to find a song's chart and a recording. SongSelect opens the exact song when the CCLI number is known.
export function songSources(s) {
  const q = encodeURIComponent([s.title, (s.authors || "").split(",")[0]].filter(Boolean).join(" ").trim());
  const t = encodeURIComponent(s.title || "");
  return {
    charts: [
      ["SongSelect", s.ccli_number ? `https://songselect.ccli.com/songs/${encodeURIComponent(s.ccli_number)}` : `https://songselect.ccli.com/search/results?search=${t}`],
      ["PraiseCharts", `https://www.praisecharts.com/search?q=${t}`],
    ],
    listen: [
      ["YouTube", `https://www.youtube.com/results?search_query=${q}`, "video"],
      ["Spotify", `https://open.spotify.com/search/${q}`, "music"],
      ["Apple Music", `https://music.apple.com/us/search?term=${q}`, "music"],
    ],
  };
}

export async function songsView(main, c, q) {
  const C = `/v1/churches/${c.id}`;
  const item = q.get("item");
  if (item === "new") return songEditor(main, c, C, null);
  if (item && q.get("edit")) return songEditor(main, c, C, await api(`${C}/songs/${item}`));
  if (item) return songPage(main, c, C, item, q);
  const d = await api(`${C}/songs${q.get("q") ? `?q=${encodeURIComponent(q.get("q"))}` : ""}`);
  if (d.staff) main.append(el("nav.ck-tabs", { "aria-label": "Set list" },
    el("a", { href: songsHref(c), "aria-current": q.get("mode") === "ccli" ? null : "page" }, icon("music"), " Songs"),
    el("a", { href: songsHref(c, "&mode=ccli"), "aria-current": q.get("mode") === "ccli" ? "page" : null }, icon("text"), " CCLI report")));
  if (q.get("mode") === "ccli" && d.staff) return ccliView(main, c, C, q);
  const search = el("input", { type: "search", placeholder: "Search title, artist, theme or CCLI #", value: q.get("q") || "", "aria-label": "Search songs" });
  main.append(el("section.panel.tl-sec", el("h2", icon("music"), " Set list", el("span.hint", ` · ${d.songs.length} songs`)),
    el("form.cm-inline-form", { role: "search", onsubmit: (e) => { e.preventDefault(); go(songsHref(c, search.value.trim() ? `&q=${encodeURIComponent(search.value.trim())}` : "")); } },
      search, el("button", { type: "submit", "aria-label": "Search" }, icon("search"))),
    d.can_edit ? el("p", el("a.btn.small", { href: songsHref(c, "&item=new") }, icon("plus"), " Add a song")) : null,
    d.songs.length ? el("ul.sg-list", d.songs.map((s) => el("li", el("a", { href: songLink(c, s.id) },
      el("strong", s.title), s.default_key ? el("span.tl-key", s.default_key) : null,
      el("span.hint", [s.authors, s.bpm && `${s.bpm} BPM`, s.ccli_number && `CCLI ${s.ccli_number}`].filter(Boolean).join(" · ")),
      s.tags.length ? el("span.sg-tags", s.tags.map((t) => el("span.sg-tag", t))) : null,
      el("span.hint.sg-used", s.last_used ? `Last played ${new Date(s.last_used).toLocaleDateString(undefined, { month: "short", day: "numeric" })} · ${s.times_used}×` : "Not played yet")))))
      : el("p.hint", q.get("q") ? "No songs match." : d.can_edit ? "No songs yet. Add the songs your band plays, with their keys and CCLI numbers." : "No songs yet.")));
}

async function songPage(main, c, C, id, q) {
  const s = await api(`${C}/songs/${id}`);
  const cp = await import("./songlinks.js");
  const arrPick = q.get("arr") || "", keyPick = q.get("key") || "";
  main.append(el("p", el("a", { href: songsHref(c) }, "← Set list")));
  main.append(el("section.panel.tl-sec.cp-head", el("h2", s.title),
    s.authors ? el("p.hint", s.authors) : null,
    el("p.sg-meta", (keyPick || s.default_key) ? el("span.tl-key", `Key ${keyPick || s.default_key}`) : null, s.bpm ? el("span.sg-chip", `${s.bpm} BPM`) : null, s.time_sig ? el("span.sg-chip", s.time_sig) : null,
      s.ccli_number ? el("span.sg-chip", `CCLI ${s.ccli_number}`) : null, ...s.tags.map((t) => el("span.sg-tag", t))),
    s.copyright ? el("p.hint", `© ${s.copyright.replace(/^©\s*/, "")}`) : null,
    s.can_edit ? el("a.linkbtn", { href: songsHref(c, `&item=${s.id}&edit=1`) }, icon("edit"), " Edit") : null));
  // Charts and recordings live on the platforms bands already use.
  const src = songSources(s);
  const out = (label, href, ic) => el("a.btn.small.sg-out", { href, target: "_blank", rel: "noopener noreferrer" }, icon(ic || "download"), ` ${label}`);
  main.append(el("section.panel.tl-sec", el("h2", icon("music"), " Charts"),
    el("p.sg-outs", src.charts.map(([l, h]) => out(l, h, "download"))),
    el("p.hint", "Open the chart with your church's own SongSelect or PraiseCharts account.")));
  if (s.arrangements.length) main.append(el("section.panel.tl-sec", el("h2", icon("grid"), " Arrangements"),
    el("ul.sg-arrs", s.arrangements.map((a) => el(`li${a.id === arrPick ? ".is-on" : ""}`, el("strong", a.name), a.key ? el("span.tl-key", a.key) : null,
      a.order.length ? el("p.hint", a.order.join(" → ")) : null)))));
  // Rehearsal tracks: YouTube plays here (youtube-nocookie); the rest open in their own app.
  main.append(el("section.panel.tl-sec", el("h2", icon("play"), " Rehearse"),
    s.links.length ? el("ul.sg-links", s.links.map((l) => {
      const kind = cp.linkKind(l.url), yt = cp.youtubeId(l.url);
      const arr = l.arrangement && s.arrangements.find((a) => a.id === l.arrangement);
      return el("li", el("a", { href: l.url, target: "_blank", rel: "noopener noreferrer" }, icon(LINK_ICON[kind] || "link"), " ", l.label || LINK_LABEL[kind]),
        arr ? el("span.hint", ` · ${arr.name}`) : null,
        yt ? el("div.cl-video", el("iframe", { src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(yt)}?rel=0&modestbranding=1`, title: l.label || s.title,
          loading: "lazy", allow: "encrypted-media; picture-in-picture", allowfullscreen: "", referrerpolicy: "strict-origin-when-cross-origin" })) : null);
    })) : null,
    el("p.sg-outs", src.listen.map(([l, h, ic]) => out(l, h, ic)))));
}

async function songEditor(main, c, C, s) {
  main.append(el("p", el("a", { href: s ? songLink(c, s.id) : songsHref(c) }, "← ", s ? s.title : "Set list")));
  const f = {
    title: el("input", { type: "text", maxlength: 120, required: true, value: s ? s.title : "" }),
    authors: el("input", { type: "text", maxlength: 200, value: s ? s.authors : "", placeholder: "Artist or writers" }),
    ccli_number: el("input", { type: "text", inputmode: "numeric", maxlength: 12, value: s ? s.ccli_number : "", placeholder: "e.g. 4768151" }),
    copyright: el("input", { type: "text", maxlength: 300, value: s ? s.copyright : "" }),
    tags: el("input", { type: "text", maxlength: 300, value: s ? s.tags.join(", ") : "", placeholder: "opener, upbeat, communion, Easter" }),
    default_key: el("select", KEYS.map((k) => el("option", { value: k, selected: (s ? s.default_key : "") === k || null }, k || "—"))),
    bpm: el("input", { type: "number", min: 20, max: 300, value: s && s.bpm ? s.bpm : "", placeholder: "BPM" }),
    time_sig: el("select", TIMES.map((t) => el("option", { value: t, selected: (s ? s.time_sig : "") === t || null }, t || "—"))),
  };
  const arrs = el("div.sg-rows");
  const addArr = (a = { id: "", name: "", key: "", order: [] }) => {
    const name = el("input", { type: "text", maxlength: 40, value: a.name, placeholder: "Name, like Full band or Acoustic", "aria-label": "Arrangement name" });
    const key = el("select", { "aria-label": "Arrangement key" }, KEYS.map((k) => el("option", { value: k, selected: a.key === k || null }, k || "Key")));
    const order = el("input", { type: "text", maxlength: 600, value: a.order.join(", "), placeholder: "Intro, V1, Chorus, V2, Chorus, Bridge, Chorus, Outro", "aria-label": "Song map" });
    const row = el("div.sg-row", name, key, order, el("button.linkbtn", { type: "button", "aria-label": "Remove arrangement", onclick: () => row.remove() }, icon("trash")));
    row.read = () => ({ id: a.id || Math.random().toString(36).slice(2, 8), name: name.value, key: key.value, order: order.value.split(",").map((x) => x.trim()).filter(Boolean) });
    arrs.append(row);
  };
  (s ? s.arrangements : []).forEach(addArr);
  const links = el("div.sg-rows");
  const addLink = (l = { label: "", url: "", arrangement: "" }) => {
    const label = el("input", { type: "text", maxlength: 60, value: l.label, placeholder: "Label, like Click track", "aria-label": "Link label" });
    const url = el("input", { type: "url", maxlength: 500, value: l.url, placeholder: "https://…", "aria-label": "Link address" });
    const arr = el("select", { "aria-label": "For arrangement" }, el("option", { value: "" }, "Whole song"), (s ? s.arrangements : []).map((a) => el("option", { value: a.id, selected: l.arrangement === a.id || null }, a.name)));
    const row = el("div.sg-row", label, url, arr, el("button.linkbtn", { type: "button", "aria-label": "Remove link", onclick: () => row.remove() }, icon("trash")));
    row.read = () => ({ label: label.value, url: url.value, arrangement: arr.value });
    links.append(row);
  };
  (s ? s.links : []).forEach(addLink);
  const msg = el("p.auth-msg", { role: "status" });
  const field = (label, input, hint) => el("label.auth-field", el("span", label), input, hint ? el("small.hint", hint) : null);
  main.append(el("section.panel.tl-sec", el("h2", icon("edit"), s ? " Edit song" : " Add a song"),
    el("form.auth-form", { onsubmit: async (e) => {
      e.preventDefault(); msg.className = "auth-msg"; msg.textContent = "";
      const body = { title: f.title.value, authors: f.authors.value, ccli_number: f.ccli_number.value, copyright: f.copyright.value, tags: f.tags.value,
        default_key: f.default_key.value, bpm: f.bpm.value, time_sig: f.time_sig.value,
        arrangements: [...arrs.children].map((r) => r.read()), links: [...links.children].map((r) => r.read()) };
      try { const r = await api(s ? `${C}/songs/${s.id}` : `${C}/songs`, { method: "POST", body }); toast("Saved"); go(songLink(c, s ? s.id : r.id), { replace: true }); }
      catch (err) { msg.className = "auth-msg error"; msg.textContent = err.message; }
    } },
    field("Song", f.title), field("Artist", f.authors), el("div.sg-two", field("CCLI song number", f.ccli_number, "Opens the exact song on SongSelect."), field("Key", f.default_key)),
    el("div.sg-two", field("Tempo (BPM)", f.bpm), field("Time signature", f.time_sig)), field("Copyright line", f.copyright), field("Tags", f.tags, "Separate with commas."),
    el("h3", "Arrangements"), el("p.hint", "A key and a song map for each way the band plays it."), arrs,
    el("button", { type: "button", onclick: () => addArr() }, icon("plus"), " Add arrangement"),
    el("h3", "Rehearsal tracks"), el("p.hint", "YouTube, Spotify, Apple Music, MultiTracks, a click track or any https:// link. YouTube plays here; the rest open in their own app."), links,
    el("button", { type: "button", onclick: () => addLink() }, icon("plus"), " Add link"),
    el("div.cm-inline-form", el("button.primary", { type: "submit" }, "Save song")), msg)));
  if (s) main.append(el("section.panel.cl-staff", el("button.linkbtn.cl-danger", { type: "button", onclick: async () => {
    if (!window.confirm(`Take ${s.title} off the set list? Past run sheets keep its title and CCLI number.`)) return;
    try { await api(`${C}/songs/${s.id}`, { method: "DELETE" }); go(songsHref(c)); } catch (err) { toast(err.message); }
  } }, "Remove this song")));
}

// =====================================================================  CCLI report
const csvCell = (v) => { const s = String(v ?? ""); return /[",\n]/.test(s) || /^[=+\-@]/.test(s) ? `"${(/^[=+\-@]/.test(s) ? "'" : "") + s.replace(/"/g, '""')}"` : s; };
export function ccliCsv(r) {
  return [["Title", "CCLI Song Number", "Authors", "Times Used", "Last Used"], ...r.songs.map((s) => [s.title, s.ccli_number, s.authors, s.times_used, (s.last_used || "").slice(0, 10)])]
    .map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

async function ccliView(main, c, C, q) {
  const from = q.get("from") || "", to = q.get("to") || "";
  const r = await api(`${C}/ccli${from || to ? `?from=${from}&to=${to}` : ""}`);
  const lic = el("input", { type: "text", inputmode: "numeric", maxlength: 12, value: r.ccli_license, placeholder: "Your church's CCLI licence number", "aria-label": "CCLI licence number" });
  main.append(el("section.panel.tl-sec", el("h2", icon("shield"), " CCLI licence"),
    el("form.cm-inline-form", { onsubmit: async (e) => { e.preventDefault(); try { await api(`${C}/ccli/license`, { method: "POST", body: { ccli_license: lic.value } }); toast("Saved"); reload(); } catch (err) { toast(err.message); } } },
      lic, el("button", { type: "submit" }, "Save")),
    el("p.hint", "Keep it here for your CCLI reporting.")));
  const f = el("input", { type: "date", value: r.from, "aria-label": "From" }), t = el("input", { type: "date", value: r.to, "aria-label": "To" });
  main.append(el("section.panel.tl-sec", el("h2", icon("text"), " CCLI report"),
    el("p.hint", "Songs the band played, from your run sheets, with how many services used each. Copy them into your CCLI reporting yourself; Gather Bible doesn't send reports for you."),
    el("form.ck-range.sg-range", { onsubmit: (e) => { e.preventDefault(); go(songsHref(c, `&mode=ccli&from=${f.value}&to=${t.value}`), { replace: true }); } },
      el("label", el("span", "From"), f), el("label", el("span", "To"), t), el("button", { type: "submit" }, "Show")),
    el("p", el("strong", `${r.songs.length} songs`), ` in ${r.services} services`, r.missing ? el("span.hint", ` · ${r.missing} without a CCLI number`) : null),
    r.songs.length ? el("div.sg-table-wrap", el("table.sg-table", el("thead", el("tr", el("th", "Song"), el("th", "CCLI #"), el("th", { class: "n" }, "Used"))),
      el("tbody", r.songs.map((s) => el("tr", el("td", s.song_id ? el("a", { href: songLink(c, s.song_id) }, s.title) : s.title, s.authors ? el("small.hint", el("br"), s.authors) : null),
        el("td", s.ccli_number || el("span.hint", "—")), el("td", { class: "n" }, String(s.times_used))))))) : el("p.hint", "No songs on run sheets in these dates."),
    r.songs.length ? el("button.primary", { type: "button", onclick: () => {
      const a = el("a", { href: URL.createObjectURL(new Blob([ccliCsv(r)], { type: "text/csv" })), download: `ccli-report-${r.from}-to-${r.to}.csv` });
      document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    } }, icon("download"), " Download CSV") : null));
}

// =====================================================================  volunteer safety
// Background check status and child-safety training. Admins and kids check-in leaders only.
const SAFETY = { not_started: "Not started", submitted: "Submitted", cleared: "Cleared", not_cleared: "Not cleared", expired: "Expired" };
const SAFETY_CLASS = { not_started: "none", submitted: "pending", cleared: "accepted", not_cleared: "declined", expired: "declined" };

export async function safetyView(main, c) {
  const C = `/v1/churches/${c.id}/safety`;
  const d = await api(C);
  if (!document.querySelector(".ck-tabs")) main.append(el("p", el("a", { href: `${base(c)}&view=checkin` }, "← Kids check-in")));
  main.append(el("section.panel.tl-sec", el("h2", icon("shield"), " Volunteer safety"),
    el("p.sf-counts", el("span.tl-badge.accepted", `${d.counts.current} cleared`), " ", el("span.tl-badge.pending", `${d.counts.expiring} expiring in 30 days`), " ",
      el("span.tl-badge.declined", `${d.counts.missing} without a current check`)),
    el("p.hint", "Order background checks with your church's own provider (like Protect My Ministry). Record only the result here, never the report itself. Only church admins and kids check-in leaders see this page."),
    d.can_edit ? (() => {
      const sel = el("select", { "aria-label": "Background checks for kids teams" }, [["off", "Don't check"], ["warn", "Warn when scheduling"], ["block", "Require a current cleared check"]]
        .map(([k, l]) => el("option", { value: k, selected: d.require === k || null }, l)));
      sel.addEventListener("change", async () => { try { await api(`${C}/settings`, { method: "POST", body: { require: sel.value } }); toast("Saved"); } catch (err) { toast(err.message); } });
      return el("label.auth-field", el("span", "People serving on kids teams"), sel,
        el("small.hint", "Kids teams are teams that run check-in or are marked “Serves with children” in Teams. The schedule warns, or won't schedule someone, without a current cleared check."));
    })() : el("p.hint", d.require === "block" ? "Kids teams require a current cleared check." : d.require === "warn" ? "Scheduling warns when someone on a kids team has no current cleared check." : "")));
  const today = ymdLocal();
  const row = (p) => {
    const st = p.status;
    const info = el("div.sf-info", el("strong", p.name), " ", el("span.hint", "@" + p.handle), " ", el(`span.tl-badge.${SAFETY_CLASS[st]}`, SAFETY[st]),
      p.expiring ? el("span.tl-badge.pending", "Expires soon") : null,
      el("p.hint", [p.teams, p.provider, p.expires_on && `${p.expires_on < today ? "Expired" : "Expires"} ${dayText(p.expires_on)}`,
        p.training_on ? `Training ${dayText(p.training_on)}` : "No training recorded"].filter(Boolean).join(" · ")));
    if (!d.can_edit) return el("li.sf-person", info);
    return el("li.sf-person", info, safetyForm(C, p));
  };
  main.append(el("section.panel.tl-sec", el("h2", icon("people"), " People"),
    d.people.length ? el("ul.sf-list", d.people.map(row)) : el("p.hint", "Nobody on a kids team yet."),
    d.can_edit ? el("details.sf-add", el("summary", icon("plus"), " Add someone"), safetyForm(C, null)) : null));
}

function safetyForm(C, p) {
  const handle = p ? null : el("input", { type: "text", placeholder: "@handle", autocapitalize: "none", required: true, "aria-label": "Their handle" });
  const status = el("select", { "aria-label": "Background check status" }, Object.entries(SAFETY).map(([k, l]) => el("option", { value: k, selected: (p ? p.status : "not_started") === k || null }, l)));
  const provider = el("input", { type: "text", maxlength: 80, value: p ? p.provider : "", placeholder: "Provider, e.g. Protect My Ministry", "aria-label": "Provider" });
  const date = (label, v) => el("input", { type: "date", value: v || "", "aria-label": label });
  const done = date("Date completed", p && p.completed_on), exp = date("Expiry date", p && p.expires_on), tr = date("Child-safety training completed", p && p.training_on);
  const form = el("form.sf-form", { onsubmit: async (e) => {
    e.preventDefault();
    try { await api(C, { method: "POST", body: { handle: p ? p.handle : handle.value, status: status.value, provider: provider.value, completed_on: done.value, expires_on: exp.value, training_on: tr.value } }); toast("Saved"); reload(); }
    catch (err) { toast(err.message); }
  } }, handle, el("label", el("span", "Check"), status), provider,
    el("div.sf-dates", el("label", el("span", "Completed"), done), el("label", el("span", "Expires"), exp), el("label", el("span", "Training"), tr)),
    el("div.cm-inline-form", el("button.primary", { type: "submit" }, "Save"),
      p && p.updated_at ? el("button.linkbtn.cl-danger", { type: "button", onclick: async () => {
        if (!window.confirm(`Clear ${p.name}'s safety record?`)) return;
        try { await api(C, { method: "POST", body: { handle: p.handle, remove: true } }); reload(); } catch (err) { toast(err.message); }
      } }, "Clear record") : null));
  return p ? el("details.sf-edit", el("summary", icon("edit"), " Update"), form) : form;
}
