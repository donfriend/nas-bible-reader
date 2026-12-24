// Profile pages, like a personal page on a social site but about faith and friendship: a cover,
// a photo, a short bio, a favourite verse, your story, interests, and your posts. /u/<handle>
// shows anyone's page; /u/<handle>?edit=1 (your own) lets you dress it up.
import { el, clear, toast, icon } from "../util.js";
import { api, API } from "../account.js";
import { go } from "../main.js";
import * as data from "../data.js";
import { avatar, mediaUrl, avatarStack } from "../avatar.js";

export const COVERS = [["morning", "Morning"], ["afternoon", "Afternoon"], ["evening", "Evening"], ["night", "Starry night"], ["still", "Still water"], ["together", "Together"],
  ["path", "Meadow path"], ["dock", "Lake at dawn"], ["church", "Country church"], ["coast", "Coast"], ["olive", "Olive grove"], ["snow", "Snowy pines"],
  ["g-gold", "Gold"], ["g-ocean", "Ocean"], ["g-rose", "Rose"], ["g-forest", "Forest"], ["g-dusk", "Dusk"]];
export const ACCENTS = ["#b0812f", "#c2683c", "#b5485d", "#8e4fa3", "#3f5f7f", "#2f7d78", "#5b7a4f", "#3a3a3a"];
const INTERESTS = ["Worship", "Prayer", "Bible study", "Missions", "Serving", "Youth", "Family", "Marriage", "Recovery", "Music", "Hiking", "Coffee", "Books", "Sports", "Cooking", "Art"];

function coverEl(p, extra) {
  const c = el("div.pf-cover" + (extra || ""));
  if (p.cover_v) c.appendChild(el("img", { src: mediaUrl(p.handle, "cover", p.cover_v), alt: "" }));
  else c.dataset.cover = p.cover_preset || "g-gold";
  if (p.cover_preset && !p.cover_v && !p.cover_preset.startsWith("g-")) c.dataset.photo = p.cover_preset;
  return c;
}

const GIFTS = ["Teaching", "Encouragement", "Hospitality", "Serving", "Giving", "Leadership", "Mercy", "Prayer", "Music", "Wisdom", "Evangelism", "Helping"];
const LINKS = [["website", "globe", "Website"], ["instagram", "insta", "Instagram"], ["facebook", "fb", "Facebook"], ["youtube", "video", "YouTube"]];

// About: the facts people fill in. On your own profile, anything missing shows as a quiet "add" row,
// so the column is never empty; on someone else's it shows what they've shared, plus when they joined.
function aboutCard(pr, self, joined) {
  const edit = () => go(`/u/${pr.handle}?edit=1`);
  const F = [
    ["pin", "Lives in", pr.location, "Add where you live"],
    ["church", "Church", pr.church_name, "Add your church"],
    ["serve", "Serves", pr.serving, "Add where you serve"],
    ["read", "Favourite book", pr.fav_book && data.meta() ? data.bookName(pr.fav_book) : "", "Add your favourite book of the Bible"],
    ["music", "Favourite worship song", pr.fav_song, "Add a favourite worship song"],
  ];
  const rows = F.filter((f) => f[2]).map(([ic, k, v]) => el("li", el("span.pf-about-ic", icon(ic)), el("span", el("small", k), el("strong", v))));
  if (self) rows.push(...F.filter((f) => !f[2]).map(([ic, , , add]) => el("li.pf-about-add", el("button", { type: "button", onclick: edit }, el("span.pf-about-ic", icon(ic)), el("span", add)))));
  if (joined) rows.push(el("li", el("span.pf-about-ic", icon("calendar")), el("span", el("small", "Joined"), el("strong", joined))));
  const bio = pr.bio ? el("p.pf-intro", pr.bio) : self ? el("button.pf-intro.pf-intro-add", { type: "button", onclick: edit }, "+ Add a short bio") : null;
  if (!rows.length && !bio) return null;
  return el("section.panel.pf-card", el("div.pf-card-head", el("h2", "About"), self ? el("button.pf-see", { type: "button", onclick: edit }, "Edit") : null), bio, rows.length ? el("ul.pf-about", rows) : null);
}
// Your own things, tucked into a small menu beside your name.
function mineMenu(pr) {
  const items = [["note", "Notes", "/study"], ["hl", "Highlights", "/study?tab=highlights"], ["bm", "Bookmarks", "/study?tab=bookmarks"], ["pray", "Prayer list", "/prayer"], ["edit", "Edit profile", `/u/${pr.handle}?edit=1`]];
  const pop = el("div.pf-menu-pop", { role: "menu", hidden: true }, items.map(([ic, t, h]) => el("button.pf-menu-item", { type: "button", role: "menuitem", onclick: () => go(h) }, icon(ic), t)));
  const b = el("button.pf-menu-btn", { type: "button", "aria-label": "My notes, highlights and more", "aria-haspopup": "menu", "aria-expanded": "false" }, icon("more"));
  const close = (e) => { if (e && wrap.contains(e.target)) return; pop.hidden = true; b.setAttribute("aria-expanded", "false"); document.removeEventListener("click", close); };
  b.onclick = () => { pop.hidden = !pop.hidden; b.setAttribute("aria-expanded", String(!pop.hidden)); if (!pop.hidden) setTimeout(() => document.addEventListener("click", close)); };
  const wrap = el("div.pf-menu", b, pop);
  return wrap;
}
// On your own profile, the cards you haven't filled in yet invite you to.
function addCard(ic, title, text, pr) {
  return el("button.panel.pf-card.pf-add-card", { type: "button", onclick: () => go(`/u/${pr.handle}?edit=1`) },
    el("span.pf-about-ic", icon(ic)), el("span", el("strong", title), el("span.hint", text)), el("span.pf-add-plus", icon("plus")));
}
function linksCard(pr) {
  const L = LINKS.filter(([k]) => pr.links && pr.links[k]);
  if (!L.length) return null;
  return el("section.panel.pf-card", el("h2", icon("link"), "Links"), el("div.pf-links", L.map(([k, ic, t]) => el("a.pf-link", { href: pr.links[k], target: "_blank", rel: "noopener nofollow" }, icon(ic), t))));
}

export async function render(view, p) {
  if (!data.meta()) { try { await data.loadMeta(); } catch (e) { /* offline */ } }
  const handle = p.handle;
  let d;
  try { d = await api(`/v1/people/${handle}`); }
  catch (e) {
    clear(view, el("section.panel", el("h1", e.code === "profile_required" ? "Join the Community first" : "Profile not found"),
      el("p", e.code === "profile_required" ? "Choose a name and @handle to see people’s profiles." : e.message), el("a.btn.primary", { href: "/community" }, "Open Community")));
    return { title: "Profile" };
  }
  if (p.q.get("edit") && d.relation === "self") return edit(view, d);
  const pr = d.profile;
  const root = el("div.pf");
  if (pr.accent) root.style.setProperty("--pf-accent", pr.accent);
  const rel = d.relation;
  const act = async (fn, okMsg) => { try { await fn(); if (okMsg) toast(okMsg); go(`/u/${pr.handle}`, { replace: true }); } catch (e) { toast(e.message); } };
  const btn = (ic, text, fn, primary) => el(primary ? "button.pf-btn.primary" : "button.pf-btn", { type: "button", onclick: fn }, el("span.pf-btn-ic", icon(ic)), text);
  const actions = rel === "self" || pr.official ? []
    : rel === "friend" ? [btn("mail", "Message", () => go(`/community?tab=messages&with=${pr.handle}`), true), btn("check", "Friends", () => {})]
    : rel === "requested" ? [btn("clock", "Request sent", () => {})]
    : rel === "incoming" ? [btn("check", "Accept", () => act(() => api("/v1/friends/respond", { method: "POST", body: { handle: pr.handle, accept: true } }), `You and ${pr.name} are friends`), true),
      btn("close", "Decline", () => act(() => api("/v1/friends/respond", { method: "POST", body: { handle: pr.handle, accept: false } })))]
    : [btn("plus", "Add friend", () => act(() => api("/v1/friends/request", { method: "POST", body: { handle: pr.handle } }), "Friend request sent"), true)];
  const joined = pr.joined ? new Date(pr.joined).toLocaleDateString(undefined, { month: "short", year: "numeric" }) : "";
  const facts = [pr.location && ["pin", pr.location], pr.church_name && ["church", pr.church_name]].filter(Boolean);
  const verseHref = (() => { try { const r = data.parseReference(pr.verse_ref); return r ? `/read/${r.book}/${r.chapter}${r.verse ? "#v" + r.verse : ""}` : null; } catch (e) { return null; } })();
  const posts = el("div.pf-posts");
  // Friends and photos fill in as they load.
  const friendsBox = el("section.panel.pf-card.pf-friends-card", { hidden: true });
  const photosBox = el("section.panel.pf-card.pf-photos-card", { hidden: true });
  api(`/v1/people/${pr.handle}/friends`).then((r) => {
    if (!r.friends.length) {
      if (rel === "self") { friendsBox.hidden = false; clear(friendsBox, el("h2", icon("people"), "Friends"), el("p.hint", "Find people you know and add them."), el("a.pf-see", { href: "/community?tab=people" }, "Find friends")); }
      return;
    }
    friendsBox.hidden = false;
    clear(headFaces, avatarStack(r.friends, { max: 6, onMore: showFriends, go }));
    clear(friendsBox, el("div.pf-card-head", el("h2", icon("people"), "Friends", el("span.hint", ` · ${r.friends.length}`)), el("button.pf-see", { type: "button", onclick: showFriends }, "See all")),
      avatarStack(r.friends, { max: 10, onMore: showFriends, go }));
  }).catch(() => {});
  api(`/v1/feed?scope=user&handle=${pr.handle}`).then((r) => {
    const keys = r.posts.filter((p) => !p.tagged_in).flatMap((p) => (p.data && p.data.photos) || []).slice(0, 9);
    if (!keys.length) return;
    photosBox.hidden = false;
    clear(photosBox, el("h2", icon("camera"), "Photos"), el("div.pf-grid.pf-photo-grid", keys.map((k) => el("a.pf-photo", { href: `${API}/v1/posts/photo/${k}`, target: "_blank", rel: "noopener" },
      el("img", { src: `${API}/v1/posts/photo/${k}`, alt: "Photo", loading: "lazy" })))));
  }).catch(() => {});
  const headFaces = el("span.pf-line-faces");
  const stat = (n, label, fn) => el(fn ? "button.pf-stat" : "div.pf-stat", fn ? { type: "button", onclick: fn } : {}, el("b", n), el("span", label));
  const showFriends = async () => {
    const { sheet } = await import("../everyday.js");
    const s = sheet(rel === "self" ? "Your friends" : `${pr.name.split(" ")[0]}’s friends`);
    const list = el("div.pf-friends", el("p.hint", "Loading…")); s.body.appendChild(list);
    try {
      const r = await api(`/v1/people/${pr.handle}/friends`);
      const relBtn = (f) => {
        if (f.relation === "none") {
          const b = el("button.pf-add", { type: "button", onclick: async (e) => { e.stopPropagation(); b.disabled = true;
            try { await api("/v1/friends/request", { method: "POST", body: { handle: f.handle } }); clear(b, icon("clock"), "Sent"); } catch (err) { toast(err.message); b.disabled = false; } } }, icon("plus"), "Add");
          return b;
        }
        if (f.relation === "incoming") {
          const b = el("button.pf-add", { type: "button", onclick: async (e) => { e.stopPropagation(); b.disabled = true;
            try { await api("/v1/friends/respond", { method: "POST", body: { handle: f.handle, accept: true } }); clear(b, icon("check"), "Friends"); } catch (err) { toast(err.message); b.disabled = false; } } }, icon("check"), "Accept");
          return b;
        }
        return el("span.pf-rel", f.relation === "friend" ? "Friends" : f.relation === "requested" ? "Sent" : "You");
      };
      clear(list, r.friends.length ? r.friends.map((f) => el("div.pf-friend", { role: "button", tabindex: "0", onclick: () => { s.close(); go(`/u/${f.handle}`); } },
        avatar(f), el("span.pf-friend-name", el("strong", f.name), el("span", "@" + f.handle)), relBtn(f)))
        : el("p.hint", "No friends here yet."));
    } catch (e) { clear(list, el("p.hint", e.message)); }
  };
  const editBtn = rel === "self" ? el("button.pf-edit", { type: "button", "aria-label": "Edit profile", title: "Edit profile", onclick: () => go(`/u/${pr.handle}?edit=1`) }, icon("edit"), el("span", "Edit")) : null;
  clear(view, root);
  root.dataset.tab = "posts";
  const tabBtn = (id, label) => el("button.pf-tab", { type: "button", role: "tab", "data-tab": id, "aria-selected": String(id === "posts"),
    onclick: () => { root.dataset.tab = id; tabs.querySelectorAll("button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === id))); } }, label);
  const tabs = el("div.pf-tabs", { role: "tablist" }, tabBtn("posts", "Posts"), tabBtn("about", "About"));
  root.append(...[
    el("header.pf-head", coverEl(pr), editBtn,
      el("div.pf-id", avatar(pr, "pf-avatar"), el("div.pf-names", el("div.pf-name-row", el("h1", pr.name), pr.official ? el("span.official-badge", { title: "Official ministry account" }, icon("check")) : null, rel === "self" ? mineMenu(pr) : null), el("p.pf-handle", "@" + pr.handle, pr.official ? " · Official ministry account" : ""))),
      el("p.pf-line", el("button.pf-line-link", { type: "button", onclick: showFriends }, el("b", String(d.friends)), d.friends === 1 ? " friend" : " friends"),
        el("span", { "aria-hidden": "true" }, " · "), el("span", el("b", String(d.posts)), d.posts === 1 ? " post" : " posts"), headFaces),
      actions.length ? el("div.pf-actions", actions) : null),
    tabs,
    pr.pray_for ? el("section.panel.pf-card.pf-pray", el("h2", icon("pray"), "Pray for me"), el("p", pr.pray_for))
      : rel === "self" ? addCard("pray", "Pray for me", "Let friends know how to pray for you", pr) : null,
    aboutCard(pr, rel === "self", joined),
    pr.verse_ref || pr.verse_text ? el(verseHref ? "a.pf-verse" : "div.pf-verse", verseHref ? { href: verseHref } : {},
      el("span.pf-label", "Favourite verse"), pr.verse_text ? el("blockquote", `“${pr.verse_text}”`) : null, el("cite", pr.verse_ref))
      : rel === "self" ? addCard("read", "Favourite verse", "Pick a verse that means a lot to you", pr) : null,
    pr.interests.length || pr.gifts.length ? el("section.panel.pf-card", pr.interests.length ? [el("h2", icon("heart"), "Interests"), el("div.pf-chips", pr.interests.map((t) => el("span.pf-chip", t)))] : null,
      pr.gifts.length ? [el("h2", icon("gift"), "Gifts"), el("div.pf-chips", pr.gifts.map((t) => el("span.pf-chip.pf-gift", t)))] : null)
      : rel === "self" ? addCard("heart", "Interests and gifts", "Share what you love and how you like to help", pr) : null,
    friendsBox, photosBox,
    pr.story ? el("section.panel.pf-story", el("h2", icon("edit"), "My story"), pr.story.split(/\n{2,}/).map((t) => el("p", t)))
      : rel === "self" ? addCard("edit", "My story", "Tell friends how you came to know Jesus", pr) : null,
    linksCard(pr) || (rel === "self" ? addCard("link", "Links", "Add your website, Instagram, Facebook or YouTube", pr) : null),
    rel === "self" || rel === "friend" ? el("div.pf-compose") : null,
    posts].filter(Boolean));
  const cm = await import("./community.js");
  // Your own profile: share something new right here, above your posts.
  if (rel === "self") root.querySelector(".pf-compose").appendChild(cm.composer(() => cm.feed(posts, "user", { handle: pr.handle }), { collapsed: true, name: pr.name }));
  // A friend's profile: write on their wall.
  if (rel === "friend") root.querySelector(".pf-compose").appendChild(cm.composer(() => { clear(posts); cm.feed(posts, "user", { handle: pr.handle }); }, { collapsed: true, wall: { handle: pr.handle, name: pr.name } }));
  cm.feed(posts, "user", { handle: pr.handle });
  return { title: pr.name };
}

// Shrink a picked photo in the browser before sending it: a square for the photo, a wide crop for the cover.
function shrink(file, w, h, q) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      const s = Math.max(w / img.width, h / img.height), sw = w / s, sh = h / s;
      c.getContext("2d").drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, 0, 0, w, h);
      URL.revokeObjectURL(url); res(c.toDataURL("image/jpeg", q));
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error("That picture couldn’t be opened.")); };
    img.src = url;
  });
}

async function edit(view, d) {
  const pr = { ...d.profile };
  const root = el("div.pf.pf-editing");
  const setAccent = (c) => { pr.accent = c; root.style.setProperty("--pf-accent", c || ""); };
  setAccent(pr.accent);
  const head = el("header.pf-head");
  const paintHead = () => clear(head, coverEl(pr), el("div.pf-id", avatar(pr, "pf-avatar"), el("div.pf-names", el("h1", pr.name || "Your name"), el("p.pf-handle", "@" + pr.handle))));
  paintHead();
  const filePick = (kind, w, h, q) => {
    const input = el("input", { type: "file", accept: "image/*", hidden: true, onchange: async () => {
      const f = input.files && input.files[0]; if (!f) return;
      try {
        const dataUrl = await shrink(f, w, h, q);
        const r = await api(`/v1/profile/${kind}`, { method: "POST", body: { data: dataUrl } });
        if (kind === "avatar") pr.av = r.v; else pr.cover_v = r.v;
        paintHead(); toast(kind === "avatar" ? "Photo updated" : "Cover updated");
      } catch (e) { toast(e.message); }
      input.value = "";
    } });
    return input;
  };
  const avIn = filePick("avatar", 320, 320, 0.85), cvIn = filePick("cover", 1200, 450, 0.8);
  const remove = (kind) => async () => { try { await api(`/v1/profile/${kind}`, { method: "DELETE" }); if (kind === "avatar") pr.av = null; else pr.cover_v = null; paintHead(); } catch (e) { toast(e.message); } };
  const tool = (ic, text, fn) => el("button.pf-btn", { type: "button", onclick: fn }, el("span.pf-btn-ic", icon(ic)), text);
  const covers = el("div.pf-covers", { role: "group", "aria-label": "Cover" }, COVERS.map(([k, label]) => {
    const b = el("button.pf-cover-pick", { type: "button", "aria-label": label, title: label, "data-cover": k, "aria-pressed": String(!pr.cover_v && pr.cover_preset === k),
      onclick: async () => { pr.cover_preset = k; if (pr.cover_v) await remove("cover")(); covers.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); paintHead(); } });
    if (!k.startsWith("g-")) b.dataset.photo = k;
    return b;
  }));
  const accents = el("div.pf-accents", { role: "group", "aria-label": "Accent colour" }, ACCENTS.map((c) => {
    const b = el("button.pf-accent", { type: "button", "aria-label": c, "aria-pressed": String(pr.accent === c), onclick: () => { setAccent(c); accents.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); } });
    b.style.background = c; return b;
  }));
  const f = (label, input, hint) => el("label.pf-field", el("span.pf-label", label), input, hint ? el("span.hint", hint) : null);
  const name = el("input", { value: pr.name, maxlength: 40 });
  const bio = el("textarea", { rows: 3, maxlength: 300, placeholder: "A line or two about you. What you love, what you’re learning." }, pr.bio || "");
  const location = el("input", { value: pr.location || "", maxlength: 60, placeholder: "Columbus, Ohio" });
  const church = el("input", { value: pr.church_name || "", maxlength: 80, placeholder: "Your church" });
  const verseRef = el("input", { value: pr.verse_ref || "", maxlength: 40, placeholder: "Psalm 46:10" });
  const verseText = el("textarea", { rows: 2, maxlength: 600, placeholder: "The words of the verse fill in by themselves" }, pr.verse_text || "");
  verseRef.addEventListener("change", async () => {
    const r = data.meta() ? data.parseReference(verseRef.value) : null;
    if (!r || !r.verse) return;
    try {
      const vs = await data.verses("kjv", r.book, r.chapter, r.verse, r.verseEnd);
      if (vs.length) verseText.value = vs.map((x) => x[1]).join(" ");
      verseRef.value = data.formatRef(r.book, r.chapter, r.verse, r.verseEnd);
    } catch (e) { /* leave it for them to type */ }
  });
  const story = el("textarea", { rows: 6, maxlength: 2000, placeholder: "How did you come to faith? What has God been teaching you? Share as much or as little as you like." }, pr.story || "");
  const chosen = new Set(pr.interests || []);
  const chips = el("div.pf-chips.pf-chips-pick", INTERESTS.map((t) => {
    const b = el("button.pf-chip", { type: "button", "aria-pressed": String(chosen.has(t)), onclick: () => { chosen.has(t) ? chosen.delete(t) : chosen.add(t); b.setAttribute("aria-pressed", String(chosen.has(t))); } }, t);
    return b;
  }));
  const faithSince = el("input", { value: pr.faith_since || "", inputmode: "numeric", maxlength: 4, placeholder: "2010" });
  const serving = el("input", { value: pr.serving || "", maxlength: 80, placeholder: "Kids ministry, worship team…" });
  const favBook = el("select", el("option", { value: "" }, "Choose a book"), ((data.meta() && data.meta().books) || []).map((b, i) => el("option", { value: i + 1, selected: pr.fav_book === i + 1 }, b)));
  const favSong = el("input", { value: pr.fav_song || "", maxlength: 80, placeholder: "Goodness of God" });
  const prayFor = el("textarea", { rows: 2, maxlength: 280, placeholder: "Something friends can pray about for you" }, pr.pray_for || "");
  const gifts = new Set(pr.gifts || []);
  const giftChips = el("div.pf-chips.pf-chips-pick", GIFTS.map((t) => {
    const b = el("button.pf-chip", { type: "button", "aria-pressed": String(gifts.has(t)), onclick: () => { gifts.has(t) ? gifts.delete(t) : gifts.add(t); b.setAttribute("aria-pressed", String(gifts.has(t))); } }, t);
    return b;
  }));
  const linkIns = LINKS.map(([k, ic, t]) => [k, ic, t, el("input", { type: "url", value: (pr.links || {})[k] || "", placeholder: "https://", maxlength: 200 })]);
  const save = el("button.pf-btn.primary.pf-save", { type: "submit" }, el("span.pf-btn-ic", icon("check")), "Save profile");
  const form = el("form.pf-form", { onsubmit: async (e) => {
    e.preventDefault(); save.disabled = true;
    try {
      await api("/v1/profile", { method: "POST", body: { name: name.value, bio: bio.value, location: location.value, church_name: church.value, verse_ref: verseRef.value,
        verse_text: verseText.value, story: story.value, interests: [...chosen], faith_since: faithSince.value.trim(), serving: serving.value, fav_book: favBook.value ? +favBook.value : null,
        fav_song: favSong.value, pray_for: prayFor.value, gifts: [...gifts], links: Object.fromEntries(linkIns.map(([k, , , inp]) => [k, inp.value.trim()])), accent: pr.accent || null, cover_preset: pr.cover_preset || null } });
      toast("Profile saved"); go(`/u/${pr.handle}`);
    } catch (err) { toast(err.message); save.disabled = false; }
  } },
    el("section.panel.pf-edit-sec", el("h2", icon("camera"), "Photos"),
      el("div.pf-tools", tool("me", "Profile photo", () => avIn.click()), pr.av ? tool("close", "Remove photo", remove("avatar")) : null,
        tool("camera", "Upload a cover", () => cvIn.click())), avIn, cvIn,
      el("span.pf-label", "Or pick a cover"), covers,
      el("span.pf-label", "Accent colour"), accents),
    el("section.panel.pf-edit-sec", el("h2", icon("me"), "About you"), f("Name", name), f("Bio", bio), el("div.pf-two", f("Where you’re from", location), f("Church", church))),
    el("section.panel.pf-edit-sec", el("h2", icon("sparkle"), "Your faith"),
      f("Where you serve", serving),
      el("div.pf-two", f("Favourite book of the Bible", favBook), f("Favourite worship song", favSong)),
      f("How friends can pray for you", prayFor)),
    el("section.panel.pf-edit-sec", el("h2", icon("read"), "Favourite verse"), f("Reference", verseRef), f("Words", verseText)),
    el("section.panel.pf-edit-sec", el("h2", icon("heart"), "Interests"), chips),
    el("section.panel.pf-edit-sec", el("h2", icon("gift"), "Gifts"), el("p.hint", "How God has wired you to help others."), giftChips),
    el("section.panel.pf-edit-sec", el("h2", icon("link"), "Links"), el("p.hint", "Addresses starting with https://"), el("div.pf-two", ...linkIns.map(([k, ic, t, inp]) => f(t, inp)))),
    el("section.panel.pf-edit-sec", el("h2", icon("edit"), "My story"), story),
    el("div.pf-edit-foot", tool("chev", "Back", () => go(`/u/${pr.handle}`)), save));
  clear(view, root);
  root.append(head, form);
  return { title: "Edit profile" };
}

// "Your profile" from the account menu: your page, or the account page if you're not in Community yet.
export async function mine(view) {
  let me = null;
  try { me = await api("/v1/profile"); } catch (e) { /* signed out */ }
  if (me && me.profile) { go(`/u/${me.profile.handle}`, { replace: true }); return { title: "Profile" }; }
  go("/account", { replace: true });
  return { title: "Profile" };
}
