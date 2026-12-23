// Direct messages between friends: Community → Messages. A list of conversations (and friends to
// start one with), and a conversation that checks for new messages every few seconds while open.
import { el, clear, toast, icon } from "./util.js";
import { api } from "./account.js";
import { avatar } from "./avatar.js";
import { go } from "./main.js";

const initial = (n) => (n || "?").trim()[0].toUpperCase();
function when(iso) {
  const d = new Date(iso), s = (Date.now() - d) / 1000;
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export async function messagesTab(main, q) {
  const handle = q.get("with");
  return handle ? conversation(main, handle) : inbox(main);
}

async function inbox(main) {
  clear(main, el("p.hint", "Loading…"));
  let d, f;
  try { [d, f] = await Promise.all([api("/v1/messages"), api("/v1/friends")]); } catch (e) { clear(main, el("p.auth-msg.error", e.message)); return; }
  const talking = new Set(d.conversations.map((c) => c.with.handle));
  const others = (f.friends || []).filter((u) => !talking.has(u.handle));
  clear(main,
    el("section.panel.dm-list",
      el("h2", "Messages"),
      d.conversations.length ? el("ul.dm-convos", d.conversations.map((c) =>
        el("li", el("a.dm-convo", { href: `/community?tab=messages&with=${c.with.handle}`, "data-unread": c.unread ? "1" : null },
          avatar(c.with),
          el("span.dm-convo-text", el("strong", c.with.name), el("span.dm-convo-last", c.last.mine ? `You: ${c.last.body}` : c.last.body)),
          el("span.dm-convo-meta", el("span.hint", when(c.last.at)), c.unread ? el("span.dm-badge", String(c.unread)) : null)))))
        : el("p.hint", "No messages yet. Pick a friend below to start a conversation.")),
    others.length ? el("section.panel", el("h2", "Message a friend"),
      el("div.dm-friends", others.map((u) => el("a.btn", { href: `/community?tab=messages&with=${u.handle}` }, avatar(u), u.name))))
      : (f.friends || []).length ? null : el("section.panel", el("p", "You can message friends on Gather Bible. ", el("a", { href: "/community?tab=people" }, "Find friends"), ".")));
}

async function conversation(main, handle) {
  clear(main, el("p.hint", "Loading…"));
  let d;
  try { d = await api(`/v1/messages/${encodeURIComponent(handle)}`); }
  catch (e) { clear(main, el("section.panel", el("p.auth-msg.error", e.message), el("a.btn", { href: "/community?tab=messages" }, "All messages"))); return; }
  const list = el("ol.dm-thread", { "aria-live": "polite" });
  const seen = new Set();
  let lastId = 0;
  const bubble = (m) => el(m.mine ? "li.dm-msg.mine" : "li.dm-msg", el("p", m.body), el("span.dm-time", when(m.at), m.mine && m.read ? " · Seen" : ""));
  function add(ms) {
    for (const m of ms) { if (seen.has(m.id)) continue; seen.add(m.id); lastId = Math.max(lastId, m.id); list.appendChild(bubble(m)); }
    list.scrollTop = list.scrollHeight;
  }
  const text = el("textarea.dm-input", { rows: 1, maxlength: 4000, placeholder: `Message ${d.with.name}…`, "aria-label": `Message ${d.with.name}`,
    onkeydown: (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } } });
  const sendBtn = el("button.primary", { type: "submit" }, "Send");
  const form = el("form.dm-compose", { onsubmit: async (e) => {
    e.preventDefault();
    const body = text.value.trim();
    if (!body) return;
    sendBtn.disabled = true;
    try { const m = await api(`/v1/messages/${encodeURIComponent(handle)}`, { method: "POST", body: { body } }); text.value = ""; add([m]); }
    catch (err) { toast(err.message); }
    sendBtn.disabled = false; text.focus();
  } }, text, sendBtn);
  clear(main, el("section.panel.dm-panel",
    el("header.dm-head", el("a.btn.small", { href: "/community?tab=messages", "aria-label": "All messages" }, "‹ Messages"),
      avatar(d.with), el("div.dm-who", el("strong", d.with.name), el("span.cm-handle", " @" + d.with.handle)),
      el("a.dm-close", { href: "/community?tab=messages", "aria-label": "Close this conversation", title: "Close" }, icon("close"))),
    list, form));
  if (!d.messages.length) list.appendChild(el("li.dm-empty.hint", `Say hello to ${d.with.name}.`));
  add(d.messages);
  // New messages while the conversation is open.
  const timer = setInterval(async () => {
    if (!list.isConnected) return clearInterval(timer);
    if (document.visibilityState !== "visible") return;
    try { const r = await api(`/v1/messages/${encodeURIComponent(handle)}`); add(r.messages.filter((m) => m.id > lastId)); } catch (e) { /* offline */ }
  }, 5000);
  text.focus();
}

export function messageButton(u) { return ["Message", "", () => go(`/community?tab=messages&with=${u.handle}`)]; }
