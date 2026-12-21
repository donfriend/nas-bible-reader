// Sign in, create an account, or reset a password: a normal login page of its own.
import { el, clear, toast } from "../util.js";
import { go } from "../main.js";
import * as account from "../account.js";

const safeNext = (n) => (n && /^\/(?!\/)[\w\-./?=&#%]*$/.test(n) ? n : "/");

export async function render(view, { mode = "in", q }) {
  const next = safeNext(q && q.get("next"));
  const st = account.state();
  if (mode === "account" && !st.signedIn) { go("/signin", { replace: true }); return {}; }
  if (st.signedIn && mode !== "reset") return accountPage(view, next);

  const title = { in: "Sign in", up: "Create your account", forgot: "Reset your password", reset: "Choose a new password" }[mode];
  const intro = {
    in: "Welcome back. Sign in to keep your notes, highlights, bookmarks, plans and prayer list in step on all your devices.",
    up: "It's free, always. Your notes, highlights, plans and prayer list will sync on your phone, tablet and computer, and still work offline.",
    forgot: "Enter your account's email and we'll send you a link to choose a new password.",
    reset: "Choose a new password for your account.",
  }[mode];

  const field = (label, input, extra) => el("label.auth-field", el("span", label), input, extra || null);
  const email = el("input", { type: "email", name: "email", autocomplete: "email", required: true, maxlength: 254, autofocus: true });
  const pw = el("input", { type: "password", name: "password", autocomplete: mode === "in" ? "current-password" : "new-password", required: true, minlength: mode === "in" ? 1 : 8, maxlength: 128 });
  const pw2 = el("input", { type: "password", name: "password2", autocomplete: "new-password", required: true, minlength: 8, maxlength: 128 });
  const show = el("button.linkbtn.auth-show", { type: "button", "aria-pressed": "false", onclick: () => {
    const on = pw.type === "password"; pw.type = pw2.type = on ? "text" : "password";
    show.textContent = on ? "Hide" : "Show"; show.setAttribute("aria-pressed", String(on));
  } }, "Show");
  const msg = el("p.auth-msg", { role: "status", "aria-live": "polite" });
  const submit = el("button.primary.auth-submit", { type: "submit" }, { in: "Sign in", up: "Create account", forgot: "Send reset link", reset: "Save new password" }[mode]);

  const form = el("form.auth-form", { novalidate: false, onsubmit: async (e) => {
    e.preventDefault();
    msg.className = "auth-msg"; msg.textContent = "";
    if ((mode === "up" || mode === "reset") && pw.value !== pw2.value) { msg.className = "auth-msg error"; msg.textContent = "The two passwords don't match."; pw2.focus(); return; }
    submit.disabled = true; const label = submit.textContent; submit.textContent = "Please wait…";
    try {
      if (mode === "in") { await account.signIn(email.value.trim(), pw.value); toast("Signed in. Your notes will sync."); go(next); return; }
      if (mode === "up") {
        const r = await account.signUp(email.value.trim(), pw.value);
        if (account.state().signedIn) { toast("Welcome! Your account is ready."); go(next); return; }
        msg.textContent = r;
      }
      if (mode === "forgot") msg.textContent = await account.forgot(email.value.trim());
      if (mode === "reset") { await account.newPassword(pw.value); toast("Password changed."); go("/"); return; }
    } catch (err) { msg.className = "auth-msg error"; msg.textContent = err.message; }
    submit.disabled = false; submit.textContent = label;
  } },
    mode !== "reset" ? field("Email", email) : null,
    mode !== "forgot" ? field(mode === "reset" ? "New password" : "Password", pw, show) : null,
    mode === "in" ? el("p.auth-aside", el("a", { href: "/forgot" + (next !== "/" ? "?next=" + encodeURIComponent(next) : "") }, "Forgot password?")) : null,
    mode === "up" || mode === "reset" ? field("Confirm password", pw2) : null,
    mode === "up" || mode === "reset" ? el("p.hint", "At least 8 characters.") : null,
    submit, msg);

  const q2 = next !== "/" ? "?next=" + encodeURIComponent(next) : "";
  const swap = {
    in: el("p.auth-swap", "New here? ", el("a", { href: "/signup" + q2 }, "Create an account")),
    up: el("p.auth-swap", "Already have an account? ", el("a", { href: "/signin" + q2 }, "Sign in")),
    forgot: el("p.auth-swap", el("a", { href: "/signin" + q2 }, "Back to sign in")),
    reset: null,
  }[mode];

  clear(view, el("div.auth-wrap", el("section.panel.auth-card",
    el("img.auth-logo", { src: "/static/icon.svg", alt: "", width: 44, height: 44 }),
    el("h1", title), el("p.auth-intro", intro), form, swap,
    el("p.auth-note", "Signing in is optional. Without an account, everything stays in this browser."))));
  (mode === "reset" ? pw : email).focus();
  return { title };
}

// ---------- signed in: your account ----------
function when(iso) {
  if (!iso) return "not yet";
  const mins = Math.round((Date.now() - new Date(iso)) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} minute${mins === 1 ? "" : "s"} ago`;
  return new Date(iso).toLocaleString();
}

function accountPage(view, next) {
  const card = el("section.panel.auth-card");
  let off = null, seen = false;
  const draw = (st) => {
    if (card.isConnected) seen = true; else if (seen) { if (off) off(); return; }
    if (!st.signedIn) { go("/signin", { replace: true }); return; }
    clear(card,
      el("div.acct-badge.acct-badge-lg", { "aria-hidden": "true" }, (st.email || "?")[0].toUpperCase()),
      el("h1", "Your account"),
      el("p.auth-intro", "Signed in as ", el("strong", st.email || "you"), "."),
      el("p", st.syncing ? "Syncing…" : `Notes, highlights, bookmarks, plans and prayer list last synced ${when(st.lastSync)}.`,
        navigator.onLine ? "" : " You're offline; changes will sync when you're back online."),
      st.error ? el("p.auth-msg.error", st.error) : null,
      el("div.btnrow",
        el("button.primary", { type: "button", onclick: () => account.sync() }, "Sync now"),
        next !== "/" ? el("a.btn", { href: next }, "Continue") : null,
        el("button", { type: "button", onclick: () => { account.signOut(); toast("Signed out. Your notes stay on this device."); go("/"); } }, "Sign out")),
      el("p.auth-swap", el("a", { href: "/reset-password" }, "Change password")));
  };
  off = account.onAccount(draw);
  clear(view, el("div.auth-wrap", card));
  draw(account.state());
  return { title: "Your account", cleanup: () => off && off() };
}

// Shown instead of My Study, the prayer list or plans when nobody is signed in.
export function renderGate(view, path) {
  const what = /^\/plans/.test(path) ? "Reading plans" : /^\/prayer/.test(path) ? "Your prayer list" : /^\/community/.test(path) ? "Friends and posts" : "My Study";
  const q = "?next=" + encodeURIComponent(path);
  clear(view, el("div.auth-wrap", el("section.panel.auth-card",
    el("img.auth-logo", { src: "/static/icon.svg", alt: "", width: 44, height: 44 }),
    el("h1", what),
    el("p.auth-intro", "Bookmarks, highlights, notes, reading plans, your prayer list and reading streak are kept in a free account, so they're with you on your phone, tablet and computer."),
    el("div.auth-form",
      el("a.btn.primary.auth-submit", { href: "/signup" + q }, "Create a free account"),
      el("a.btn.auth-submit", { href: "/signin" + q }, "Sign in")),
    el("p.auth-note", "Reading, searching, listening, cross-references, history notes, original words, topics and the devotional are free for everyone, no account needed."))));
  return { title: what };
}
