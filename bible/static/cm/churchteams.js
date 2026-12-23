// A church's teams (worship team, pastoral team, care team...): who's on each, and what each may do
// for the church. Everyone in the church sees the teams; the church's admins make them and set what
// they may do; admins and a team's leads choose who's on it.
import { el, clear, toast, icon } from "./util.js";
import { api } from "./account.js";
import { avatar } from "./avatar.js";

const PERMS = [["can_post", "Post for the church", "Posts show the team and church name, with the poster's name small."],
  ["can_events", "Add church events", "And change or cancel the events the team added."],
  ["can_share", "Share with everyone", "The team's posts can go to everyone, not just the church."]];

export async function teamsView(main, c) {
  const C = `/v1/churches/${c.id}/teams`;
  const box = el("div.ct-teams");
  main.append(box);
  const draw = async () => {
    let d;
    try { d = await api(C); } catch (e) { clear(box, el("p.auth-msg.error", e.message)); return; }
    const make = () => {
      const name = el("input", { type: "text", maxlength: 60, placeholder: "Worship Team", "aria-label": "Team name", required: true });
      const about = el("input", { type: "text", maxlength: 300, placeholder: "What the team does (optional)", "aria-label": "What the team does" });
      const boxes = PERMS.map(([k, label]) => { const i = el("input", { type: "checkbox", checked: k === "can_post" ? true : null }); i.dataset.k = k; return el("label.ct-perm", i, el("span", label)); });
      return el("section.panel",
        el("h2", "New team"),
        el("form.ct-new", { onsubmit: async (e) => {
          e.preventDefault();
          const body = { name: name.value, about: about.value };
          for (const l of boxes) { const i = l.querySelector("input"); body[i.dataset.k] = i.checked; }
          try { await api(C, { method: "POST", body }); toast("Team made"); draw(); } catch (err) { toast(err.message); }
        } }, name, about, el("div.ct-perms", boxes), el("button.primary", { type: "submit" }, icon("plus"), " Make team")));
    };
    clear(box,
      el("p.hint", "Teams speak for the church: they can post as the church, add events and share, as the church's admins allow."),
      d.teams.length ? d.teams.map((t) => teamCard(C, t, d.can_manage, draw)) : el("section.panel", el("p.hint", d.can_manage ? "No teams yet. Make one for your worship team, pastoral team or care team." : "This church hasn't made any teams yet.")),
      d.can_manage ? make() : null);
  };
  await draw();
}

function teamCard(C, t, admin, redraw) {
  const set = (k) => async (e) => {
    try { await api(`${C}/${t.id}`, { method: "POST", body: { [k]: e.currentTarget.checked } }); toast("Saved"); } catch (err) { toast(err.message); e.currentTarget.checked = !e.currentTarget.checked; }
  };
  const member = (body, done) => async () => { try { await api(`${C}/${t.id}/members`, { method: "POST", body }); toast(done); redraw(); } catch (err) { toast(err.message); } };
  const handle = el("input", { type: "text", placeholder: "@handle", "aria-label": `Add someone to ${t.name}`, autocapitalize: "none", spellcheck: "false" });
  const role = admin ? el("select", { "aria-label": "As" }, el("option", { value: "member" }, "Member"), el("option", { value: "lead" }, "Lead")) : null;
  return el("section.panel.ct-team",
    el("div.ct-head", el("span.ct-ic", icon("people")), el("div", el("h3", t.name), t.about ? el("p.hint", t.about) : null),
      t.my_role ? el("span.cl-badge", t.my_role === "lead" ? "You lead it" : "You're on it") : null),
    admin ? el("div.ct-perms", PERMS.map(([k, label, hint]) => el("label.ct-perm", { title: hint }, el("input", { type: "checkbox", checked: t[k] ? true : null, onchange: set(k) }), el("span", label))))
      : el("p.hint", PERMS.filter(([k]) => t[k]).map(([, l]) => l).join(" · ") || "Can't post or add events yet"),
    el("ul.ct-members", t.members.map((m) => el("li", avatar(m), el("span", el("strong", m.name), m.role === "lead" ? el("span.hint", " · Lead") : null),
      t.can_manage_members && (admin || m.role !== "lead") ? el("button.linkbtn", { type: "button", onclick: member({ handle: m.handle, role: "remove" }, "Taken off the team") }, "Remove") : null,
      admin && m.role === "member" ? el("button.linkbtn", { type: "button", onclick: member({ handle: m.handle, role: "lead" }, "Made a lead") }, "Make lead") : null))),
    t.can_manage_members ? el("form.ct-add", { onsubmit: (e) => { e.preventDefault(); member({ handle: handle.value, role: role ? role.value : "member" }, "Added to the team")(); } },
      handle, role, el("button.small", { type: "submit" }, "Add")) : null,
    admin ? el("button.linkbtn.ct-del", { type: "button", onclick: async () => {
      if (!window.confirm(`Remove ${t.name}? Its posts and events stay, shown as the church's.`)) return;
      try { await api(`${C}/${t.id}`, { method: "DELETE" }); toast("Team removed"); redraw(); } catch (err) { toast(err.message); }
    } }, "Remove team") : null);
}
