// Sharing devotionals: your progress in The Turn, a single day, or the whole journey.
// "Share…" opens the device's share sheet (Messages, email, …) so you can send it to one person;
// without one, it copies the text and link. Signed-in readers can also post it to their friends
// in Community. Links always point at the public website, so they work for anyone.
import { el, toast } from "./util.js";
import { signedIn } from "./account.js";

export const SITE = "https://nas-bible-reader.pages.dev";
export const devoUrl = (n, id = "the-turn") => `${SITE}/devotionals/${id}${n ? `/day/${n}` : ""}`;
const readLabel = (d) => (d.reading && d.reading.label) || `Proverbs ${d.chapter}`;

// What gets shared. Plain text so it reads well in a text message, an email or a post.
export function journeyText(t) {
  return { title: t.title, text: `${t.title}: ${t.tagline}. ${t.subtitle} By ${t.author}.`, url: devoUrl(0, t.id) };
}
export function progressText(t, count) {
  const total = t.days.length;
  const text = count >= total
    ? `I finished all ${total} days of ${t.title}, ${t.tagline.toLowerCase()}.`
    : `I've finished ${count} of ${total} days of ${t.title}, ${t.tagline.toLowerCase()}.`;
  return { title: t.title, text, url: devoUrl(0, t.id) };
}
export function dayText(t, d, done) {
  const total = t.days.length;
  const lead = done ? `I just finished Day ${d.day} of ${total} in ${t.title}` : `I'm on Day ${d.day} of ${total} in ${t.title}`;
  return { title: `${t.title}: Day ${d.day}`, text: `${lead}: “${d.title}” (${readLabel(d)}). Today’s turn: ${d.turn}`, url: devoUrl(d.day, t.id) };
}
export const asPost = (s) => `${s.text}\n${s.url}`;

// Links to this site inside a post's text become links (to the same page here). Others stay text.
const OWN = /https:\/\/nas-bible-reader\.pages\.dev(\/[A-Za-z0-9\-._~/?#=&%]*)?/g;
export function siteLinks(text) {
  const out = [];
  let last = 0;
  for (const m of String(text).matchAll(OWN)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(el("a", { href: m[1] || "/" }, m[0].replace(/^https:\/\//, "")));
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

async function sendOut(s) {
  if (navigator.share) {
    try { await navigator.share({ title: s.title, text: s.text, url: s.url }); return; }
    catch (e) { if (e && e.name === "AbortError") return; }
  }
  const all = asPost(s);
  try { await navigator.clipboard.writeText(all); toast("Copied. Paste it into a message or email."); }
  catch (e) { window.prompt("Copy this and send it:", all); }
}

async function postToFriends(s) {
  const [{ sheet }, { composer }] = await Promise.all([import("./everyday.js"), import("./views/community.js")]);
  const box = sheet("Post to friends");
  box.body.appendChild(composer(() => box.close(), { kind: "text", body: asPost(s) }));
}

// A row of share buttons. `what` is a function so the text is built when tapped (progress changes).
export function shareRow(what, label = "Share…") {
  return el("p.devo-share",
    el("button.devo-share-btn", { type: "button", onclick: () => sendOut(what()) }, label),
    signedIn() ? el("button.devo-share-btn", { type: "button", onclick: () => postToFriends(what()) }, "Post to friends") : null);
}
