// /churches/claim/<code>: a pastor takes over the page Gather Bible set up for their church.
// Sign in (or make a free account) first, confirm, and the church is yours to run.
import { el, clear, icon, toast } from "../util.js";
import { api, signedIn } from "../account.js";
import { go } from "../main.js";

export async function render(view, p) {
  const token = p.token;
  const here = `/churches/claim/${token}`;
  if (!signedIn()) {
    clear(view, el("section.panel.cc-page",
      el("span.cc-ic", icon("church")),
      el("h1", "Claim your church on Gather Bible"),
      el("p", "Someone from Gather Bible set up a page for your church. Sign in, or make a free account, and it's yours to run: events, posts, a prayer wall, sermon notes and more."),
      el("div.cc-acts", el("a.btn.primary", { href: `/signup?next=${encodeURIComponent(here)}` }, "Create a free account"),
        el("a.btn", { href: `/signin?next=${encodeURIComponent(here)}` }, "Sign in"))));
    return { title: "Claim your church" };
  }
  clear(view, el("p.hint", "Checking your code…"));
  let info;
  try { info = await api(`/v1/churches/claim/${encodeURIComponent(token)}`); }
  catch (e) { clear(view, el("section.panel.cc-page", el("h1", "Claim your church"), el("p.auth-msg.error", e.message))); return { title: "Claim your church" }; }
  if (info.state !== "ok") {
    clear(view, el("section.panel.cc-page", el("span.cc-ic", icon("church")), el("h1", info.state === "used" ? "Already claimed" : "This code doesn't work"),
      el("p", info.message), el("a.btn", { href: "/churches" }, "Find a church")));
    return { title: "Claim your church" };
  }
  const c = info.church;
  // No Community name yet: choose one here, then claim.
  let me = null;
  try { me = (await api("/v1/profile")).profile; } catch (e) { /* none */ }
  const name = el("input", { type: "text", maxlength: 60, placeholder: "Your name", "aria-label": "Your name", autocomplete: "name" });
  const handle = el("input", { type: "text", maxlength: 20, placeholder: "yourname", "aria-label": "@handle", autocapitalize: "none", spellcheck: "false",
    oninput: () => { handle.value = handle.value.toLowerCase().replace(/[^a-z0-9_]/g, ""); } });
  const sure = el("input", { type: "checkbox", id: "cc-sure" });
  const msg = el("p.auth-msg", { role: "status" });
  const btn = el("button.primary", { type: "submit" }, "Claim this church");
  clear(view, el("section.panel.cc-page",
    el("span.cc-ic", icon("church")),
    el("p.lamp-kicker", "Claim your church"),
    el("h1", c.name),
    c.address ? el("p.hint", c.address) : null,
    el("form.cc-form", { onsubmit: async (e) => {
      e.preventDefault(); msg.textContent = "";
      if (!sure.checked) { msg.className = "auth-msg error"; msg.textContent = "Please confirm you're a pastor or leader of this church."; return; }
      btn.disabled = true;
      try {
        if (!me) await api("/v1/profile", { method: "POST", body: { name: name.value, handle: handle.value } });
        const r = await api(`/v1/churches/claim/${encodeURIComponent(token)}`, { method: "POST", body: { confirm: true } });
        welcome(view, r);
      } catch (err) { msg.className = "auth-msg error"; msg.textContent = err.message; btn.disabled = false; }
    } },
      me ? null : el("div.cc-fields", el("p.hint", "First, how people will see you in Community:"),
        el("label.auth-field", el("span", "Your name"), name), el("label.auth-field", el("span", "@handle"), handle)),
      el("label.cc-sure", sure, el("span", `I'm a pastor or leader of ${c.name}, and I'll look after its page.`)),
      btn, msg)));
  return { title: "Claim your church" };
}

function welcome(view, r) {
  toast(`${r.name} is yours`);
  const base = `/community?tab=church&church=${r.id}`;
  const step = (ic, title, sub, href) => el("a.cc-step", { href }, el("span.tile-ic", icon(ic)), el("span", el("strong", title), el("span.hint", sub)));
  clear(view, el("section.panel.cc-page",
    el("span.cc-ic.is-done", icon("check")),
    el("h1", `Welcome to ${r.name} on Gather Bible`),
    el("p", "You're the church's admin now. Here's where to start:"),
    el("div.cc-steps",
      step("calendar", "Add an event", "Services, potlucks, small groups", `${base}&view=events`),
      step("edit", "Post to your church", "News, encouragement, prayer requests", `${base}&view=feed`),
      step("gear", "Church settings", `Service times, address, who can join. Join code: ${r.code}`, `${base}&manage=1`),
      step("share", "Invite your people", "Share your church's link or code", `${base}&manage=1`)),
    r.listed ? el("p.hint", "Your church now shows in Find a church, so people nearby can join. You can change that in Church settings.") : null,
    el("div.cc-acts",
      el("a.btn.primary", { href: base, onclick: (e) => { e.preventDefault(); go(base); } }, "Open your church"),
      el("button.btn", { type: "button", onclick: async () => { const T = await import("../tour.js"); T.start(T.churchTour(r.id)); } }, icon("sparkle"), " Take a tour of your page")),
    el("p.hint", el("a", { href: "/for-churches" }, "Everything Gather Bible gives your church"), ".")));
}
