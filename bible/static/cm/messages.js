// Direct messages between friends, laid out like a messenger: Community → Messages.
// On a computer the chat list and the open chat sit side by side; on a phone they slide between
// each other in place (Back returns to the list). Nothing reloads the page: switching chats, starting
// a new one and sending all happen right here. The list and the open chat check for new messages
// every few seconds while the page is in front.
import { el, clear, toast, icon } from "./util.js";
import { api, API, token } from "./account.js";
import { avatar } from "./avatar.js";
import * as M from "./main.js";

const { go } = M;
const MESSAGE_EMOJI = ["❤️", "👍", "😂", "😮", "😢", "🙏", "🙌", "🔥"];
const LIST_EVERY = 8000, GROUP_MS = 5 * 60e3, GAP_MS = 30 * 60e3;
const enc = encodeURIComponent;
// A paper plane for Send (the app's "send" icon is the share arrow).
const PLANE = '<svg class="ico" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false" fill="currentColor"><path d="M3.4 20.4 21 12 3.4 3.6l-.01 6.53L15 12 3.39 13.87z"/></svg>';
const phone = () => window.matchMedia("(max-width: 760px)").matches;
// A chat is a friend's @handle, or "g:12" for a group chat.
const isGroup = (k) => /^g:\d+$/.test(String(k));
const ep = (k) => isGroup(k) ? `/v1/groupchats/${String(k).slice(2)}` : `/v1/messages/${enc(k)}`;

// Pictures and files in chats are fetched with your sign-in, then shown from memory.
const blobs = new Map();
function fileBlob(key) {
  if (!blobs.has(key)) blobs.set(key, token().then((t) => fetch(`${API}/v1/messages/file/${key}`, { headers: { Authorization: "Bearer " + t } }))
    .then((r) => { if (!r.ok) throw new Error("gone"); return r.blob(); }).then((b) => URL.createObjectURL(b)).catch((e) => { blobs.delete(key); throw e; }));
  return blobs.get(key);
}
const kb = (n) => n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
// A video in a chat: a tile that opens a full-screen player with a close button. While the server is
// still making it smaller it says so, and checks again every few seconds.
function videoView(f) {
  const tile = el("button.msn-video", { type: "button", "aria-label": `Play ${f.name}` });
  // Ready: a still from the video with a play button over it (a plain tile until the still arrives).
  const ready = () => {
    tile.classList.add("img-loading");
    clear(tile, el("span.msn-video-play", { "aria-hidden": "true" }, "▶"));
    token().then((t) => fetch(`${API}/v1/messages/file/${f.key}?thumb=1`, { headers: { Authorization: "Bearer " + t } }))
      .then((r) => { if (!r.ok) throw new Error("no thumb"); return r.blob(); })
      .then((b) => { const img = el("img.msn-video-thumb", { alt: "", src: URL.createObjectURL(b), onload: () => { tile.classList.remove("img-loading"); tile.classList.add("has-thumb"); } }); tile.prepend(img); })
      .catch(() => { tile.classList.remove("img-loading"); tile.append(el("span.msn-video-name", f.name)); });
  };
  let waiting = f.status === "processing";
  if (waiting) {
    clear(tile, el("span.msn-video-play.is-wait", { "aria-hidden": "true" }, "⏳"), el("span.msn-video-name", "Preparing video…"));
    const check = async () => {
      if (!tile.isConnected) return;
      try {
        const t = await token();
        const r = await fetch(`${API}/v1/messages/file/${f.key}`, { method: "GET", headers: { Authorization: "Bearer " + t, Range: "bytes=0-0" } });
        if (r.ok) { waiting = false; ready(); return; }
        if (r.status === 409) { const d = await r.json().catch(() => ({})); if (d.error && d.error.code === "video_failed") { clear(tile, el("span.msn-video-name", "That video couldn't be prepared.")); return; } }
      } catch (e) { /* try again */ }
      setTimeout(check, 6000);
    };
    setTimeout(check, 4000);
  } else ready();
  tile.addEventListener("click", () => { if (!waiting) playVideo(f); });
  return tile;
}
async function playVideo(f) {
  const close = el("button.msn-player-x", { type: "button", "aria-label": "Close video" }, "×");
  const video = el("video.msn-player-video", { controls: true, autoplay: true, playsinline: true, preload: "auto" });
  const note = el("p.msn-player-note", "Loading video…");
  const box = el("div.msn-player", { role: "dialog", "aria-modal": "true", "aria-label": f.name }, close, video, note);
  const done = () => { video.pause(); box.remove(); document.removeEventListener("keydown", esc); document.documentElement.classList.remove("msn-player-open"); };
  const esc = (e) => { if (e.key === "Escape") done(); };
  close.addEventListener("click", done);
  document.addEventListener("keydown", esc);
  document.documentElement.classList.add("msn-player-open");
  document.body.appendChild(box);
  close.focus();
  // Streams straight into the player (a short-lived link), so it starts playing right away.
  try {
    const { url } = await api(`/v1/messages/file/${f.key}/link`);
    video.src = API + url;
    video.addEventListener("playing", () => note.remove(), { once: true });
    video.addEventListener("error", () => { note.textContent = "That video isn't available."; }, { once: true });
    video.play().catch(() => {});
  } catch (e) { note.textContent = "That video isn't available."; }
}
// Upload a video as it is; the server makes it smaller. Reports progress (0-1) as it goes.
function uploadVideo(file, onProgress) {
  return token().then((t) => new Promise((res, rej) => {
    const x = new XMLHttpRequest();
    x.open("POST", `${API}/v1/messages/video`);
    x.setRequestHeader("Authorization", "Bearer " + t);
    x.setRequestHeader("Content-Type", file.type || "video/mp4");
    x.setRequestHeader("X-File-Name", encodeURIComponent(file.name || "video.mp4"));
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
    x.onload = () => { let d = {}; try { d = JSON.parse(x.responseText); } catch (e) { /* not JSON */ }
      if (x.status >= 200 && x.status < 300) res(d); else rej(new Error((d.error && d.error.message) || "The video didn't upload. Please try again.")); };
    x.onerror = () => rej(new Error("The video didn't upload. Check your connection and try again."));
    x.send(file);
  }));
}
const isVideo = (f) => /^video\//.test(f.type || "") || /\.(mov|mp4|m4v|webm|3gp)$/i.test(f.name || "");
const VIDEO_MAX = 250 * 1024 * 1024;

function fileView(f) {
  if (/^video\//.test(f.mime)) return videoView(f);
  if (/^image\//.test(f.mime)) {
    const img = el("img.msn-img", { alt: "", loading: "lazy", onload: () => a.classList.remove("img-loading") });
    const a = el("a.msn-file-img.img-loading", { href: "#", "aria-label": "Open picture", onclick: async (e) => { e.preventDefault(); try { window.open(await fileBlob(f.key), "_blank", "noopener"); } catch (err) { toast("That picture isn't available."); } } }, img);
    fileBlob(f.key).then((u) => { img.src = u; }).catch(() => { a.replaceWith(el("span.msn-file", "Picture not available")); });
    return a;
  }
  return el("button.msn-file", { type: "button", onclick: async () => {
    try { const u = await fileBlob(f.key); const a = el("a", { href: u, download: f.name }); document.body.appendChild(a); a.click(); a.remove(); }
    catch (e) { toast("That file isn't available."); }
  } }, icon("download"), el("span.msn-file-name", f.name), el("span.msn-file-size", kb(f.size)));
}
// A picture from the camera roll, made smaller before it's sent (most phone photos are 3-5 MB).
async function shrink(file) {
  if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type) || file.size < 400 * 1024) return file;
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    const b = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.85));
    return b ? new File([b], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : file;
  } catch (e) { return file; }
}
const toB64 = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).replace(/^data:[^,]*,/, "")); r.onerror = rej; r.readAsDataURL(file); });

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
  const vv = window.visualViewport;
  let lockedY = null;   // the page's scroll position while an open chat holds the screen (phones)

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
      clear(items, friends.length >= 2 ? el("li", el("button.msn-item.msn-newgroup", { type: "button", onclick: () => { picking = false; drawList(); newGroup(); } },
          el("span.acct-badge.msn-group-ic", icon("people")), el("span.msn-item-text", el("strong", "New group"), el("span.msn-item-last", "Chat with a few friends at once")))) : null,
        el("li.msn-items-label", "New message to…"),
        people.length ? people.map((u) => el("li", el("button.msn-item", { type: "button", onclick: () => { picking = false; openChat(u.handle, true); } },
          avatar(u), el("span.msn-item-text", el("strong", u.name), el("span.msn-item-last", "@" + u.handle)))))
          : el("li.msn-empty", friends.length ? "Nobody by that name." : el("span", "Add friends to message them. ", el("a", { href: "/community?tab=people&find=1" }, "Find people"))));
      return;
    }
    const shown = convos.filter((c) => match(c.with) || (c.group && c.group.members.some(match)));
    if (!shown.length) {
      clear(items, el("li.msn-empty", convos.length ? "No chats match." : el("span", "No messages yet. ",
        el("button.msn-link", { type: "button", onclick: () => { picking = true; drawList(); } }, "Start a chat"), " with a friend.")));
      return;
    }
    clear(items, shown.map((c) => el("li", el("button.msn-item", { type: "button", "aria-current": open && open.handle === c.with.handle ? "true" : null,
      "data-unread": c.unread ? "1" : null, "aria-label": `${c.with.name}${c.unread ? `, ${c.unread} unread` : ""}: ${c.last.mine ? "You: " : ""}${c.last.body}`,
      onclick: () => openChat(c.with.handle, true) },
      c.group ? groupFace(c.group) : avatar(c.with),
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
    try { d = await api(ep(handle)); if (d.group) d.with = { handle, name: d.group.title, av: null }; }
    catch (e) { if (open !== me) return; clear(chat, el("div.msn-placeholder", el("p.auth-msg.error", e.message))); return; }
    if (open !== me) return;
    me.with = d.with; me.more = d.more; me.group = d.group || null;

    const thread = el("ol.msn-thread", { "aria-live": "polite", "aria-relevant": "additions", "aria-label": `Messages with ${d.with.name}` });
    const typingRow = el("div.msn-typing", { hidden: true, "aria-live": "polite" }, avatar(d.with, "msn-av"), el("span.msn-dots", { "aria-label": `${d.with.name} is typing` }, el("i"), el("i"), el("i")));
    const scroller = el("div.msn-scroll", thread, typingRow);
    me.typingRow = typingRow;
    const older = el("button.msn-older", { type: "button", hidden: !d.more, onclick: () => loadOlder() }, "Show earlier messages");
    scroller.prepend(older);
    me.thread = thread;

    const text = el("textarea.msn-input", { rows: 1, maxlength: 4000, placeholder: "Aa", "aria-label": `Message ${d.with.name}`,
      oninput: () => { grow(); canSend(); tellTyping(); },
      onkeydown: (e) => { if (e.key === "Enter" && !e.shiftKey && !phone()) { e.preventDefault(); form.requestSubmit(); } } });
    // "Typing…" for your friend: at most every 3 seconds while you type, nothing stored.
    let typedAt = 0;
    const tellTyping = () => {
      if (!text.value.trim() || Date.now() - typedAt < 3000) return;
      typedAt = Date.now();
      api(`${ep(handle)}/typing`, { method: "POST", body: {} }).catch(() => {});
    };
    const grow = () => { text.style.height = "auto"; text.style.height = `${Math.min(text.scrollHeight, 140)}px`; };
    const sendBtn = el("button.msn-send", { type: "submit", "aria-label": "Send", title: "Send", disabled: true });
    sendBtn.innerHTML = PLANE;
    // Pictures and files: chosen with the paperclip, shown above the box until sent.
    let pending = [];
    const tray = el("div.msn-tray", { hidden: true });
    const canSend = () => { sendBtn.disabled = (!text.value.trim() && !pending.length) || pending.some((f) => f.video && !f.key); };
    const drawTray = () => {
      tray.hidden = !pending.length;
      clear(tray, pending.map((f, i) => f.video
        ? el("span.msn-chip.is-video", el("span.msn-chip-ic", "🎬"), el("span", f.error ? f.error : f.key ? f.file.name : `Uploading ${Math.round((f.progress || 0) * 100)}%`),
          f.key || f.error ? null : el("span.msn-chip-bar", el("span", { style: `width:${Math.round((f.progress || 0) * 100)}%` })),
          el("button", { type: "button", "aria-label": `Remove ${f.file.name}`, onclick: () => { pending.splice(i, 1); drawTray(); canSend(); } }, "×"))
        : /^image\//.test(f.type) ? el("span.msn-chip.is-photo", el("img", { src: URL.createObjectURL(f), alt: "" }), el("button", { type: "button", "aria-label": "Remove picture", onclick: () => { pending.splice(i, 1); drawTray(); canSend(); } }, "×"))
        : el("span.msn-chip", icon("note"), el("span", f.name), el("button", { type: "button", "aria-label": `Remove ${f.name}`, onclick: () => { pending.splice(i, 1); drawTray(); canSend(); } }, "×"))));
    };
    const addVideo = (file) => {
      if (file.size > VIDEO_MAX) { toast("Videos can be up to 250 MB."); return; }
      const v = { video: true, file, progress: 0, key: null, error: null };
      pending.push(v);
      let last = 0;
      uploadVideo(file, (p) => { v.progress = p; if (Date.now() - last > 250) { last = Date.now(); drawTray(); } })
        .then((d) => { v.key = d.key; v.size = d.size; drawTray(); canSend(); })
        .catch((err) => { v.error = err.message; drawTray(); canSend(); toast(err.message); });
    };
    const picker = el("input", { type: "file", multiple: true, hidden: true,
      accept: "image/*,application/pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,audio/*,video/*",
      onchange: async () => {
        for (const f of [...picker.files]) {
          if (pending.length >= 4) { toast("Up to 4 at a time."); break; }
          if (isVideo(f)) addVideo(f); else pending.push(await shrink(f));
        }
        picker.value = "";
        if (pending.filter((f) => !f.video).reduce((n, f) => n + f.size, 0) > 4 * 1024 * 1024) { toast("That's more than 4 MB. Try fewer or smaller files."); pending.pop(); }
        drawTray(); canSend();
      } });
    const attach = el("button.msn-attach", { type: "button", "aria-label": "Add a picture, video or file", title: "Add a picture, video or file", onclick: () => picker.click() }, icon("plus"));
    const form = el("form.msn-compose", { onsubmit: async (e) => {
      e.preventDefault();
      const body = text.value.trim();
      if (!body && !pending.length) return;
      if (pending.some((f) => f.video && !f.key)) { toast("Wait for the video to finish uploading."); return; }
      sendBtn.disabled = true;
      const busy = pending.length > 0;
      if (busy) { tray.classList.add("is-sending"); sendBtn.classList.add("is-busy"); }
      try {
        const files = await Promise.all(pending.filter((f) => !f.error).map(async (f) => f.video ? { upload: f.key } : ({ name: f.name, mime: f.type || "application/octet-stream", data: await toB64(f) })));
        const m = await api(ep(handle), { method: "POST", body: { body, files: files.length ? files : undefined } });
        text.value = ""; grow(); pending = []; drawTray(); add(me, [m], true); typedAt = 0;
        const shownBody = m.body || ((m.files || []).some((x) => /^video\//.test(x.mime)) ? "🎬 Video" : "📎 Attachment");
        const c = convos.find((x) => x.with.handle === handle);
        if (c) { c.last = { body: shownBody, at: m.at, mine: true }; convos = [c, ...convos.filter((x) => x !== c)]; }
        else convos.unshift({ with: d.with, group: d.group, last: { body: shownBody, at: m.at, mine: true }, unread: 0 });
        drawList();
      } catch (err) { toast(err.message); }
      tray.classList.remove("is-sending"); sendBtn.classList.remove("is-busy");
      canSend();
      text.focus();
    } }, attach, picker, text, sendBtn);

    const back = el("button.msn-back", { type: "button", "aria-label": "Back to chats", title: "Back to chats", onclick: () => {
      if (history.state && history.state.msn) history.back(); else backToList();
    } }, icon("back"));
    clear(chat,
      el("header.msn-chat-head", back,
        d.group
          ? el("button.msn-who.msn-who-group", { type: "button", onclick: () => groupInfo(me) }, groupFace(d.group), el("span", el("strong", d.group.title),
            el("span.msn-handle", `${d.group.members.length + 1} people · Tap for details`)))
          : el("a.msn-who", { href: `/u/${d.with.handle}` }, avatar(d.with), el("span", el("strong", d.with.name), el("span.msn-handle", "@" + d.with.handle)))),
      scroller, tray, form);
    if (!d.messages.length && !d.group) thread.appendChild(el("li.msn-hello", avatar(d.with), el("strong", d.with.name), el("span.hint", `You're friends on Gather Bible. Say hello!`)));
    add(me, d.messages, true);
    if (!phone()) text.focus();

    async function loadOlder() {
      older.disabled = true;
      try {
        const r = await api(`${ep(handle)}?before=${me.firstId}`);
        const h = scroller.scrollHeight;
        add(me, r.messages, false, true);
        scroller.scrollTop = scroller.scrollHeight - h;
        older.hidden = !r.more;
      } catch (e) { toast(e.message); }
      older.disabled = false;
    }
  }

  // ---------------- group chats ----------------
  function groupFace(g) {
    const two = (g.members || []).slice(0, 2);
    if (two.length < 2) return el("span.acct-badge.msn-group-ic", icon("people"));
    return el("span.msn-group-face", avatar(two[0]), avatar(two[1]));
  }
  async function newGroup() {
    const { sheet } = await import("./everyday.js");
    const box = sheet("New group");
    const name = el("input", { type: "text", maxlength: 60, placeholder: "Name (optional), e.g. Small group", "aria-label": "Group name" });
    const chosen = new Set();
    const make = el("button.primary", { type: "button", disabled: true, onclick: async () => {
      make.disabled = true;
      try {
        const g = await api("/v1/groupchats", { method: "POST", body: { name: name.value, members: [...chosen] } });
        box.close(); await loadList(); openChat(`g:${g.id}`, true);
      } catch (e) { toast(e.message); make.disabled = false; }
    } }, "Start chat");
    const list = el("div.msn-pick", friends.map((f) => {
      const cb = el("input", { type: "checkbox", onchange: () => { cb.checked ? chosen.add(f.handle) : chosen.delete(f.handle); make.disabled = chosen.size < 2; make.textContent = chosen.size >= 2 ? `Start chat with ${chosen.size}` : "Choose 2 or more"; } });
      return el("label.msn-pick-row", cb, avatar(f), el("span", el("strong", f.name), el("span.hint", "@" + f.handle)));
    }));
    make.textContent = "Choose 2 or more";
    box.body.append(el("label.field", el("span", "Group name"), name), el("p.hint", "Choose friends to chat with together."), list);
    box.foot.appendChild(make);
  }
  async function groupInfo(me) {
    const g = me.group; if (!g) return;
    const { sheet } = await import("./everyday.js");
    const box = sheet(g.title);
    const name = el("input", { type: "text", maxlength: 60, value: g.name || "", placeholder: "Give the chat a name", "aria-label": "Chat name" });
    box.body.append(
      el("form.msn-rename", { onsubmit: async (e) => { e.preventDefault(); try { await api(`${ep(me.handle)}/name`, { method: "POST", body: { name: name.value } }); toast("Name saved"); box.close(); open = null; openChat(me.handle, false); loadList(); } catch (err) { toast(err.message); } } },
        name, el("button.small", { type: "submit" }, "Save")),
      el("h3", `${g.members.length + 1} people`),
      el("ul.msn-members", el("li", el("span.hint", "You")), g.members.map((u) => el("li", el("a", { href: `/u/${u.handle}` }, avatar(u), el("span", u.name))))));
    const others = friends.filter((f) => !g.members.some((m) => m.handle === f.handle));
    if (others.length) {
      const sel = el("select", { "aria-label": "Add a friend" }, el("option", { value: "" }, "Add a friend…"), others.map((f) => el("option", { value: f.handle }, f.name)));
      box.body.append(el("div.msn-add", sel, el("button.small", { type: "button", onclick: async () => {
        if (!sel.value) return;
        try { await api(`${ep(me.handle)}/members`, { method: "POST", body: { add: [sel.value] } }); toast("Added"); box.close(); open = null; openChat(me.handle, false); loadList(); } catch (err) { toast(err.message); }
      } }, "Add")));
    }
    box.foot.appendChild(el("button.btn.danger", { type: "button", onclick: async () => {
      if (!window.confirm("Leave this group chat? You won't see new messages.")) return;
      try { await api(`${ep(me.handle)}/leave`, { method: "POST", body: {} }); box.close(); backToList(); loadList(); } catch (err) { toast(err.message); }
    } }, "Leave chat"));
  }

  // Down to the newest message. Phones finish laying out the chat (and the keyboard) a moment later,
  // so this is done again shortly after, unless the reader has started scrolling up.
  function toBottom(sc) {
    if (!sc) return;
    const go = () => { sc.scrollTop = sc.scrollHeight; };
    go(); requestAnimationFrame(go);
    const t0 = Date.now();
    for (const ms of [80, 200, 400, 800]) setTimeout(() => { if (Date.now() - (sc._touchedAt || 0) > 1000 || (sc._touchedAt || 0) < t0) go(); }, ms);
    if (!sc._watch) {
      sc._watch = true;
      sc.addEventListener("touchstart", () => { sc._touchedAt = Date.now(); }, { passive: true });
      sc.addEventListener("wheel", () => { sc._touchedAt = Date.now(); }, { passive: true });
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
      if (m.system) { t.appendChild(el("li.msn-stamp.msn-note", m.body)); return; }
      const who = m.from && m.from.handle ? m.from : me.with;
      const sameSender = prev && !prev.system && prev.mine === m.mine && (!me.group || (prev.from && prev.from.handle) === (m.from && m.from.handle));
      const nextSame = next && !next.system && next.mine === m.mine && (!me.group || (next.from && next.from.handle) === (m.from && m.from.handle));
      const first2 = startsGroup || !sameSender, last2 = endsGroup || !nextSame;
      const cls = `li.msn-msg${m.mine ? ".mine" : ".theirs"}${first2 ? ".first" : ""}${last2 ? ".last" : ""}`;
      const files = (m.files || []).map(fileView);
      const col = el("div.msn-col",
          me.group && !m.mine && first2 ? el("span.msn-from", who.name) : null,
          files.length ? el("div.msn-files", files) : null,
          m.body ? el("p.msn-bubble", el("span.sr-only", m.mine ? "You: " : `${who.name}: `), m.body) : null,
          reactionPills(me, m));
      const row = el(cls + ((m.reactions || []).length ? ".has-reacts" : ""), { title: stamp(m.at) },
        !m.mine ? (last2 ? avatar(who, "msn-av") : el("span.msn-av-space", { "aria-hidden": "true" })) : null,
        col, el("button.msn-react-btn", { type: "button", "aria-label": "React", title: "React", onclick: (e) => { e.stopPropagation(); reactBar(me, m, col); } }, "☺"));
      holdToReact(col, () => reactBar(me, m, col));
      t.appendChild(row);
    });
    const lastMine = [...all].reverse().find((m) => m.mine);
    if (!me.group && lastMine && all[all.length - 1] === lastMine) t.appendChild(el("li.msn-status", lastMine.read ? el("span", avatar(me.with, "msn-seen-av"), " Seen") : "Sent"));
    if (scroll || nearBottom) toBottom(t.parentElement);
    markSeen(me);
  }
  // Reactions (tapbacks): hold a message, or use the smiley beside it, to pick one; the same one again takes it off.
  function reactionPills(me, m) {
    const list = m.reactions || [];
    if (!list.length) return null;
    return el("div.msn-reacts", list.map((r) => el(`button.msn-react${r.mine ? ".is-mine" : ""}`, { type: "button",
      title: [r.mine ? "You" : null, ...r.names].filter(Boolean).join(", "),
      "aria-label": `${r.emoji} ${r.count}${r.mine ? ", including you" : ""}`, onclick: (e) => { e.stopPropagation(); sendReact(me, m, r.mine ? null : r.emoji); } },
      r.emoji, r.count > 1 ? el("span", String(r.count)) : null)));
  }
  async function sendReact(me, m, emoji) {
    try {
      const r = await api("/v1/messages/react", { method: "POST", body: { kind: me.group ? "group" : "dm", id: m.id, emoji } });
      const o = (me.msgs || []).find((x) => x.id === m.id);
      if (o) { o.reactions = r.reactions; add(me, [], false, true); }
    } catch (err) { toast(err.message); }
  }
  function reactBar(me, m, anchor) {
    document.querySelectorAll(".msn-react-bar").forEach((x) => x.remove());
    const mine = (m.reactions || []).find((r) => r.mine);
    const bar = el("div.msn-react-bar", { role: "menu", "aria-label": "React to this message" }, MESSAGE_EMOJI.map((e) =>
      el(`button${mine && mine.emoji === e ? ".is-mine" : ""}`, { type: "button", role: "menuitem", "aria-label": `React ${e}`, onclick: (ev) => { ev.stopPropagation(); bar.remove(); sendReact(me, m, mine && mine.emoji === e ? null : e); } }, e)));
    anchor.prepend(bar);
    if (navigator.vibrate) try { navigator.vibrate(8); } catch (e) { /* not allowed */ }
    const away = (ev) => { if (!bar.contains(ev.target)) { bar.remove(); document.removeEventListener("pointerdown", away, true); } };
    setTimeout(() => document.addEventListener("pointerdown", away, true), 0);
  }
  function holdToReact(node, fn) {
    let t = null, x = 0, y = 0;
    node.addEventListener("pointerdown", (e) => { if (e.pointerType === "mouse") return; x = e.clientX; y = e.clientY; t = setTimeout(() => { t = null; node._held = Date.now(); fn(); }, 450); });
    const stop = () => { if (t) { clearTimeout(t); t = null; } };
    node.addEventListener("pointerup", stop); node.addEventListener("pointercancel", stop);
    node.addEventListener("pointermove", (e) => { if (t && Math.hypot(e.clientX - x, e.clientY - y) > 10) stop(); });
    node.addEventListener("contextmenu", (e) => { if (node._held && Date.now() - node._held < 1500) e.preventDefault(); });
    node.addEventListener("click", (e) => { if (node._held && Date.now() - node._held < 600) { e.preventDefault(); e.stopPropagation(); } }, true);
    node.addEventListener("dblclick", (e) => { e.preventDefault(); fn(); });
  }
  function markSeen(me) {
    const c = convos.find((x) => x.with.handle === me.handle);
    if (c && c.unread) { c.unread = 0; drawList(); import("./notify.js").then((n) => n.refresh()).catch(() => {}); }
  }

  // ---------------- phone: list ⇄ chat in place ----------------
  function show(which) { root.dataset.view = which; lock(which === "chat" && phone()); }
  // On a phone an open chat is a locked full-screen panel: the page behind can't scroll or bounce,
  // even when the keyboard opens (iOS scrolls the page to make room; we pin it back at the top).
  function lock(on) {
    const h = document.documentElement;
    if (on && lockedY === null) {
      lockedY = window.scrollY;
      document.body.style.top = `-${lockedY}px`;
      h.classList.add("msn-lock");
      fit();
    } else if (!on && lockedY !== null) {
      h.classList.remove("msn-lock");
      document.body.style.top = "";
      window.scrollTo(0, lockedY);
      lockedY = null;
    }
  }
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

  // The typing bar stays right on top of a phone's keyboard: the panel is exactly the visible area.
  function fit() {
    if (!vv || !alive()) return;
    const sc = chat.querySelector(".msn-scroll"), atBottom = sc && sc.scrollHeight - sc.scrollTop - sc.clientHeight < 60;
    if (atBottom) requestAnimationFrame(() => { sc.scrollTop = sc.scrollHeight; });
    root.style.setProperty("--msn-vvh", `${vv.height}px`);
    root.style.setProperty("--msn-vvt", `${vv.offsetTop}px`);
    if (lockedY !== null && window.scrollY) window.scrollTo(0, 0);
  }
  if (vv) { vv.addEventListener("resize", fit); vv.addEventListener("scroll", fit); fit(); }
  // When the keyboard opens, iOS slides the whole page up; put it back so only the messages scroll.
  chat.addEventListener("focusin", () => { if (!phone()) return; for (const t of [0, 60, 250, 500]) setTimeout(() => { window.scrollTo(0, 0); fit(); }, t); });
  chat.addEventListener("focusout", () => setTimeout(fit, 60));
  // Only the message list scrolls: swipes anywhere else in the open chat do nothing.
  chat.addEventListener("touchmove", (e) => {
    if (!phone() || root.dataset.view !== "chat") return;
    const sc = e.target.closest && e.target.closest(".msn-scroll, .msn-input");
    if (!sc || sc.scrollHeight <= sc.clientHeight) e.preventDefault();
  }, { passive: false });

  // ---------------- live updates (and a slow check in case the live connection is down) ----------------
  async function refreshChat() {
    if (!alive() || !open || !open.thread) return;
    const me = open;
    try {
      const r = await api(ep(me.handle));
      if (open !== me) return;
      // Pick up new messages, and "Seen" on yours.
      const byId = new Map((me.msgs || []).map((m) => [m.id, m]));
      let changed = false;
      for (const m of r.messages) {
        const o = byId.get(m.id);
        if (o && o.read !== m.read) { o.read = m.read; changed = true; }
        if (o && JSON.stringify(o.reactions || []) !== JSON.stringify(m.reactions || [])) { o.reactions = m.reactions; changed = true; }
      }
      const fresh = r.messages.filter((m) => m.id > me.lastId);
      if (fresh.some((m) => !m.mine)) showTyping(me, false);
      if (fresh.length || changed) add(me, fresh, false, !fresh.length);
    } catch (e) { /* offline for a moment */ }
  }
  let typingOff = null;
  function showTyping(me, on) {
    if (!me || !me.typingRow) return;
    clearTimeout(typingOff);
    const sc = me.typingRow.parentElement, nearBottom = sc && sc.scrollHeight - sc.scrollTop - sc.clientHeight < 120;
    me.typingRow.hidden = !on;
    if (on) { typingOff = setTimeout(() => { me.typingRow.hidden = true; }, 5000); if (nearBottom) sc.scrollTop = sc.scrollHeight; }
  }
  const onLive = (e) => {
    if (!alive()) { window.removeEventListener("gb:live", onLive); return; }
    const { type, data } = e.detail;
    if (type === "typing") {
      if (open && data.group && open.handle === `g:${data.group}`) {
        const av = open.typingRow && open.typingRow.querySelector(".msn-av"); if (av) av.replaceWith(avatar({ handle: data.from, name: data.name || "?", av: data.av }, "msn-av"));
        showTyping(open, true);
      } else if (open && !data.group && data.from === open.handle) showTyping(open, true);
      return;
    }
    if (type === "message") {
      if (open && (data.group ? open.handle === `g:${data.group}` : (data.from === open.handle || data.to === open.handle))) refreshChat();
      loadList();
    }
    if (type === "seen" && open && data.by === open.handle) refreshChat();
    if (type === "react" && open && (data.kind === "group" ? open.handle === `g:${data.chat}` : (data.mine || data.from === open.handle))) refreshChat();
    if (type === "open") { loadList(); refreshChat(); }   // (re)connected: catch up on anything missed
  };
  window.addEventListener("gb:live", onLive);
  const live = await import("./live.js");
  live.startLive();
  let tick = 0;
  timers.push(setInterval(() => {
    if (!alive()) { timers.forEach(clearInterval); window.removeEventListener("gb:live", onLive); if (vv) { vv.removeEventListener("resize", fit); vv.removeEventListener("scroll", fit); } lock(false); return; }
    if (document.visibilityState !== "visible") return;
    tick++;
    // Live: a check once a minute as a safety net. Not live: every 8 seconds, as before.
    if (live.connected() && tick % 8 !== 0) return;
    loadList(); refreshChat();
  }, LIST_EVERY));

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
