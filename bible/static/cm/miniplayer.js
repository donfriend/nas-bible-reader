// A small player pinned to the bottom of the screen: play/pause, stop and volume, with the title.
// It lives outside the page, so a narration keeps playing (and stays under your thumb) while you
// move around the app. Stop closes it. Volume is remembered.
import { el, prefs, toast } from "./util.js";

let audio = null, bar = null, playBtn = null, titleEl = null, timeEl = null, vol = null, current = null;
const listeners = new Set();

const fmt = (s) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : "");

function build() {
  audio = new Audio();
  audio.preload = "none";
  audio.volume = Math.min(1, Math.max(0, Number(prefs.get("playerVolume", "1")) || 1));
  playBtn = el("button.mp-btn.mp-play", { type: "button", "aria-label": "Pause", onclick: () => (audio.paused ? audio.play().catch(() => {}) : audio.pause()) });
  const stopBtn = el("button.mp-btn", { type: "button", "aria-label": "Stop", title: "Stop", onclick: stop }, el("span.mp-stop", { "aria-hidden": "true" }));
  titleEl = el("a.mp-title");
  timeEl = el("span.mp-time", { "aria-hidden": "true" });
  vol = el("input.mp-vol", { type: "range", min: 0, max: 1, step: 0.05, value: audio.volume, "aria-label": "Volume",
    oninput: () => { audio.volume = Number(vol.value); prefs.set("playerVolume", String(vol.value)); } });
  const volIcon = el("span.mp-vol-icon", { "aria-hidden": "true" }, "🔊");
  const shareBtn = el("button.mp-btn.mp-share", { type: "button", "aria-label": "Share this recording", title: "Share", onclick: () => shareSheet() });
  shareBtn.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3.5"/><path d="m7.5 8 4.5-4.5L16.5 8"/><path d="M5 12.5v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>';
  bar = el("div.mp", { role: "region", "aria-label": "Now playing", hidden: true }, playBtn, stopBtn, el("div.mp-text", titleEl, timeEl), shareBtn, el("label.mp-vol-wrap", volIcon, vol));
  document.body.appendChild(bar);
  const paint = () => {
    const on = !audio.paused;
    playBtn.textContent = on ? "❚❚" : "▶";
    playBtn.setAttribute("aria-label", on ? "Pause" : "Play");
    for (const f of listeners) f(state());
  };
  for (const ev of ["play", "pause", "ended", "loadstart"]) audio.addEventListener(ev, paint);
  audio.addEventListener("play", () => { if (current) current.cued = false; });
  audio.addEventListener("timeupdate", () => { timeEl.textContent = audio.duration ? `${fmt(audio.currentTime)} / ${fmt(audio.duration)}` : fmt(audio.currentTime); });
  audio.addEventListener("ended", () => { audio.currentTime = 0; paint(); });
}

// Share what's playing: the recording itself as an audio file (so it plays for anyone, no sign-in
// needed), a link to it, or a post to Community. The file is fetched when the sheet opens, so the
// phone's share sheet can open straight away when it's tapped.
async function shareSheet() {
  if (!current) return;
  const item = { ...current };
  const page = item.href ? new URL(item.href, "https://gatherbible.app").pathname + new URL(item.href, "https://gatherbible.app").search : "/";
  const link = "https://gatherbible.app" + page;
  const title = item.title || "A recording from Gather Bible";
  const { sheet } = await import("./everyday.js");
  const box = sheet("Share this recording");
  const status = el("p.hint.mp-share-note", "Getting the recording ready…");
  const sendFile = el("button.btn.primary", { type: "button", disabled: true }, "Send the recording");
  let file = null;
  const canFiles = (f) => { try { return !!(navigator.canShare && navigator.canShare({ files: [f] })); } catch (e) { return false; } };
  fetch(audio.currentSrc || audio.src).then((r) => { if (!r.ok) throw new Error("gone"); return r.blob(); }).then((b) => {
    const name = title.replace(/[^\w\s-]+/g, "").replace(/\s+/g, " ").trim().slice(0, 60) || "Gather Bible";
    file = new File([b], `${name}.mp3`, { type: b.type || "audio/mpeg" });
    sendFile.disabled = false;
    status.textContent = canFiles(file) ? "Sends the audio itself, so it plays for anyone, in any messaging app." : "Saves the audio file so you can attach it to a message or email.";
  }).catch(() => { status.textContent = "The recording couldn't be fetched right now. You can still share the link."; sendFile.hidden = true; });
  sendFile.addEventListener("click", async () => {
    if (!file) return;
    if (canFiles(file)) {
      try { await navigator.share({ files: [file], title, text: `${title}\nFrom Gather Bible: ${link}` }); box.close(); return; }
      catch (e) { if (e && e.name === "AbortError") return; }
    }
    const a = el("a", { href: URL.createObjectURL(file), download: file.name }); document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast("Saved. Attach it to a message or email.");
  });
  const shareLink = el("button.btn", { type: "button", onclick: async () => {
    if (navigator.share) { try { await navigator.share({ title, text: title, url: link }); box.close(); return; } catch (e) { if (e && e.name === "AbortError") return; } }
    try { await navigator.clipboard.writeText(link); toast("Link copied"); box.close(); } catch (e) { window.prompt("Copy this link:", link); }
  } }, "Share the link");
  const post = el("button.btn", { type: "button", onclick: async () => {
    box.close();
    const [{ sheet: s2 }, { composer }] = await Promise.all([import("./everyday.js"), import("./views/community.js")]);
    const b2 = s2("Post to friends");
    b2.body.appendChild(composer(() => b2.close(), { kind: "text", body: `🎧 ${title}\n${link}` }));
  } }, "Post to Community");
  box.body.append(el("p", el("strong", title)), el("div.mp-share-actions", sendFile, shareLink, post), status);
}

export function state() {
  return { src: current && current.src, playing: !!audio && !audio.paused, open: !!bar && !bar.hidden };
}

// Play something (or pause/resume it if it's what's already loaded).
export function play({ src, title, href }) {
  if (!audio) build();
  if (current && current.src === src) { audio.paused ? audio.play().catch(() => {}) : audio.pause(); return; }
  current = { src, title, href };
  // In the phone app the site's audio isn't packaged; it streams from the website.
  const APP = globalThis.GATHER_CONFIG && GATHER_CONFIG.app;
  // Recordings uploaded in the Studio are served by the API (/v1/media/…), wherever it lives.
  const API = ((globalThis.GATHER_CONFIG && GATHER_CONFIG.api) || "").replace(/\/+$/, "");
  audio.src = src.startsWith("/v1/") && API ? API + src : APP && src.startsWith("/") ? "https://gatherbible.app" + src : src;
  titleEl.textContent = title || "Now playing";
  if (href) titleEl.setAttribute("href", href); else titleEl.removeAttribute("href");
  timeEl.textContent = "";
  bar.hidden = false;
  document.documentElement.classList.add("mp-open");
  window.dispatchEvent(new CustomEvent("nbr:playing", { detail: "mini" }));
  audio.play().catch(() => {});
}

// Put something in the bar, ready to play, without starting it. Something already playing is
// left alone. uncue() takes it away again if it was never started.
export function cue({ src, title, href }) {
  if (!audio) build();
  if (current && !audio.paused) return;
  if (current && current.src === src) return;
  current = { src, title, href, cued: true };
  audio.src = src;
  titleEl.textContent = title || "Listen";
  if (href) titleEl.setAttribute("href", href); else titleEl.removeAttribute("href");
  timeEl.textContent = "Tap ▶ to listen";
  bar.hidden = false;
  document.documentElement.classList.add("mp-open");
  for (const f of listeners) f(state());
}
export function uncue(src) {
  if (audio && current && current.src === src && current.cued && audio.paused && !audio.currentTime) stop();
}

export function stop() {
  if (!audio) return;
  audio.pause();
  audio.removeAttribute("src"); audio.load();
  current = null;
  bar.hidden = true;
  document.documentElement.classList.remove("mp-open");
  for (const f of listeners) f(state());
}

// Buttons on the page follow what the player is doing. Returns a function that stops listening.
export function watch(fn) { listeners.add(fn); fn(state()); return () => listeners.delete(fn); }

// Reading a chapter aloud takes over: stop whatever this player had going.
window.addEventListener("nbr:playing", (e) => { if (e.detail !== "mini") stop(); });
