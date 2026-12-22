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
