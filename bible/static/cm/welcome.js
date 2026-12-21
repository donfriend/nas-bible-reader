// Joining the Community: a one-time welcome after the first sign-in, and an occasional gentle
// reminder for people who haven't joined. "Join" makes the Community profile in one tap, with a
// name and @handle worked out for them (they can change both later in Community).
// What we remember is kept per account on this device (nbr.cm.<user id>).
import { el, clear, toast } from "./util.js";
import { api, state } from "./account.js";

const DAY = 864e5;
export const REMIND_EVERY = 7 * DAY, REMIND_MAX = 4;
const HANDLE = /^[a-z0-9_]{3,20}$/;

// ---------------------------------------------------------------- pure helpers (tested)
const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
/** The name friends will see: the Google name, else the email's first part, title-cased. */
export function suggestName({ name, email } = {}) {
  const n = String(name || "").replace(/\s+/g, " ").trim();
  if (n) return n.slice(0, 40);
  const words = String(email || "").split("@")[0].split(/[._\-+\d]+/).filter(Boolean);
  return words.length ? words.map(cap).join(" ").slice(0, 40) : "Friend";
}
/** A valid @handle from the name (or the email): lowercase letters, numbers and _, 3 to 20 long. */
export function suggestHandle(name, email) {
  const clean = (s) => String(s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
  let h = clean(name) || clean(String(email || "").split("@")[0]);
  if (h.length < 3) h = (h + "friend").slice(0, 20);
  return h.slice(0, 20);
}
/** The nth try at a free handle: the base, then base2, base37, base508… always 20 or fewer. */
export function handleTry(base, n, rand = Math.random) {
  if (!n) return base;
  const digits = String(n < 2 ? 2 : Math.floor(10 ** Math.min(n, 4) * (0.1 + 0.9 * rand())));
  return base.slice(0, 20 - digits.length) + digits;
}
/** Should the gentle reminder show now? m is what we remember for this account. */
export function shouldRemind(m, now, declinedThisSession) {
  if (!m || m.member || declinedThisSession) return false;
  if ((m.reminders || 0) >= REMIND_MAX) return false;
  return now - (m.lastShown || m.declinedAt || 0) >= REMIND_EVERY;
}

// ---------------------------------------------------------------- what we remember
const key = (uid) => `nbr.cm.${uid}`;
export function memo(uid) { try { return JSON.parse(localStorage.getItem(key(uid)) || "{}"); } catch (e) { return {}; } }
export function remember(uid, patch) {
  const m = { ...memo(uid), ...patch };
  try { localStorage.setItem(key(uid), JSON.stringify(m)); } catch (e) { /* storage off */ }
  return m;
}
const declinedNow = () => { try { return sessionStorage.getItem("nbr.cm.later") === "1"; } catch (e) { return false; } };
const markDeclinedNow = () => { try { sessionStorage.setItem("nbr.cm.later", "1"); } catch (e) { /* ignore */ } };
/** Community found a profile: never welcome or remind this account again. */
export function markMember(uid) { if (uid) remember(uid, { member: true }); }

/** Make the profile, retrying with a number on the end if the @handle is taken. */
export async function join(name, handle, { auto = true, call = api } = {}) {
  const tries = auto ? 6 : 1;
  for (let n = 0; n < tries; n++) {
    const h = auto ? handleTry(handle, n) : handle;
    try { const r = await call("/v1/profile", { method: "POST", body: { name, handle: h } }); return r.profile || { name, handle: h }; }
    catch (e) { if (e.code !== "handle_taken" || n === tries - 1) throw e; }
  }
  throw new Error("Couldn't find a free @handle. Try another.");
}

// ---------------------------------------------------------------- after signing in
const safe = (n) => (n && /^\/(?!\/)[\w\-./?=&#%]*$/.test(n) ? n : "/");
/** Where to go after a sign-in: the welcome, the first time an account has no Community profile. */
export async function afterSignIn(next) {
  next = safe(next);
  const st = state();
  if (!st.signedIn || !st.uid) return next;
  const m = memo(st.uid);
  if (m.member || m.welcomed) return next;
  try {
    const me = await api("/v1/profile");
    if (me.profile) { markMember(st.uid); return next; }
  } catch (e) { return next; }   // offline or the API is down: never stand in the way of reading
  return "/welcome?next=" + encodeURIComponent(next);
}

// ---------------------------------------------------------------- the welcome page
export async function render(view, { q }) {
  const next = safe(q.get("next"));
  const st = state();
  if (!st.signedIn) { location.replace(next); return {}; }
  remember(st.uid, { welcomed: true });
  const name0 = suggestName(st), handle0 = suggestHandle(name0, st.email);
  clear(view, welcomeCard(view, st, next, name0, handle0));
  return { title: "Welcome" };
}

function welcomeCard(view, st, next, name0, handle0) {
  const name = el("input", { type: "text", maxlength: 40, required: true, autocomplete: "name", value: name0 });
  const handle = el("input", { type: "text", maxlength: 20, required: true, pattern: "[a-z0-9_]{3,20}", autocapitalize: "none", spellcheck: "false", value: handle0,
    oninput: () => { handle.value = handle.value.toLowerCase().replace(/[^a-z0-9_]/g, ""); } });
  const fields = el("div.cm-welcome-fields", { hidden: true },
    el("label.auth-field", el("span", "Your name"), name),
    el("label.auth-field", el("span", "@handle"), handle, el("span.hint", "3 to 20 lowercase letters, numbers or _")));
  const who = el("p.cm-welcome-who", "You'll join as ", el("strong", name0), " ", el("span.cm-handle", "@" + handle0), " ",
    el("button.linkbtn", { type: "button", onclick: () => { fields.hidden = false; who.hidden = true; name.focus(); } }, "Change"));
  const msg = el("p.auth-msg", { role: "status" });
  const joinBtn = el("button.primary.auth-submit", { type: "submit" }, "Join the Community");
  const form = el("form.auth-form", { onsubmit: async (e) => {
    e.preventDefault();
    const h = handle.value.trim();
    if (!name.value.trim()) { msg.className = "auth-msg error"; msg.textContent = "Please enter your name."; return; }
    if (!HANDLE.test(h)) { msg.className = "auth-msg error"; msg.textContent = "A @handle is 3 to 20 lowercase letters, numbers or _."; return; }
    joinBtn.disabled = true; msg.className = "auth-msg"; msg.textContent = "Joining…";
    try {
      const p = await join(name.value.trim(), h, { auto: h === handle0 });
      markMember(st.uid);
      clear(view, joinedCard(p, next));
    } catch (err) { joinBtn.disabled = false; msg.className = "auth-msg error"; msg.textContent = err.message; }
  } }, fields, joinBtn,
    el("button.auth-submit.cm-later", { type: "button", onclick: () => { remember(st.uid, { declinedAt: Date.now() }); markDeclinedNow(); location.assign(next); } }, "Not now"),
    msg,
    el("p.auth-note", el("a", { href: "/help" }, "See how the app works")));
  return el("div.auth-wrap.cm-welcome", el("section.panel.auth-card",
    el("img.auth-logo", { src: "/static/icon.svg", alt: "", width: 44, height: 44 }),
    el("h1", "Welcome to The Holy Bible"),
    el("p.auth-intro", "You're signed in, and your notes, highlights and progress now follow you to every device."),
    el("div.cm-welcome-box",
      el("h2", "Join the Community"),
      el("p", "Share encouragement and prayer requests with your friends. You choose who sees each post, and you can change your name or leave this for later."),
      who),
    form));
}

function joinedCard(p, next) {
  const invite = `${location.origin}/community?tab=people&add=${encodeURIComponent(p.handle)}`;
  return el("div.auth-wrap.cm-welcome", el("section.panel.auth-card",
    el("img.auth-logo", { src: "/static/icon.svg", alt: "", width: 44, height: 44 }),
    el("h1", "You're in"),
    el("p.auth-intro", "Your friends can find you as ", el("strong", p.name), " ", el("span.cm-handle", "@" + p.handle), "."),
    el("div.auth-form",
      el("a.btn.primary.auth-submit", { href: "/community?tab=people" }, "Find friends"),
      el("button.auth-submit", { type: "button", onclick: async () => {
        try { await navigator.clipboard.writeText(invite); toast("Invite link copied. Send it to a friend."); }
        catch (e) { window.prompt("Copy this invite link:", invite); }
      } }, "Copy an invite link"),
      el("a.btn.auth-submit", { href: next }, "Start reading")),
    el("p.auth-note", el("a", { href: "/help" }, "See how the app works")),
    el("p.auth-note", el("a", { href: "/community?edit=1" }, "Edit profile"), " any time to change your name or @handle.")));
}

// ---------------------------------------------------------------- the occasional reminder
/** On the reader and the Devotionals page: a small card, now and then, for people not in Community. */
export async function maybeRemind(view, alive = () => true) {
  const st = state();
  if (!st.signedIn || !st.uid || !navigator.onLine) return;
  const m = memo(st.uid);
  if (!shouldRemind(m, Date.now(), declinedNow())) return;
  try {
    const me = await api("/v1/profile");
    if (me.profile) { markMember(st.uid); return; }
  } catch (e) { return; }
  if (!alive() || view.querySelector(".cm-remind")) return;
  remember(st.uid, { lastShown: Date.now(), reminders: (m.reminders || 0) + 1 });
  const name0 = suggestName(st), handle0 = suggestHandle(name0, st.email);
  const card = el("aside.panel.cm-remind", { role: "region", "aria-label": "Join the Community" });
  const later = () => { card.remove(); markDeclinedNow(); };
  clear(card,
    el("div.cm-remind-text", el("strong", "Join the Community"), el("span", "Share encouragement and prayer requests with friends.")),
    el("div.cm-remind-actions",
      el("button.primary", { type: "button", onclick: async (e) => {
        e.target.disabled = true;
        try {
          const p = await join(name0, handle0);
          markMember(st.uid);
          clear(card, el("div.cm-remind-text", el("strong", `You're in as @${p.handle}`), el("span", "Your friends can find you in Community.")),
            el("div.cm-remind-actions", el("a.btn.primary", { href: "/community?tab=people" }, "Find friends"),
              el("a.btn", { href: "/community?edit=1" }, "Edit profile"),
              el("button.linkbtn", { type: "button", onclick: () => card.remove(), "aria-label": "Close" }, "✕")));
        } catch (err) { e.target.disabled = false; toast(err.message); }
      } }, "Join"),
      el("button", { type: "button", onclick: later }, "Not now")));
  view.prepend(card);
}
