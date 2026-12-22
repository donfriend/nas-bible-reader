// Profile pages, like a personal page on a social site but about faith and friendship: a cover,
// a photo, a short bio, a favourite verse, your story, interests, and your posts. /u/<handle>
// shows anyone's page; /u/<handle>?edit=1 (your own) lets you dress it up.
import { el, clear, toast, icon } from "../util.js";
import { api } from "../account.js";
import { go } from "../main.js";
import * as data from "../data.js";
import { avatar, mediaUrl } from "../avatar.js";

export const COVERS = [["morning", "Morning"], ["afternoon", "Afternoon"], ["evening", "Evening"], ["night", "Starry night"], ["still", "Still water"], ["together", "Together"],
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

export async function render(view, p) {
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
  const btn = (ic, text, fn, primary) => el(primary ? "button.pf-btn.primary" : "button.pf-btn", { type: "button", onclick: fn }, el("span.pf-btn-ic", { "aria-hidden": "true" }, ic), text);
  const actions = rel === "self" ? []
    : rel === "friend" ? [btn("✉️", "Message", () => go(`/community?tab=messages&with=${pr.handle}`), true), btn("✓", "Friends", () => {})]
    : rel === "requested" ? [btn("⏳", "Request sent", () => {})]
    : rel === "incoming" ? [btn("✓", "Accept", () => act(() => api("/v1/friends/respond", { method: "POST", body: { handle: pr.handle, accept: true } }), `You and ${pr.name} are friends`), true),
      btn("✕", "Decline", () => act(() => api("/v1/friends/respond", { method: "POST", body: { handle: pr.handle, accept: false } })))]
    : [btn("➕", "Add friend", () => act(() => api("/v1/friends/request", { method: "POST", body: { handle: pr.handle } }), "Friend request sent"), true)];
  const joined = pr.joined ? new Date(pr.joined).toLocaleDateString(undefined, { month: "short", year: "numeric" }) : "";
  const facts = [pr.location && ["📍", pr.location], pr.church_name && ["⛪", pr.church_name]].filter(Boolean);
  const verseHref = (() => { try { const r = data.parseReference(pr.verse_ref); return r ? `/read/${r.book}/${r.chapter}${r.verse ? "#v" + r.verse : ""}` : null; } catch (e) { return null; } })();
  const posts = el("div.pf-posts");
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
            try { await api("/v1/friends/request", { method: "POST", body: { handle: f.handle } }); clear(b, "⏳ Sent"); } catch (err) { toast(err.message); b.disabled = false; } } }, "➕ Add");
          return b;
        }
        if (f.relation === "incoming") {
          const b = el("button.pf-add", { type: "button", onclick: async (e) => { e.stopPropagation(); b.disabled = true;
            try { await api("/v1/friends/respond", { method: "POST", body: { handle: f.handle, accept: true } }); clear(b, "✓ Friends"); } catch (err) { toast(err.message); b.disabled = false; } } }, "✓ Accept");
          return b;
        }
        return el("span.pf-rel", f.relation === "friend" ? "✓ Friends" : f.relation === "requested" ? "⏳ Sent" : "You");
      };
      clear(list, r.friends.length ? r.friends.map((f) => el("div.pf-friend", { role: "button", tabindex: "0", onclick: () => { s.close(); go(`/u/${f.handle}`); } },
        avatar(f), el("span.pf-friend-name", el("strong", f.name), el("span", "@" + f.handle)), relBtn(f)))
        : el("p.hint", "No friends here yet."));
    } catch (e) { clear(list, el("p.hint", e.message)); }
  };
  const editBtn = rel === "self" ? el("button.pf-edit", { type: "button", "aria-label": "Edit profile", title: "Edit profile", onclick: () => go(`/u/${pr.handle}?edit=1`) }, "✏️", el("span", "Edit")) : null;
  clear(view, root);
  root.append(...[
    el("header.pf-head", coverEl(pr), editBtn,
      el("div.pf-id", avatar(pr, "pf-avatar"), el("div.pf-names", el("h1", pr.name), el("p.pf-handle", "@" + pr.handle))),
      pr.bio ? el("p.pf-bio", pr.bio) : rel === "self" ? el("button.pf-bio.pf-bio-empty", { type: "button", onclick: () => go(`/u/${pr.handle}?edit=1`) }, "＋ Add a short bio") : null,
      facts.length ? el("div.pf-facts", facts.map(([ic, t]) => el("span.pf-fact", el("span", { "aria-hidden": "true" }, ic), t))) : null,
      el("div.pf-stats", stat(String(d.friends), d.friends === 1 ? "Friend" : "Friends", showFriends), stat(String(d.posts), d.posts === 1 ? "Post" : "Posts"), joined ? stat(joined, "Joined") : null),
      actions.length ? el("div.pf-actions", actions) : null,
      rel === "self" ? el("div.pf-mine", [["📝", "Notes", "/study"], ["🖍️", "Highlights", "/study?tab=highlights"], ["🔖", "Bookmarks", "/study?tab=bookmarks"], ["🙏", "Prayer", "/prayer"]].map(([ic, t, h]) =>
        el("button.acct-tile", { type: "button", onclick: () => go(h) }, el("span.acct-tile-ic", { "aria-hidden": "true" }, ic), el("span", t)))) : null),
    pr.verse_ref || pr.verse_text ? el(verseHref ? "a.pf-verse" : "div.pf-verse", verseHref ? { href: verseHref } : {},
      el("span.pf-label", "Favourite verse"), pr.verse_text ? el("blockquote", `“${pr.verse_text}”`) : null, el("cite", pr.verse_ref)) : null,
    pr.interests.length ? el("div.pf-chips", pr.interests.map((t) => el("span.pf-chip", t))) : null,
    pr.story ? el("section.panel.pf-story", el("h2", "My story"), pr.story.split(/\n{2,}/).map((t) => el("p", t))) : null,
    rel === "self" && !pr.verse_ref && !pr.story && !pr.av ? el("section.panel.pf-empty", el("p", "Make it yours: add a photo, a cover, a favourite verse and a little of your story."),
      btn("✨", "Dress up my profile", () => go(`/u/${pr.handle}?edit=1`), true)) : null,
    posts].filter(Boolean));
  const cm = await import("./community.js");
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
  const tool = (ic, text, fn) => el("button.pf-btn", { type: "button", onclick: fn }, el("span.pf-btn-ic", { "aria-hidden": "true" }, ic), text);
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
  const save = el("button.pf-btn.primary.pf-save", { type: "submit" }, el("span.pf-btn-ic", { "aria-hidden": "true" }, "✓"), "Save profile");
  const form = el("form.pf-form", { onsubmit: async (e) => {
    e.preventDefault(); save.disabled = true;
    try {
      await api("/v1/profile", { method: "POST", body: { name: name.value, bio: bio.value, location: location.value, church_name: church.value, verse_ref: verseRef.value,
        verse_text: verseText.value, story: story.value, interests: [...chosen], accent: pr.accent || null, cover_preset: pr.cover_preset || null } });
      toast("Profile saved"); go(`/u/${pr.handle}`);
    } catch (err) { toast(err.message); save.disabled = false; }
  } },
    el("section.panel.pf-edit-sec", el("h2", "📷 Photos"),
      el("div.pf-tools", tool("🖼️", "Profile photo", () => avIn.click()), pr.av ? tool("✕", "Remove photo", remove("avatar")) : null,
        tool("🏞️", "Upload a cover", () => cvIn.click())), avIn, cvIn,
      el("span.pf-label", "Or pick a cover"), covers,
      el("span.pf-label", "Accent colour"), accents),
    el("section.panel.pf-edit-sec", el("h2", "🙋 About you"), f("Name", name), f("Bio", bio), el("div.pf-two", f("📍 Where you’re from", location), f("⛪ Church", church))),
    el("section.panel.pf-edit-sec", el("h2", "📖 Favourite verse"), f("Reference", verseRef), f("Words", verseText)),
    el("section.panel.pf-edit-sec", el("h2", "💛 Interests"), chips),
    el("section.panel.pf-edit-sec", el("h2", "✍️ My story"), story),
    el("div.pf-edit-foot", tool("←", "Back", () => go(`/u/${pr.handle}`)), save));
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
