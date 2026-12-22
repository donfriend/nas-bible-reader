// A person's picture: their profile photo if they've added one, otherwise their initial.
import { el } from "./util.js";
import { API } from "./account.js";

export const mediaUrl = (handle, kind, v) => `${API}/v1/people/${encodeURIComponent(handle)}/${kind}?v=${encodeURIComponent(v)}`;
export function avatar(u, cls = "") {
  const name = (u && u.name) || "?";
  const tag = "span.acct-badge" + (cls ? "." + cls : "");
  if (u && u.av && u.handle) return el(tag + ".has-photo", { "aria-hidden": "true" }, el("img", { src: mediaUrl(u.handle, "avatar", u.av), alt: "", loading: "lazy", decoding: "async" }));
  return el(tag, { "aria-hidden": "true" }, name.trim()[0].toUpperCase());
}
export const profileHref = (u) => `/u/${u.handle}`;

// Overlapping round faces, each one opening that person's profile; "+N" opens the whole list.
export function avatarStack(people, { max = 8, onMore, go } = {}) {
  const shown = people.slice(0, max);
  const open = (u) => (e) => { e.preventDefault(); if (go) go(profileHref(u)); else location.href = profileHref(u); };
  return el("div.av-stack", shown.map((u) => el("a.av-stack-item", { href: profileHref(u), title: u.name, "aria-label": `${u.name}'s profile`, onclick: open(u) }, avatar(u))),
    people.length > max ? el("button.av-stack-more", { type: "button", "aria-label": `See all ${people.length}`, onclick: onMore }, `+${people.length - max}`) : null);
}
