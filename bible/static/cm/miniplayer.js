// A small player pinned to the bottom of the screen: play/pause, stop and volume, with the title.
// It lives outside the page, so a narration keeps playing (and stays under your thumb) while you
// move around the app. Stop closes it. Volume is remembered.
import { el, prefs } from "./util.js";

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
  bar = el("div.mp", { role: "region", "aria-label": "Now playing", hidden: true }, playBtn, stopBtn, el("div.mp-text", titleEl, timeEl), el("label.mp-vol-wrap", volIcon, vol));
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
