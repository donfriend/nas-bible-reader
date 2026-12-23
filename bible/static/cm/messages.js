// Direct messages between friends, laid out like a messenger: Community → Messages.
// On a computer the chat list and the open chat sit side by side; on a phone they slide between
// each other in place (Back returns to the list). Nothing reloads the page: switching chats, starting
// a new one and sending all happen right here. The list and the open chat check for new messages
// every few seconds while the page is in front.
import { el, clear, toast, icon } from "./util.js";
import { api } from "./account.js";
import { avatar } from "./avatar.js";
import * as M from "./main.js";

const { go } = M;
const LIST_EVERY = 8000, CHAT_EVERY = 4000, GROUP_MS = 5 * 60e3, GAP_MS = 30 * 60e3;
const enc = encodeURIComponent;
// A paper plane for Send (the app's "send" icon is the share arrow).
const PLANE = '<svg class="ico" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false" fill="currentColor"><path d="M3.4 20.4 21 12 3.4 3.6l-.01 6.53L15 12 3.39 13.87z"/></svg>';
const phone = () => window.matchMedia("(max-width: 760px)").matches;

function when(iso) {
  const d = new Date(iso), s = (Date.now() - d) / 1000;
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (s < 6 * 86400) return d.toLocaleDateString(undefined, { weekday: "short" });
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
function stamp(iso) {
  const d = new Date(iso), today = new Date();
  const t = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (d.toDateString() === today.toDateString()) return t;
  if ((today - d) < 6 * 864e5) return `${d.toLocaleDateString(undefined, { weekday: "long" })} ${t}`;
  return `${d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: d.getFullYear() === today.getFullYear() ? undefined : "numeric" })} ${t}`;
}

export async function messagesTab(main, q) {
  const root = el("div.msn", { "data-view": q.get("with") ? "chat" : "list" });
  const list = el("aside.msn-list", { "aria-label": "Chats" });
  const chat = el("section.msn-chat", { "aria-label": "Conversation" });
  root.append(list, chat);
  clear(main, root);
  const col = main.closest(".cm"); if (col) col.classList.add("cm-msn");

  let convos = [], friends = [], open = null, search = "", picking = false;
  const timers = [];
  const alive = () => root.isConnected;

  // ---------------- the chat list ----------------
  const searchIn = el("input.msn-search", { type: "search", placeholder: "Search chats", "aria-label": "Search chats", autocomplete: "off",
    oninput: () => { search = searchIn.value.trim().toLowerCase(); drawList(); } });
  const newBtn = el("button.msn-icon-btn", { type: "button", "aria-label": "New message", title: "New message", onclick: () => { picking = !picking; drawList(); } }, icon("edit"));
  const items = el("ul.msn-items");
  list.append(el("header.msn-list-head", el("h2", "Chats"), newBtn), el("div.msn-search-wrap", icon("search"), searchIn), items);

  function drawList() {
    newBtn.setAttribute("aria-pressed", String(picking));
    const match = (u) => !search || u.name.toLowerCase().includes(search) || u.handle.toLowerCase().includes(search);
    if (picking) {
      const talking = new Set(convos.map((c) => c.with.handle));
      const people = friends.filter(match).sort((a, b) => (talking.has(a.handle) - talking.has(b.handle)) || a.name.localeCompare(b.name));
      clear(items, el("li.msn-items-label", "New message to…"),
        people.length ? people.map((u) => el("li", el("button.msn-item", { type: "button", onclick: () => { picking = false; openChat(u.handle, true); } },
          avatar(u), el("span.msn-item-text", el("strong", u.name), el("span.msn-item-last", "@" + u.handle)))))
          : el("li.msn-empty", friends.length ? "Nobody by that name." : el("span", "Add friends to message them. ", el("a", { href: "/community?tab=people&find=1" }, "Find people"))));
      return;
    }
    const shown = convos.filter((c) => match(c.with));
    if (!shown.length) {
      clear(items, el("li.msn-empty", convos.length ? "No chats match." : el("span", "No messages yet. ",
        el("button.msn-link", { type: "button", onclick: () => { picking = true; drawList(); } }, "Start a chat"), " with a friend.")));
      return;
    }
    clear(items, shown.map((c) => el("li", el("button.msn-item", { type: "button", "aria-current": open && open.handle === c.with.handle ? "true" : null,
      "data-unread": c.unread ? "1" : null, "aria-label": `${c.with.name}${c.unread ? `, ${c.unread} unread` : ""}: ${c.last.mine ? "You: " : ""}${c.last.body}`,
      onclick: () => openChat(c.with.handle, true) },
      avatar(c.with),
      el("span.msn-item-text", el("strong", c.with.name), el("span.msn-item-last", c.last.mine ? `You: ${c.last.body}` : c.last.body)),
      el("span.msn-item-meta", el("span.msn-item-time", when(c.last.at)), c.unread ? el("span.msn-dot", { "aria-hidden": "true" }) : null)))));
  }

  async function loadList() {
    try {
      const d = await api("/v1/messages");
      convos = d.conversations || [];
      // Reading a chat marks it read on the server; keep the open one quiet here too.
      if (open) for (const c of convos) if (c.with.handle === open.handle) c.unread = 0;
      drawList();
    } catch (e) { if (!convos.length) clear(items, el("li.msn-empty", e.message)); }
  }

  // ---------------- the open chat ----------------
  function emptyChat() {
    open = null;
    clear(chat, el("div.msn-placeholder", el("span.msn-placeholder-ic", icon("mail")), el("h2", "Your messages"),
      el("p.hint", "Pick a chat, or start a new one with a friend."),
      el("button.primary", { type: "button", onclick: () => { picking = true; drawList(); searchIn.focus(); } }, icon("edit"), " New message")));
  }

  async function openChat(handle, push) {
    if (open && open.handle === handle) { show("chat"); return; }
    if (push) {
      const href = `/community?tab=messages&with=${enc(handle)}`;
      if (phone() && root.dataset.view !== "chat") history.pushState({ msn: handle }, "", href);
      else history.replaceState({ msn: handle }, "", href);
    }
    const me = { handle, seen: new Set(), lastId: 0, firstId: 0, more: false, lastMineRead: false };
    open = me;
    drawList();
    show("chat");
    clear(chat, el("p.hint.msn-loading", "Loading…"));
    let d;
    try { d = await api(`/v1/messages/${enc(handle)}`); }
    catch (e) { if (open !== me) return; clear(chat, el("div.msn-placeholder", el("p.auth-msg.error", e.message))); return; }
    if (open !== me) return;
    me.with = d.with; me.more = d.more;

    const thread = el("ol.msn-thread", { "aria-live": "polite", "aria-relevant": "additions", "aria-label": `Messages with ${d.with.name}` });
    const scroller = el("div.msn-scroll", thread);
    const older = el("button.msn-older", { type: "button", hidden: !d.more, onclick: () => loadOlder() }, "Show earlier messages");
    scroller.prepend(older);
    me.thread = thread;

    const text = el("textarea.msn-input", { rows: 1, maxlength: 4000, placeholder: "Aa", "aria-label": `Message ${d.with.name}`,
      oninput: () => { grow(); sendBtn.disabled = !text.value.trim(); },
      onkeydown: (e) => { if (e.key === "Enter" && !e.shiftKey && !phone()) { e.preventDefault(); form.requestSubmit(); } } });
    const grow = () => { text.style.height = "auto"; text.style.height = `${Math.min(text.scrollHeight, 140)}px`; };
    const sendBtn = el("button.msn-send", { type: "submit", "aria-label": "Send", title: "Send", disabled: true });
    sendBtn.innerHTML = PLANE;
    const form = el("form.msn-compose", { onsubmit: async (e) => {
      e.preventDefault();
      const body = text.value.trim();
      if (!body) return;
      sendBtn.disabled = true;
      try {
        const m = await api(`/v1/messages/${enc(handle)}`, { method: "POST", body: { body } });
        text.value = ""; grow(); add(me, [m], true);
        const c = convos.find((x) => x.with.handle === handle);
        if (c) { c.last = { body: m.body, at: m.at, mine: true }; convos = [c, ...convos.filter((x) => x !== c)]; }
        else convos.unshift({ with: d.with, last: { body: m.body, at: m.at, mine: true }, unread: 0 });
        drawList();
      } catch (err) { toast(err.message); sendBtn.disabled = false; }
      text.focus();
    } }, text, sendBtn);

    const back = el("button.msn-back", { type: "button", "aria-label": "Back to chats", title: "Back to chats", onclick: () => {
      if (history.state && history.state.msn) history.back(); else backToList();
    } }, icon("back"));
    clear(chat,
      el("header.msn-chat-head", back,
        el("a.msn-who", { href: `/u/${d.with.handle}` }, avatar(d.with), el("span", el("strong", d.with.name), el("span.msn-handle", "@" + d.with.handle)))),
      scroller, form);
    if (!d.messages.length) thread.appendChild(el("li.msn-hello", avatar(d.with), el("strong", d.with.name), el("span.hint", `You're friends on Gather Bible. Say hello!`)));
    add(me, d.messages, true);
    if (!phone()) text.focus();

    async function loadOlder() {
      older.disabled = true;
      try {
        const r = await api(`/v1/messages/${enc(handle)}?before=${me.firstId}`);
        const h = scroller.scrollHeight;
        add(me, r.messages, false, true);
        scroller.scrollTop = scroller.scrollHeight - h;
        older.hidden = !r.more;
      } catch (e) { toast(e.message); }
      older.disabled = false;
    }
  }

  // Draw messages: bubbles grouped by sender, a time line when there's a gap, "Seen" under your last one.
  function add(me, ms, scroll, prepend = false) {
    const fresh = ms.filter((m) => !me.seen.has(m.id));
    if (!fresh.length && !prepend) { markSeen(me); return; }
    for (const m of fresh) me.seen.add(m.id);
    const all = [...(me.msgs || []), ...fresh].sort((a, b) => a.id - b.id);
    me.msgs = all;
    me.lastId = all.length ? all[all.length - 1].id : 0;
    me.firstId = all.length ? all[0].id : 0;
    const t = me.thread;
    const keep = t.querySelector(".msn-hello");
    const nearBottom = t.parentElement.scrollHeight - t.parentElement.scrollTop - t.parentElement.clientHeight < 120;
    clear(t);
    if (keep && !all.length) t.appendChild(keep);
    all.forEach((m, i) => {
      const prev = all[i - 1], next = all[i + 1];
      const gap = !prev || Date.parse(m.at) - Date.parse(prev.at) > GAP_MS;
      if (gap) t.appendChild(el("li.msn-stamp", { "aria-hidden": "false" }, stamp(m.at)));
      const startsGroup = gap || !prev || prev.mine !== m.mine || Date.parse(m.at) - Date.parse(prev.at) > GROUP_MS;
      const endsGroup = !next || next.mine !== m.mine || Date.parse(next.at) - Date.parse(m.at) > GROUP_MS || Date.parse(next.at) - Date.parse(m.at) > GAP_MS;
      const cls = `li.msn-msg${m.mine ? ".mine" : ".theirs"}${startsGroup ? ".first" : ""}${endsGroup ? ".last" : ""}`;
      t.appendChild(el(cls, { title: stamp(m.at) },
        !m.mine ? (endsGroup ? avatar(me.with, "msn-av") : el("span.msn-av-space", { "aria-hidden": "true" })) : null,
        el("p.msn-bubble", el("span.sr-only", m.mine ? "You: " : `${me.with.name}: `), m.body)));
    });
    const lastMine = [...all].reverse().find((m) => m.mine);
    if (lastMine && all[all.length - 1] === lastMine) t.appendChild(el("li.msn-status", lastMine.read ? el("span", avatar(me.with, "msn-seen-av"), " Seen") : "Sent"));
    if (scroll || nearBottom) requestAnimationFrame(() => { t.parentElement.scrollTop = t.parentElement.scrollHeight; });
    markSeen(me);
  }
  function markSeen(me) {
    const c = convos.find((x) => x.with.handle === me.handle);
    if (c && c.unread) { c.unread = 0; drawList(); import("./notify.js").then((n) => n.refresh()).catch(() => {}); }
  }

  // ---------------- phone: list ⇄ chat in place ----------------
  function show(which) { root.dataset.view = which; }
  function backToList() {
    show("list");
    if (phone()) { open = null; drawList(); }
    history.replaceState(null, "", "/community?tab=messages");
  }
  if (M.setSoftBack) M.setSoftBack(() => {
    if (!alive()) return false;
    const u = new URL(location.href);
    if (u.pathname !== "/community" || u.searchParams.get("tab") !== "messages") return false;
    const w = u.searchParams.get("with");
    if (w) openChat(w, false); else { show("list"); if (phone()) { open = null; drawList(); } else if (!open) emptyChat(); }
    return true;
  });

  // The typing bar stays above a phone's keyboard.
  const vv = window.visualViewport;
  const fit = () => { if (vv && alive()) root.style.setProperty("--msn-vvh", `${vv.height}px`); };
  if (vv) { vv.addEventListener("resize", fit); fit(); }

  // ---------------- polling while the page is in front ----------------
  timers.push(setInterval(() => {
    if (!alive()) { timers.forEach(clearInterval); if (vv) vv.removeEventListener("resize", fit); return; }
    if (document.visibilityState === "visible") loadList();
  }, LIST_EVERY));
  timers.push(setInterval(async () => {
    if (!alive() || !open || !open.thread || document.visibilityState !== "visible") return;
    const me = open;
    try {
      const r = await api(`/v1/messages/${enc(me.handle)}`);
      if (open !== me) return;
      // Pick up new messages, and "Seen" on yours.
      const byId = new Map((me.msgs || []).map((m) => [m.id, m]));
      let changed = false;
      for (const m of r.messages) { const o = byId.get(m.id); if (o && o.read !== m.read) { o.read = m.read; changed = true; } }
      const fresh = r.messages.filter((m) => m.id > me.lastId);
      if (fresh.length || changed) add(me, fresh, false);
    } catch (e) { /* offline for a moment */ }
  }, CHAT_EVERY));

  // ---------------- start ----------------
  emptyChat();
  clear(items, el("li.msn-empty", "Loading…"));
  const [, f] = await Promise.all([loadList(), api("/v1/friends").catch(() => ({ friends: [] }))]);
  friends = f.friends || [];
  drawList();
  const w = q.get("with");
  if (w) await openChat(w, false);
}

export function messageButton(u) { return ["Message", "", () => go(`/community?tab=messages&with=${u.handle}`)]; }
