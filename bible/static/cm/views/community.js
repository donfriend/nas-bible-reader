// Community: a feed of posts from friends (and, if you like, everyone), your friends list and
// finding people. Posts can be plain text, a verse with a note, a verse image or a prayer request.
import { avatar } from "../avatar.js";
import { tidy, splitLinks, linkCard, extCard, firstExternal, REACTIONS, reactionState } from "../postlinks.js";
import { $$, el, clear, toast, prefs, icon } from "../util.js";
import { api, state, API } from "../account.js";
import { markMember } from "../welcome.js";
import { mentionField } from "../mentions.js";
import { draw } from "../everyday.js";
import { go } from "../main.js";
import { shareButton } from "../devoshare.js";

const BG = window.NBRBackgrounds;
const TABS = [["friends", "Friends"], ["messages", "Messages"], ["church", "Church"], ["public", "Everyone"], ["mine", "My posts"], ["people", "People"]];

function ago(iso) {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d`;
  return new Date(iso).toLocaleDateString();
}
const initial = (n) => (n || "?").trim()[0].toUpperCase();
// Your own picture, wherever the app shows "you". Uses your photo once your profile is known.
let myProfile = null, myLoad = null;
export function meBadge(name, cls = "") {
  if (myProfile) return avatar(myProfile, cls);
  const tmp = el("span.acct-badge" + (cls ? "." + cls : ""), { "aria-hidden": "true" }, initial(name || ""));
  myLoad = myLoad || api("/v1/profile").then((r) => (myProfile = r.profile || null)).catch(() => null);
  myLoad.then((p) => { if (p && p.av && tmp.isConnected) tmp.replaceWith(avatar(p, cls)); });
  return tmp;
}

export async function render(view, { q }) {
  const tab = TABS.some(([k]) => k === q.get("tab")) ? q.get("tab") : "friends";
  clear(view, el("p.hint", "Loading…"));
  let me;
  try { me = await api("/v1/profile"); }
  catch (e) { clear(view, el("section.panel", el("h1", "Community"), el("p", e.message))); return { title: "Community" }; }
  if (!me.profile) return setup(view, q);
  myProfile = { ...me.profile, av: me.profile.av ?? me.profile.avatar_v ?? null };
  markMember(state().uid);
  if (q.get("edit")) return setup(view, q, me.profile);

  // Three feeds in a small switch. Messages (the envelope at the top), People ("Find people") and your
  // own posts (on your profile) are pages of their own, with a way back to the feed.
  const FEEDS = [["friends", "Friends", "people"], ["church", "Church", "church"], ["public", "Everyone", "globe"]];
  const OTHER = { messages: "Messages", people: "Find people", mine: "My posts" };
  const tabs = OTHER[tab]
    ? el("nav.cm-subnav", { "aria-label": "Community" }, el("a.cm-backlink", { href: "/community" }, icon("back"), "Feed"), el("strong", OTHER[tab]))
    : el("nav.cm-feeds", { "aria-label": "Which feed" },
      FEEDS.map(([k, label, ic]) => el("a", { href: `/community?tab=${k}`, "aria-current": k === tab ? "page" : null }, icon(ic), el("span", label))));
  const main = el("div.cm-main");
  const side = el("aside.cm-side", { "aria-label": "You" });
  clear(view, el("div.cm.has-side", side,
    el("div.cm-col", el("header.cm-head", el("h1.page-title", "Community"),
      el("a.btn.cm-find", { href: "/community?tab=people&find=1" }, icon("search"), el("span", "Find people"))), tabs, main)));
  sidePanel(side, me.profile);
  if (tab === "messages") { const { messagesTab } = await import("../messages.js"); await messagesTab(main, q); import("../notify.js").then((n) => n.refresh()).catch(() => {}); }
  else if (tab === "people") await people(main, me.profile);
  else if (tab === "church") {
    const { churchTab } = await import("../churches.js");
    await churchTab(main, q, { feed, composer, me: me.profile });
    focusPost(q);
    import("../notify.js").then((n) => n.refresh()).catch(() => {});
  } else {
    if (tab !== "mine") main.appendChild(composer((r) => go(`/community?tab=${tab}${r && r.id && !r.held ? `&new=${r.id}` : ""}`, { replace: true }), { collapsed: true, name: me.profile.name, me: me.profile }));
    await feed(main, tab);
    focusPost(q);
    // From Home's "Share something encouraging": open the composer straight away.
    if (q.get("compose")) { const pill = main.querySelector(".cm-pill"); if (pill) pill.click(); }
    import("../notify.js").then((n) => n.refresh()).catch(() => {});
  }
  return { title: "Community" };
}

// From a notification: bring that post into view (and open its comments).
// A post that isn't on the first page of the feed (older, or from another tab) is fetched and shown at the top.
async function focusPost(q) {
  // Just posted: your post goes at the top of the feed (the feed is ranked, so it may be further down).
  const nid = q.get("new");
  if (nid && /^\d+$/.test(nid)) {
    const feedBox = document.querySelector(".cm-feed");
    if (!feedBox) return;
    let card = document.getElementById(`post-${nid}`);
    if (!card) { try { const { post } = await api(`/v1/posts/${nid}`); card = postCard(post, () => go(location.pathname + location.search, { replace: true })); } catch (e) { return; } }
    feedBox.prepend(card);
    card.classList.add("cm-flash");
    return;
  }
  const pid = q.get("post");
  if (!pid || !/^\d+$/.test(pid)) return;
  let card = document.getElementById(`post-${pid}`);
  if (!card) {
    try {
      const { post } = await api(`/v1/posts/${pid}`);
      const feedBox = document.querySelector(".cm-feed");
      if (!feedBox) return;
      card = postCard(post, () => go(location.pathname + location.search, { replace: true }));
      feedBox.prepend(card);
    } catch (e) { toast("That post isn't available any more."); return; }
  }
  card.classList.add("cm-flash"); card.scrollIntoView({ block: "center" });
  if (q.get("open") === "comments") { const b = card.querySelector(".cm-comment-btn"); if (b) b.click(); }
}

// ---------- first visit: choose a name and @handle ----------
function setup(view, q, current) {
  const name = el("input", { type: "text", maxlength: 40, required: true, autocomplete: "name", value: current ? current.name : "" });
  const handle = el("input", { type: "text", maxlength: 20, required: true, pattern: "[a-z0-9_]{3,20}", autocapitalize: "none", spellcheck: "false",
    value: current ? current.handle : "", oninput: () => { handle.value = handle.value.toLowerCase().replace(/[^a-z0-9_]/g, ""); } });
  const msg = el("p.auth-msg", { role: "status" });
  clear(view, el("div.auth-wrap", el("section.panel.auth-card",
    el("h1", current ? "Edit your profile" : "Join the community"),
    el("p.auth-intro", "Choose the name your friends will see and a @handle they can find you by."),
    el("form.auth-form", { onsubmit: async (e) => {
      e.preventDefault(); msg.className = "auth-msg"; msg.textContent = "Saving…";
      try { await api("/v1/profile", { method: "POST", body: { name: name.value, handle: handle.value } }); go("/community", { replace: true }); }
      catch (err) { msg.className = "auth-msg error"; msg.textContent = err.message; }
    } },
      el("label.auth-field", el("span", "Your name"), name),
      el("label.auth-field", el("span", "@handle"), handle, el("span.hint", "3 to 20 lowercase letters, numbers or _")),
      el("button.primary.auth-submit", { type: "submit" }, current ? "Save" : "Continue"), msg))));
  name.focus();
  return { title: "Community" };
}

// ---------- writing a post ----------
export function composer(done, preset = {}) {
  const kind = preset.kind || "text";
  // A link to this site (from Share) shows as a card, not raw text; it's added back when posting.
  const pre = splitLinks(preset.body || "");
  let urls = pre.urls;
  const body = el("textarea.cm-text", { rows: 3, maxlength: 2000, placeholder: preset.wall ? `Write something to ${preset.wall.name.split(" ")[0]}…` : kind === "prayer" ? "What can your friends pray about?" : preset.data || urls.length ? "Add a thought (optional)" : "Share something encouraging…" });
  if (pre.text) body.value = pre.text;
  const cards = urls.length ? el("div.cm-links", pre.links.map((path, i) => linkCard(path, () => { urls = urls.filter((u) => u !== pre.urls[i]); cards.children[i].hidden = true; }))) : null;
  // A link to another site shows its preview as you type, as it will in the post.
  const extBox = el("div.cm-links.cm-ext-live", { hidden: true });
  let extNow = "", extT = null;
  const extCheck = () => {
    const e = firstExternal(body.value);
    const u = e ? e.url : "";
    if (u === extNow) return;
    extNow = u; clear(extBox, u ? extCard(u) : null); extBox.hidden = !u;
  };
  body.addEventListener("input", () => { clearTimeout(extT); extT = setTimeout(extCheck, 500); });
  body.addEventListener("paste", () => setTimeout(extCheck, 0));
  if (body.value) setTimeout(extCheck, 0);
  // Prayer request or ordinary post: one toggle in the toolbar.
  let kindNow = kind === "prayer" ? "prayer" : "text";
  const type = { get value() { return kindNow; } };
  // In a church: "Church only", plus "Everyone" when the church lets members share out.
  const church = preset.church || null, group = preset.group || null;
  const wall = preset.wall || null, teamWall = preset.teamWall || null;
  const vis = teamWall
    ? el("select.cm-aud", { "aria-label": "Who can see it" }, el("option", { value: "friends" }, `🎸 ${teamWall.name}`))
    : wall
    ? el("select.cm-aud", { "aria-label": "Who can see it" }, el("option", { value: "friends" }, `👥 On ${wall.name.split(" ")[0]}'s profile`))
    : group
    ? el("select.cm-aud", { "aria-label": "Who can see it" }, el("option", { value: "friends" }, `👥 ${group.name}`))
    : church
    ? el("select.cm-aud", { "aria-label": "Who can see it" }, el("option", { value: "friends" }, `⛪ ${church.name}`), church.share_out ? el("option", { value: "public" }, "🌎 Everyone") : null)
    : el("select.cm-aud", { "aria-label": "Who can see it" },
      el("option", { value: "friends" }, "👥 Friends"), el("option", { value: "public", selected: prefs.get("postVis", "friends") === "public" }, "🌎 Everyone"));
  // In a church (not a group): post as one of your church teams, if any of them may post.
  let asTeam = null;
  const asBox = el("span.cm-as");
  if (church && !group && !teamWall) api(`/v1/churches/${church.id}/teams`).then((d) => {
    const mine = (d.teams || []).filter((t) => t.my_role && t.can_post);
    if (!mine.length) return;
    asTeam = el("select.cm-aud", { "aria-label": "Post as" }, el("option", { value: "" }, "As me"), mine.map((t) => el("option", { value: t.id, "data-share": t.can_share ? "1" : "" }, `As ${t.name}`)));
    asTeam.addEventListener("change", () => {
      // A team that may share out gets "Everyone" even if the church keeps members' posts to itself.
      const share = asTeam.selectedOptions[0] && asTeam.selectedOptions[0].dataset.share;
      if (share && !vis.querySelector('option[value="public"]')) vis.append(el("option", { value: "public", "data-team": "1" }, "🌎 Everyone"));
      if (!share) { const o = vis.querySelector('option[data-team="1"]'); if (o) { if (vis.value === "public") vis.value = "friends"; o.remove(); } }
    });
    asBox.replaceChildren(asTeam);
  }).catch(() => {});
  const msg = el("p.auth-msg", { role: "status" });
  const submit = el("button.primary.cm-post-btn", { type: "submit" }, "Post");
  const preview = preset.data ? postAttachment({ kind: preset.kind, data: preset.data }) : null;
  // Photos: shrunk here before they're sent, up to four.
  let photos = [];
  const thumbs = el("div.cm-thumbs");
  const paintThumbs = () => clear(thumbs, photos.map((u, i) => el("div.cm-thumb", el("img", { src: u, alt: "" }),
    el("button.cm-thumb-x", { type: "button", "aria-label": "Remove photo", onclick: () => { photos.splice(i, 1); paintThumbs(); } }, "×"))));
  const fileIn = el("input", { type: "file", accept: "image/*", multiple: true, hidden: true, onchange: async () => {
    for (const f of [...fileIn.files].slice(0, 4 - photos.length)) {
      try { photos.push(await shrinkPhoto(f)); } catch (e) { toast(e.message); }
    }
    fileIn.value = ""; paintThumbs();
  } });
  const tb = (ic, label, fn, extra = {}) => el("button.cm-tool", { type: "button", title: label, "aria-label": label, onclick: fn, ...extra }, icon(ic), el("span.cm-tool-label", label));
  const prayBtn = tb("pray", "Prayer request", () => { kindNow = kindNow === "prayer" ? "text" : "prayer"; prayBtn.setAttribute("aria-pressed", String(kindNow === "prayer"));
    body.placeholder = kindNow === "prayer" ? "What can your friends pray about?" : "Share something encouraging…"; }, { "aria-pressed": String(kindNow === "prayer") });
  const photoBtn = tb("camera", "Photo", () => { if (photos.length >= 4) { toast("Up to four photos."); return; } fileIn.click(); });
  const cancel = preset.collapsed ? el("button.cm-x", { type: "button", "aria-label": "Close", onclick: () => close() }, "×") : null;
  // A story (24 hours, friends only) from the same place you post, but not in a church or group.
  const storyBtn = church || group || preset.data ? null : tb("plus", "Story", async () => {
    const st = await import("../stories.js");
    if (preset.collapsed) close();
    st.create(() => { const r = document.querySelector(".sty-row"); if (r && preset.me) st.row(r, preset.me); });
  });
  if (storyBtn) storyBtn.classList.add("cm-tool-story");

  const form = el("form.panel.cm-compose", { onsubmit: async (e) => {
    e.preventDefault(); submit.disabled = true; msg.textContent = "";
    const k = preset.data ? preset.kind : type.value;
    try {
      const text = [body.value.trim(), ...urls].filter(Boolean).join("\n");
      if (!text && !preset.data && !photos.length) { msg.className = "auth-msg error"; msg.textContent = "Write something or add a photo first."; submit.disabled = false; return; }
      const r = await api("/v1/posts", { method: "POST", body: { kind: k, body: text, visibility: vis.value, data: preset.data, photos: photos.length ? photos : undefined, church: church ? church.id : undefined, group: group ? group.id : undefined, team: asTeam && asTeam.value ? +asTeam.value : undefined, wall: wall ? wall.handle : undefined, team_wall: teamWall ? teamWall.id : undefined } });
      if (!church) prefs.set("postVis", vis.value);
      body.value = ""; photos = []; paintThumbs();
      if (r && r.held) toast(r.message, 6000);
      else toast(vis.value === "public" ? "Posted for everyone" : teamWall ? `Posted on the ${teamWall.name} wall` : group ? `Posted to ${group.name}` : church ? `Posted to ${church.name}` : "Posted for your friends");
      if (preset.collapsed) close(true);
      done && done(r);
    } catch (err) {
      msg.className = "auth-msg error";
      // The kindness check: their words stay in the box so they can change them.
      if (err.code === "unkind") clear(msg, err.message, " ", el("a", { href: "/guidelines" }, "Community guidelines"));
      else msg.textContent = err.code === "profile_required" ? "Open Community to choose your name first." : err.message;
    }
    submit.disabled = false;
  } },
    el("div.cm-compose-head", meBadge(preset.name), el("div.cm-compose-who", el("strong", preset.name || "You"), vis, asBox), cancel),
    preview, mentionField(body), cards, extBox, thumbs, fileIn,
    el("div.cm-compose-bar", preset.data ? null : [photoBtn, prayBtn, storyBtn], el("span.cm-spacer"),
      el("a.cm-guide-link", { href: "/guidelines", title: "Community guidelines" }, "Guidelines"), submit), msg);
  if (!preset.collapsed) return form;
  form.id = "cm-compose"; form.hidden = true;
  const pill = el("button.cm-pill", { type: "button", "aria-expanded": "false", "aria-controls": "cm-compose", onclick: () => open() },
    wall ? `Write something to ${wall.name.split(" ")[0]}…` : teamWall ? `Write something to the ${teamWall.name}…` : group ? `Share something with ${group.name}…` : church ? `Share something with ${church.name}…` : "Share something encouraging…");
  const bar = el("div.panel.cm-start", el("a.cm-start-me", { href: "/me", "aria-label": "Your profile", title: "Your profile" }, meBadge(preset.name)), pill);
  // On a phone, writing takes the whole screen (above the keyboard) until you post or close it.
  const phone = () => window.matchMedia("(max-width: 760px)").matches;
  const vv = window.visualViewport;
  let lockedY = null;   // where the page was, while the composer holds the screen
  const fit = () => {
    if (!vv) return;
    form.style.setProperty("--vvh", `${vv.height}px`); form.style.setProperty("--vvt", `${vv.offsetTop}px`);
    if (lockedY !== null && window.scrollY) window.scrollTo(0, 0);
  };
  // iOS slides the page up when the keyboard opens; pin it back so nothing behind scrolls.
  const pin = () => { if (lockedY !== null) for (const t of [0, 60, 250, 500]) setTimeout(() => { window.scrollTo(0, 0); fit(); }, t); };
  form.addEventListener("focusin", pin);
  form.addEventListener("touchmove", (e) => {
    if (lockedY === null) return;
    const sc = e.target.closest && e.target.closest("textarea, .cm-full");
    if (!sc || sc.scrollHeight <= sc.clientHeight) e.preventDefault();
  }, { passive: false });
  function open() {
    bar.hidden = true; form.hidden = false; pill.setAttribute("aria-expanded", "true");
    if (phone()) {
      form.classList.add("cm-full"); form.setAttribute("role", "dialog"); form.setAttribute("aria-modal", "true"); form.setAttribute("aria-label", "New post");
      lockedY = window.scrollY; document.body.style.top = `-${lockedY}px`;
      document.documentElement.classList.add("xm-open", "msn-lock"); fit(); if (vv) { vv.addEventListener("resize", fit); vv.addEventListener("scroll", fit); }
    }
    body.focus();
  }
  function close(posted) {
    form.hidden = true; bar.hidden = false; if (!posted) body.value = ""; msg.textContent = ""; pill.setAttribute("aria-expanded", "false");
    if (form.classList.contains("cm-full")) {
      form.classList.remove("cm-full"); form.removeAttribute("role"); form.removeAttribute("aria-modal");
      document.documentElement.classList.remove("xm-open", "msn-lock"); if (vv) { vv.removeEventListener("resize", fit); vv.removeEventListener("scroll", fit); }
      document.body.style.top = ""; if (lockedY !== null) window.scrollTo(0, lockedY); lockedY = null;
    }
    if (preset.onClose) preset.onClose(); else pill.focus();
  }
  form.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
  const wrap = el("div.cm-composer", bar, form);
  wrap.open = open;
  return wrap;
}

// ---------- the feed ----------
const TRANSLATION_NAMES = { kjv: "King James Version", web: "World English Bible", asv: "American Standard Version" };
export function translationName(d) {
  return d.translation_name || TRANSLATION_NAMES[String(d.translation || "kjv").toLowerCase()] || String(d.translation || "KJV").toUpperCase();
}
function shrinkPhoto(file) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const s = Math.min(1, 1280 / Math.max(img.width, img.height));
      const c = document.createElement("canvas"); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); res(c.toDataURL("image/jpeg", 0.8));
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error("That photo couldn’t be opened.")); };
    img.src = url;
  });
}

function postPhotos(p) {
  const keys = (p.data && p.data.photos) || [];
  if (!keys.length) return null;
  return el(`div.cm-photos.n${Math.min(keys.length, 4)}`, keys.map((k) => {
    const a = el("a.cm-photo.img-loading", { href: `${API}/v1/posts/photo/${k}`, target: "_blank", rel: "noopener", "aria-label": "Open photo" });
    const done = () => a.classList.remove("img-loading");
    const img = el("img", { src: `${API}/v1/posts/photo/${k}`, alt: "", loading: "lazy", decoding: "async", onload: done, onerror: done });
    a.append(img);
    if (img.complete && img.naturalWidth) done();
    return a;
  }));
}

function postAttachment(p) {
  const d = p.data || {};
  if (p.kind === "verse") {
    return el("blockquote.cm-verse", el("p", `“${d.text}”`), el("cite", el("a", { href: `/read/${d.book}/${d.chapter}#v${d.verse}` }, d.ref || `${d.book}:${d.chapter}:${d.verse}`)));
  }
  if (p.kind === "image" && BG) {
    const c = el("canvas.cm-image", { "aria-label": `Verse image: ${d.ref}` });
    // Same settings and the same translation line as the poster's preview, so it's the same picture.
    try { draw(c, d.text, d.ref, BG.list[d.style] || BG.list[0], d.square !== false, translationName(d)); } catch (e) { /* drawn on next view */ }
    return el("a.cm-image-link", { href: `/read/${d.book}/${d.chapter}#v${d.verse}` }, c);
  }
  return null;
}

const REACT_ICON = { amen: "pray", love: "heart", praise: "sparkle", encouraged: "sun" };
function reactionsRow(p, changed) {
  const st = reactionState(p);
  const row = el("div.cm-reacts", { role: "group", "aria-label": "Reactions" });
  const paint = () => {
    clear(row, REACTIONS.map(([k, emoji, label]) => {
      const on = st.reaction === k, n = st.counts[k];
      return el("button.cm-react", { type: "button", "aria-pressed": String(on), "aria-label": `${label}${n ? `, ${n}` : ""}`, title: label,
        onclick: () => send(k, !on) }, el("span.cm-emoji", { "aria-hidden": "true" }, icon(REACT_ICON[k] || "heart")), n ? el("span.cm-count", String(n)) : null);
    }), p.kind === "prayer" ? el("button.cm-react.cm-prayed", { type: "button", "aria-pressed": String(st.prayed), onclick: () => send("prayed", !st.prayed) },
      "I prayed", st.counts.prayed ? el("span.cm-count", String(st.counts.prayed)) : null) : null);
  };
  async function send(kind, on) {
    row.querySelectorAll("button").forEach((b) => { b.disabled = true; });
    try {
      const r = await api(`/v1/posts/${p.id}/react`, { method: "POST", body: { kind, on } });
      if (r.counts) { Object.assign(st.counts, r.counts); st.reaction = r.reaction; }
      else { st.counts[kind] = r.count; if (kind !== "prayed") st.reaction = r.on ? kind : null; }
      if (kind === "prayed") st.prayed = r.on;
    } catch (err) { toast(err.message); }
    p.counts = { ...st.counts }; p.reaction = st.reaction;
    paint();
    if (changed) changed();
  }
  paint();
  return row;
}

// ---------- comments ----------
const commentLabel = (n) => (n ? `${n} comment${n === 1 ? "" : "s"}` : "Comment");

function commentsBlock(p, changed) {
  let total = p.comments || 0, open = false, loaded = false;
  const toggle = el("button.cm-react.cm-comment-btn", { type: "button", "aria-expanded": "false", onclick: () => (open ? hide() : show()) }, "💬 ", el("span", commentLabel(total)));
  const list = el("ol.cm-comments");
  const allBtn = el("button.linkbtn", { type: "button", hidden: true, onclick: () => load(true) }, "View all comments");
  const input = el("input.cm-reply", { type: "text", maxlength: 1000, placeholder: "Write a comment… (@ to tag a friend)", "aria-label": "Write a comment",
    onkeydown: (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendIt(); } } });
  const send = el("button.primary.small", { type: "button", onclick: () => sendIt() }, "Send");
  const panel = el("div.cm-thread", { hidden: true }, allBtn, list, el("div.cm-reply-row", mentionField(input), send));
  const label = () => { toggle.lastChild.textContent = commentLabel(total); p.comments = total; if (changed) changed(); };
  function show() { open = true; panel.hidden = false; toggle.setAttribute("aria-expanded", "true"); if (!loaded) load(false); input.focus(); }
  function hide() { open = false; panel.hidden = true; toggle.setAttribute("aria-expanded", "false"); }
  async function load(all) {
    try {
      const d = await api(`/v1/posts/${p.id}/comments${all ? "" : "?last=3"}`);
      loaded = true; total = d.total; label();
      clear(list, d.comments.map(row));
      allBtn.hidden = all || d.total <= d.comments.length;
      allBtn.textContent = `View all ${d.total} comments`;
    } catch (err) { clear(list, el("li.auth-msg.error", err.message)); }
  }
  async function sendIt() {
    const text = input.value.trim();
    if (!text) return;
    send.disabled = true; input.disabled = true;
    try {
      const r = await api(`/v1/posts/${p.id}/comments`, { method: "POST", body: { body: text } });
      list.appendChild(row(r.comment)); input.value = ""; total += 1; label();
    } catch (err) { toast(err.message); }
    send.disabled = false; input.disabled = false; input.focus();
  }
  function row(c) {
    const drop = () => { li.remove(); total = Math.max(0, total - 1); label(); };
    let del = null;
    if (c.mine && c.can_delete) del = el("button.linkbtn.cm-comment-del", { type: "button", "aria-label": "Delete comment", onclick: async () => {
      if (!window.confirm("Delete this comment?")) return;
      try { await api(`/v1/comments/${c.id}`, { method: "DELETE" }); drop(); } catch (err) { toast(err.message); }
    } }, "Delete");
    else if (c.can_moderate) {
      // Someone else's comment: removing it lives behind ⋯, never as a plain Delete.
      const asMod = !p.mine, what = asMod ? "Remove comment (moderator)" : "Remove comment";
      del = moreMenu([el("button.linkbtn", { type: "button", onclick: async () => {
        if (!window.confirm(`Remove ${c.author.name}'s comment? This removes someone else's comment${asMod ? " as a moderator" : " from your post"}.`)) return;
        try { await api(`/v1/comments/${c.id}`, { method: "DELETE" }); drop(); toast("Comment removed"); } catch (err) { toast(err.message); }
      } }, what)], "More for this comment");
    }
    const li = el("li.cm-comment", avatar(c.author, "small"),
      el("div.cm-comment-main",
        el("div.cm-comment-head", el("strong", c.author.name), " ", el("span.cm-handle", "@" + c.author.handle), " ", el("span.cm-meta", ago(c.created_at)), del),
        tidy(c.body, "p.cm-comment-body", { previews: false })));
    return li;
  }
  return { toggle, panel };
}

// A small "⋯" button that opens a list of less-common actions.
function moreMenu(items, label) {
  const list = el("div.cm-more-menu", { role: "menu", hidden: true }, items);
  const btn = el("button.linkbtn.cm-more-btn", { type: "button", "aria-label": label, "aria-haspopup": "menu", "aria-expanded": "false", onclick: (e) => {
    e.stopPropagation(); const open = list.hidden; list.hidden = !open; btn.setAttribute("aria-expanded", String(open));
    if (open) {
      // Place it beside the button but always fully on screen, wherever the button sits.
      const r = btn.getBoundingClientRect(), w = Math.min(list.offsetWidth || 220, window.innerWidth - 16), h = list.offsetHeight || 160;
      const left = Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8));
      const below = r.bottom + 6 + h < window.innerHeight - 70;
      Object.assign(list.style, { position: "fixed", left: `${left}px`, right: "auto", top: below ? `${r.bottom + 6}px` : "auto", bottom: below ? "auto" : `${window.innerHeight - r.top + 6}px`, maxWidth: `${window.innerWidth - 16}px` });
      const close = () => { list.hidden = true; btn.setAttribute("aria-expanded", "false"); window.removeEventListener("scroll", close, true); };
      setTimeout(() => { document.addEventListener("click", close, { once: true }); window.addEventListener("scroll", close, { once: true, capture: true }); });
    }
  } }, "⋯");
  return el("span.cm-more-wrap", btn, list);
}

export function postCard(p, refresh) {
  const menu = [];
  const bodyNode = el("div.cm-post-body", p.body ? tidy(p.body) : null);
  // Edit: your own post's words change in place.
  if (p.mine) menu.push(el("button.linkbtn", { type: "button", onclick: () => {
    if (bodyNode.querySelector(".cm-edit")) return;
    const box = el("textarea.cm-edit-text", { rows: 3, maxlength: 2000, "aria-label": "Edit your post" });
    box.value = p.body || "";
    const save = el("button.primary.small", { type: "submit" }, "Save");
    const show = () => clear(bodyNode, p.body ? tidy(p.body) : null);
    const form = el("form.cm-edit", { onsubmit: async (e) => {
      e.preventDefault(); save.disabled = true;
      try {
        const r = await api(`/v1/posts/${p.id}`, { method: "POST", body: { body: box.value } });
        p.body = r.body; p.edited_at = r.edited_at; show();
        if (!card.querySelector(".cm-edited")) card.querySelector(".cm-meta").append(el("span.cm-edited", " · edited"));
        toast("Post updated");
      } catch (err) { toast(err.message); save.disabled = false; }
    } }, box, el("div.cm-edit-actions", save, el("button.small", { type: "button", onclick: show }, "Cancel")));
    clear(bodyNode, form); box.focus();
  } }, "Edit"));
  // Remind me: a notification later that brings you back to this post.
  const remindBtn = el("button.linkbtn", { type: "button", onclick: () => import("../alarms.js").then((m) => m.remindSheet({
    title: p.mine ? "Your post" : `${(p.author && p.author.name) || "A"}’s post`, body: String(p.body || (p.verse && p.verse.text) || "").slice(0, 200),
    url: `/community?tab=${p.church ? "church" : "friends"}&post=${p.id}` })) }, icon("bell"), " Remind me");
  // Delete is only ever shown on your own post.
  if (p.mine && p.can_delete) menu.push(el("button.linkbtn", { type: "button", onclick: async () => {
    if (!window.confirm("Delete this post?")) return;
    try { await api(`/v1/posts/${p.id}`, { method: "DELETE" }); toast("Post deleted"); if (card && card.isConnected) card.remove(); else refresh(); } catch (err) { toast(err.message); }
  } }, "Delete"));
  if (!p.mine && p.wall && p.wall.mine) menu.push(el("button.linkbtn", { type: "button", onclick: async () => {
    if (!window.confirm("Take this post off your profile? It's deleted for everyone.")) return;
    try { await api(`/v1/posts/${p.id}`, { method: "DELETE" }); toast("Taken off your profile"); if (card && card.isConnected) card.remove(); else refresh(); } catch (err) { toast(err.message); }
  } }, "Remove"));
  if (!p.mine) {
    const extra = [remindBtn, el("button.linkbtn", { type: "button", onclick: async () => {
      if (!window.confirm("Report this post for review? Posts reported by several people are hidden.")) return;
      try { await api(`/v1/posts/${p.id}/report`, { method: "POST", body: { reason: "" } }); toast("Thanks. The post was reported."); } catch (err) { toast(err.message); }
    } }, "Report")];
    if (p.can_moderate) extra.push(el("button.linkbtn.cm-mod", { type: "button", onclick: async () => {
      if (!window.confirm(`Remove ${p.author.name}'s post? This removes someone else's post, as a moderator, for everyone. It can't be undone.`)) return;
      try { await api(`/v1/posts/${p.id}`, { method: "DELETE" }); toast("Post removed"); refresh(); } catch (err) { toast(err.message); }
    } }, "Remove post (moderator)"));
    menu.push(moreMenu(extra, "More for this post"));
  } else menu.push(moreMenu([remindBtn], "More for this post"));
  let insights = null;
  const comments = commentsBlock(p, () => insights && insights.refresh());
  insights = insightsLine(p);
  const card = el("article.panel.cm-post", { id: `post-${p.id}` },
    p.team && p.church
      // Posted by one of the church's teams: the team and church lead, the person who posted is small.
      ? el("header.cm-post-head.is-team", el("a.cm-who-pic.cm-team-pic", { href: `/community?tab=church&church=${p.church.id}`, "aria-label": p.church.name }, icon("church")),
        el("div", el("a.cm-who", { href: `/community?tab=church&church=${p.church.id}` }, el("strong", p.team.name), " ", el("span.cm-handle", p.church.name)),
          el("div.cm-meta", ago(p.created_at), " · by ", el("a.cm-team-by", { href: `/u/${p.author.handle}` }, p.author.name), p.visibility === "public" ? " · Everyone" : "",
            p.kind === "prayer" ? " · Prayer request" : "", p.edited_at ? el("span.cm-edited", " · edited") : null)))
      : el("header.cm-post-head", el("a.cm-who-pic", { href: `/u/${p.author.handle}`, "aria-label": `${p.author.name}'s profile` }, avatar(p.author)),
      el("div", el("a.cm-who", { href: `/u/${p.author.handle}` }, el("strong", p.author.name), p.author.official ? el("span.official-badge", { title: "Official ministry account" }, icon("check")) : null),
        p.wall ? el("span.cm-wall-to", " ▸ ", el("a.cm-who", { href: `/u/${p.wall.handle}` }, el("strong", p.wall.mine ? "you" : p.wall.name))) : [" ", el("span.cm-handle", "@" + p.author.handle)],
        el("div.cm-meta", ago(p.created_at), " · ", p.team_wall ? `${p.church ? p.church.name + " · " : ""}${p.team_wall.name} wall` : p.group ? `${p.church ? p.church.name + " · " : ""}${p.group.name}` : p.church ? (p.visibility === "public" ? `${p.church.name} · Everyone` : p.church.name) : p.visibility === "public" ? "Everyone" : "Friends",
          p.kind === "prayer" ? " · Prayer request" : "", p.edited_at ? el("span.cm-edited", " · edited") : null, p.tagged_in ? el("span.cm-tagged", "Tagged") : null))),
    bodyNode,
    postPhotos(p),
    postAttachment(p),
    insights,
    el("footer.cm-actions", reactionsRow(p, () => insights.refresh()), comments.toggle, sharePost(p), el("span.cm-spacer"), menu),
    comments.panel);
  return card;
}

// Share a post. Posts for everyone can go anywhere (your feed, your story, other apps, a link);
// friends-only posts can be shared to your own friends, and the card only shows to people who can see
// the original. Church-only and group posts stay where they were posted.
const logShare = (id) => { api(`/v1/posts/${id}/shared`, { method: "POST", body: {} }).catch(() => {}); };

// The line under a post with its totals ("12 reactions · 3 comments · 1 share"). Tap it to see who.
const KIND_LABEL = { amen: "Amen", love: "Love", praise: "Praise God", encouraged: "Encouraged", prayed: "Prayed" };
function plural(n, one) { return `${n} ${one}${n === 1 ? "" : "s"}`; }
function insightsLine(p) {
  const btn = el("button.cm-insights", { type: "button", "aria-label": "See who interacted with this post", onclick: () => interactionsSheet(p) });
  const paint = () => {
    const st = reactionState(p), c = st.counts || {};
    const reacts = REACTIONS.reduce((a, [k]) => a + (Number(c[k]) || 0), 0), prayed = Number(c.prayed) || 0, comments = Number(p.comments) || 0;
    const icons = REACTIONS.filter(([k]) => Number(c[k])).map(([k]) => el("span.cm-ins-ico", { "aria-hidden": "true" }, icon(REACT_ICON[k] || "heart")));
    const bits = [reacts ? plural(reacts, "reaction") : null, prayed ? `${prayed} prayed` : null, comments ? plural(comments, "comment") : null].filter(Boolean);
    btn.hidden = !bits.length;
    clear(btn, icons.length ? el("span.cm-ins-icos", icons) : null, el("span", bits.join(" · ")), icon("chev"));
  };
  paint();
  btn.refresh = paint;
  return btn;
}

async function interactionsSheet(p) {
  const { sheet } = await import("../everyday.js");
  const box = sheet("Interactions");
  box.body.closest(".xmodal").classList.add("cm-ins-sheet");
  const tabs = el("div.cm-ins-tabs", { role: "tablist" }), list = el("ul.cm-ins-list", el("li.hint", "Loading…"));
  box.body.append(tabs, list);
  let d;
  try { d = await api(`/v1/posts/${p.id}/interactions`); }
  catch (e) { clear(list, el("li.hint", e.message)); return; }
  const c = d.counts;
  const head = el("div.cm-ins-stats",
    [["people", c.people, "people"], ["heart", REACTIONS.reduce((a, [k]) => a + (c[k] || 0), 0), "reactions"], ...(c.prayed ? [["pray", c.prayed, "prayed"]] : []), ["talks", c.comments, "comments"], ["send", c.shares, "shares"]]
      .map(([ic, n, label]) => el("div.cm-ins-stat", icon(ic), el("strong", String(n || 0)), el("span", label))));
  box.body.insertBefore(head, tabs);
  const person = (x, right) => el("li.cm-ins-row", el("a.cm-ins-who", { href: `/u/${x.handle}`, onclick: () => box.close() }, avatar(x), el("span.cm-ins-name", el("strong", x.name), el("span.cm-handle", "@" + x.handle))), right);
  const kindTag = (k) => el("span.cm-ins-kind", { title: KIND_LABEL[k] || k }, icon(k === "prayed" ? "pray" : (REACT_ICON[k] || "heart")), el("span", KIND_LABEL[k] || k));
  const views = [["all", "All", () => {
    const seen = new Map();
    for (const r of d.reactions) { const e = seen.get(r.handle) || { ...r, tags: [] }; e.tags.push(kindTag(r.kind)); seen.set(r.handle, e); }
    for (const x of d.comments) { const e = seen.get(x.handle) || { ...x, tags: [] }; e.tags.push(el("span.cm-ins-kind", icon("talks"), el("span", plural(x.count, "comment")))); seen.set(x.handle, e); }
    for (const x of d.shares) { const e = seen.get(x.handle) || { ...x, tags: [] }; e.tags.push(el("span.cm-ins-kind", icon("send"), el("span", "Shared"))); seen.set(x.handle, e); }
    return [...seen.values()].map((x) => person(x, el("span.cm-ins-tags", x.tags)));
  }, c.people]];
  for (const [k] of REACTIONS) if (c[k]) views.push([k, KIND_LABEL[k], () => d.reactions.filter((r) => r.kind === k).map((r) => person(r, el("span.cm-ago", ago(r.at)))), c[k]]);
  if (c.prayed) views.push(["prayed", "Prayed", () => d.reactions.filter((r) => r.kind === "prayed").map((r) => person(r, el("span.cm-ago", ago(r.at)))), c.prayed]);
  if (d.comments.length) views.push(["comments", "Comments", () => d.comments.map((x) => person(x, el("span.cm-ago", plural(x.count, "comment")))), c.comments]);
  if (d.shares.length) views.push(["shares", "Shares", () => d.shares.map((x) => person(x, el("span.cm-ago", ago(x.at)))), c.shares]);
  const pick = (key) => {
    tabs.querySelectorAll("button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.k === key)));
    const rows = views.find((v) => v[0] === key)[2]();
    clear(list, rows.length ? rows : el("li.hint", "No one yet."));
  };
  clear(tabs, views.map(([k, label, , n]) => el("button.cm-ins-tab", { type: "button", role: "tab", "data-k": k, onclick: () => pick(k) },
    k === "all" || k === "comments" || k === "shares" ? null : icon(k === "prayed" ? "pray" : (REACT_ICON[k] || "heart")), `${label} ${n || 0}`)));
  pick("all");
}

function sharePost(p) {
  if (p.group || p.wall || (p.church && p.visibility !== "public")) return null;
  const pub = p.visibility === "public";
  const url = `https://gatherbible.app/community?tab=${pub ? "public" : "friends"}&post=${p.id}`;
  if (pub) {
    const b = shareButton(() => { logShare(p.id); return { title: `${p.team ? p.team.name : p.author.name} on Gather Bible`, text: "", url }; }, "Share");
    b.classList.add("cm-share");
    return b;
  }
  const ico = el("span.share-ico"); ico.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3.5"/><path d="m7.5 8 4.5-4.5L16.5 8"/><path d="M5 12.5v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>';
  return el("button.devo-share-btn.cm-share-btn", { type: "button", onclick: async () => {
    const { sheet } = await import("../everyday.js");
    const box = sheet("Share with your friends");
    box.body.appendChild(composer(() => { box.close(); logShare(p.id); }, { kind: "text", body: "\n" + url }));
  } }, ico, el("span", "Share"));
}

export async function feed(main, scope, extra = {}) {
  const list = el("div.cm-feed"); main.appendChild(list);
  const more = el("button", { type: "button", hidden: true }, "Show older posts");
  main.appendChild(el("p.cm-more", more));
  let before = "", mix = null, shown = 0; const shownIds = new Set();
  const MIXED = ["friends", "public"];
  const refresh = () => { clear(list); before = ""; shown = 0; mix = null; shownIds.clear(); load(); };
  async function load() {
    more.disabled = true;
    try {
      const d = await api(`/v1/feed?scope=${scope}${extra.handle ? "&handle=" + extra.handle : ""}${extra.church ? "&church=" + extra.church.id : ""}${extra.group ? "&group=" + extra.group.id : ""}${extra.teamWall ? "&team_wall=" + extra.teamWall.id : ""}${before ? "&before=" + before : ""}`);
      if (!d.posts.length && !before) list.appendChild(el("section.panel.cm-empty",
        el("p", scope === "friends" ? "Nothing here yet. Add some friends from People, or write the first post." : scope === "mine" ? "You haven't posted yet."
          : scope === "user" ? "No posts to show yet." : scope === "church" ? (extra.teamWall ? "Nothing on the team wall yet. Start the conversation." : extra.group ? "No posts yet. Write the first one for your group." : "No posts yet. Write the first one for your church.") : "No public posts yet.")));
      if (!mix && MIXED.includes(scope)) mix = import("../feedmix.js").then((m) => m.create({ postCard, refresh, lampCard, shownIds })).catch(() => null);
      d.posts.forEach((p) => {
        if (shownIds.has(p.id)) return;   // already shown as a "for you" item
        list.appendChild(postCard(p, refresh)); shown++; shownIds.add(p.id);
        // Every few posts, something chosen for you (see feedmix.js).
        if (mix && shown % 4 === 2) { const slot = el("div.cm-mix-slot"); list.appendChild(slot); mix.then((n) => n && n()).then((node) => node ? slot.replaceWith(node) : slot.remove()); }
      });
      // A short feed still gets a few things for you, so it never feels empty.
      if (mix && !d.next) for (let k = 0; k < (d.posts.length < 4 ? 4 : 2); k++) { const slot = el("div.cm-mix-slot"); list.appendChild(slot); mix.then((n) => n && n()).then((node) => node ? slot.replaceWith(node) : slot.remove()); }
      before = d.next || ""; more.hidden = !d.next;
    } catch (err) { list.appendChild(el("p.auth-msg.error", err.message)); }
    more.disabled = false;
  }
  more.addEventListener("click", load);
  await load();
}

// ---------- Lamp in the feed: a word for how you feel today, or your next step ----------
async function lampCard() {
  if (!document.querySelector('.modes a[data-mode="lamp"]')) return null;   // Lamp is on the website only
  const lamp = await import("../path.js").catch(() => null);
  if (!lamp) return null;
  const prof = lamp.profile();
  if (!prof) return el("section.panel.cm-lamp", el("p.lamp-kicker", "Lamp"), el("p", el("strong", "Not sure where to start in the Bible?"), " Answer five quick questions and Lamp will guide you."), el("a.btn.small", { href: "/lamp/start" }, "Find my path"));
  const moods = lamp.todaysMoods().map(lamp.moodById).filter(Boolean);
  if (moods.length) {
    const m = moods[Math.floor(Date.now() / 3600000) % moods.length];
    const card = el("section.panel.cm-lamp", el("p.lamp-kicker", "Lamp · for today"), el("p", `You said you’re feeling ${m.label.toLowerCase()}. Here’s a word for you: `, el("strong", m.ref), "."),
      el("div.cm-lamp-acts", el("a.btn.small", { href: "/lamp" }, "🪔 Open Lamp")));
    // A talk on this, to listen to right from the feed.
    Promise.all([import("./lamp.js"), import("../data.js")]).then(async ([lv, d]) => {
      const t = await d.json("talks.json"); const talk = lv.talkFor(t, m.id);
      if (!talk) return;
      card.querySelector(".cm-lamp-acts").append(el("button.btn.small", { type: "button", onclick: () =>
        import("../miniplayer.js").then((mp) => mp.play({ src: talk.audio, title: talk.title, href: "/talks" })) }, `🎧 Talk on this: ${talk.title}`));
    }).catch(() => {});
    return card;
  }
  if (prof.style === "together") return el("section.panel.cm-lamp", el("p.lamp-kicker", "Lamp"), el("p", "You meet God with others. Who could you encourage today? Share what you’re reading, or pray for someone on your church’s prayer wall."), el("a.btn.small", { href: "/community?tab=church&view=prayer" }, "Prayer wall"));
  return el("section.panel.cm-lamp", el("p.lamp-kicker", "Lamp"), el("p", "How are you today? Lamp has a word from Scripture for whatever you’re feeling."), el("a.btn.small", { href: "/lamp" }, "Check in"));
}

// ---------- people: friends, requests, search ----------
async function people(main, me) {
  const box = el("div.cm-people"); main.appendChild(box);
  const results = el("div.cm-results");
  const search = el("input", { type: "search", placeholder: "Find people by name or @handle", "aria-label": "Find people", autocapitalize: "none" });
  if (new URLSearchParams(location.search).get("find")) setTimeout(() => { search.focus(); search.scrollIntoView({ block: "center" }); }, 50);
  let t = null;
  search.addEventListener("input", () => {
    clearTimeout(t);
    t = setTimeout(async () => {
      const q = search.value.trim();
      if (q.length < 2) { clear(results); return; }
      try {
        const d = await api(`/v1/users?q=${encodeURIComponent(q)}`);
        clear(results, d.users.length ? d.users.map((u) => personRow(u, [["Add friend", "primary", async () => {
          const r = await api("/v1/friends/request", { method: "POST", body: { handle: u.handle } });
          toast(r.status === "friends" ? `You and ${u.name} are now friends` : `Friend request sent to ${u.name}`); draw2();
        }]])) : el("p.hint", "Nobody found."));
      } catch (err) { clear(results, el("p.auth-msg.error", err.message)); }
    }, 250);
  });
  const lists = el("div");
  const invite = `${location.origin}/community?tab=people&add=${me.handle}`;
  box.append(el("section.panel",
    el("h2", "Find friends"), search, results,
    el("p.hint", "Or share your @handle: ", el("strong", "@" + me.handle), ". ",
      el("button.linkbtn", { type: "button", onclick: () => navigator.clipboard && navigator.clipboard.writeText(invite).then(() => toast("Invite link copied")) }, "Copy an invite link"))),
    lists);
  const add = new URLSearchParams(location.search).get("add");
  if (add && add !== me.handle) { search.value = add; search.dispatchEvent(new Event("input")); }

  async function draw2() {
    let d;
    try { d = await api("/v1/friends"); } catch (err) { clear(lists, el("p.auth-msg.error", err.message)); return; }
    const respond = (u, accept) => async () => {
      await api("/v1/friends/respond", { method: "POST", body: { handle: u.handle, accept } });
      toast(accept ? `You and ${u.name} are now friends` : "Request declined"); draw2();
    };
    clear(lists,
      d.incoming.length ? el("section.panel", el("h2", "Friend requests"),
        d.incoming.map((u) => personRow(u, [["Accept", "primary", respond(u, true)], ["Decline", "", respond(u, false)]]))) : null,
      el("section.panel", el("h2", `Friends (${d.friends.length})`),
        d.friends.length ? d.friends.map((u) => personRow(u, [["Message", "primary", () => go(`/community?tab=messages&with=${u.handle}`)], ["Remove friend", "menu", async () => {
          if (!window.confirm(`Remove ${u.name} from your friends?`)) return;
          await api(`/v1/friends/${u.handle}`, { method: "DELETE" }); toast("Removed"); draw2();
        }], ["Block", "menu", async () => {
          if (!window.confirm(`Block ${u.name}? You won't see each other's posts and they can't add you.`)) return;
          await api("/v1/blocks", { method: "POST", body: { handle: u.handle } }); toast("Blocked"); draw2();
        }]])) : el("p.hint", "No friends yet. Find people above.")),
      d.outgoing.length ? el("section.panel", el("h2", "Waiting for them to accept"), d.outgoing.map((u) => personRow(u, []))) : null);
  }
  await draw2();
}

function personRow(u, actions) {
  // Actions marked "menu" (Remove, Block) tuck into a ⋯ menu so the name always has room.
  const run = (fn) => async (e) => {
    const b = e.currentTarget; b.disabled = true;
    try { await fn(); } catch (err) { toast(err.message); } b.disabled = false;
  };
  const shown = actions.filter((a) => a[1] !== "menu"), tucked = actions.filter((a) => a[1] === "menu");
  let more = null;
  if (tucked.length) {
    const pop = el("div.cm-person-pop", { hidden: true, role: "menu" }, tucked.map(([label, , fn]) => el("button", { type: "button", role: "menuitem", onclick: run(fn) }, label)));
    const btn = el("button.cm-person-more", { type: "button", "aria-label": `More for ${u.name}`, "aria-haspopup": "menu", "aria-expanded": "false", onclick: (e) => {
      e.stopPropagation(); pop.hidden = !pop.hidden; btn.setAttribute("aria-expanded", String(!pop.hidden));
      if (!pop.hidden) setTimeout(() => document.addEventListener("click", () => { pop.hidden = true; btn.setAttribute("aria-expanded", "false"); }, { once: true }), 0);
    } }, icon("more"));
    more = el("div.cm-person-menu", btn, pop);
  }
  return el("div.cm-person", el("a.cm-who-pic", { href: `/u/${u.handle}`, "aria-label": `${u.name}'s profile` }, avatar(u)),
    el("a.cm-person-name", { href: `/u/${u.handle}` }, el("strong", u.name), el("span.cm-handle", "@" + u.handle)),
    el("div.cm-person-actions", shown.map(([label, cls, fn]) => el(cls ? `button.${cls}` : "button", { type: "button", onclick: run(fn) }, label)), more));
}

// The side panel on bigger screens: you, your shortcuts, and your friends' faces.
async function sidePanel(side, me) {
  const { avatar, avatarStack } = await import("../avatar.js");
  const count = el("span.cm-side-count", { hidden: true }), reqs = el("span.cm-side-count", { hidden: true }), msgs = el("span.cm-side-count", { hidden: true });
  const row = (ic, label, href, badge, sub) => el("a.cm-side-row", { href }, el("span.cm-side-ic", icon(ic)),
    el("span.cm-side-label", label, sub || null), badge || null);
  const churchRow = el("div");
  const lampRow = el("div");
  const faces = el("div.cm-side-faces");
  const card = el("section.cm-side-me", { "data-accent": me.accent ? "" : null },
    el("a.cm-side-who", { href: `/u/${me.handle}` }, avatar(me, "cm-side-pic"), el("span", el("strong", me.name), el("span.hint", "@" + me.handle))),
    el("a.cm-side-view", { href: `/u/${me.handle}` }, "View your profile"));
  if (me.accent) card.style.setProperty("--pf-accent", me.accent);
  clear(side, card,
    // Messages, Friends and Church are the tabs above the feed, and Talks and Lamp are in the
    // main menu, so the side keeps only what isn't anywhere else.
    el("nav.cm-side-nav", { "aria-label": "Shortcuts" },
      row("pray", "Prayer list", "/prayer")),
    faces);
  try {
    const f = await api("/v1/friends");
    count.hidden = false; count.className = "hint"; count.textContent = ` · ${f.friends.length}`;
    if (f.incoming.length) { reqs.hidden = false; reqs.textContent = String(f.incoming.length); reqs.title = "Friend requests"; }
    if (f.friends.length) clear(faces, el("p.cm-side-title", "Your friends"), avatarStack(f.friends, { max: 8, go, onMore: () => go("/community?tab=people") }));
  } catch (e) { /* fine */ }
  try {
    const n = await api("/v1/notifications");
    const m = (n.items || []).filter((x) => x.type === "message").reduce((t, x) => t + (x.count || 1), 0);
    if (m) { msgs.hidden = false; msgs.textContent = m > 9 ? "9+" : String(m); }
  } catch (e) { /* fine */ }
  try {
    const ch = ((await api("/v1/churches")) || {}).churches || [];
    const mine = ch.find((x) => x.status === "active");
    clear(churchRow, mine ? row("church", mine.name, `/community?tab=church&church=${mine.id}`) : row("church", "Find your church", "/community?tab=church"));
  } catch (e) { /* fine */ }
  try {
    const lamp = await import("../path.js");
    const prof = lamp.profile();
    if (!prof) { clear(lampRow, row("lamp", "Lamp", "/lamp/start", null, el("span.hint", " · find your path"))); return; }
    const data = await import("../data.js");
    const M = ((await data.json("devotionals/index.json")) || {}).meta || {};
    const st = lamp.nextStep(prof, M);
    clear(lampRow, st && st.id ? row("lamp", "Today in Lamp", `/devotionals/${st.id}/day/${st.day}`, null, el("span.hint.cm-side-sub", M[st.id].title)) : row("lamp", "Lamp", "/lamp"));
  } catch (e) { clear(lampRow, row("lamp", "Lamp", "/lamp")); }
}
