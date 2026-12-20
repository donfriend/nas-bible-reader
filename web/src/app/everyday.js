// Verse images and read aloud (the device's own voices), as in the desktop app.
import { $$, el, toast, prefs } from "./util.js";
import { go } from "./main.js";

// ---------- a simple sheet (same look as the cross-reference pop-up) ----------
export function sheet(title) {
  const body = el("div.xmodal-body"), foot = el("div.xmodal-foot.ev-foot");
  const x = el("button.xm-close", { type: "button", "aria-label": "Close" }, "×");
  const back = el("div.xmodal-backdrop");
  const wrap = el("div.xmodal.ev-sheet", { role: "presentation" }, back,
    el("div.xmodal-box", { role: "dialog", "aria-modal": "true", "aria-label": title }, el("div.xmodal-head", el("h2", title), x), body, foot));
  document.body.appendChild(wrap);
  document.documentElement.classList.add("xm-open");
  const esc = (e) => { if (e.key === "Escape") close(); };
  const close = () => { wrap.remove(); document.documentElement.classList.remove("xm-open"); document.removeEventListener("keydown", esc); };
  back.addEventListener("click", close); x.addEventListener("click", close); document.addEventListener("keydown", esc);
  setTimeout(() => x.focus(), 0);
  return { body, foot, close };
}

// ---------- verse images ----------
const STYLES = [
  { name: "Parchment", bg: ["#f6efe0", "#e9dcc0"], ink: "#3a2c1a", accent: "#8a5a1c" },
  { name: "Walnut", bg: ["#4a3a26", "#2c2217"], ink: "#f6eedd", accent: "#e0c08f" },
  { name: "Dawn", bg: ["#f3d9b8", "#c98b62"], ink: "#2f2016", accent: "#5a3313" },
  { name: "Night", bg: ["#1d2533", "#0f141d"], ink: "#eef1f6", accent: "#d9b779" },
];
function wrapLines(ctx, text, width) {
  const lines = []; let line = "";
  for (const w of text.split(" ")) {
    const test = line ? line + " " + w : w;
    if (ctx.measureText(test).width > width && line) { lines.push(line); line = w; } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}
export function draw(canvas, text, ref, style, square, translation) {
  const W = 1080, H = square ? 1080 : 1350, ctx = canvas.getContext("2d");
  canvas.width = W; canvas.height = H;
  const g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, style.bg[0]); g.addColorStop(1, style.bg[1]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = style.accent; ctx.globalAlpha = 0.35; ctx.lineWidth = 3; ctx.strokeRect(48, 48, W - 96, H - 96); ctx.globalAlpha = 1;
  const serif = 'Georgia, "Times New Roman", serif', margin = 130;
  let size = 64, lines;
  do { ctx.font = `italic ${size}px ${serif}`; lines = wrapLines(ctx, `“${text}”`, W - margin * 2); size -= 2; }
  while (lines.length * size * 1.45 > H - 420 && size > 26);
  size += 2;
  const lh = size * 1.45, top = (H - lines.length * lh - 120) / 2 + size;
  ctx.fillStyle = style.ink; ctx.textAlign = "center";
  lines.forEach((l, i) => ctx.fillText(l, W / 2, top + i * lh));
  ctx.fillStyle = style.accent; ctx.font = `600 40px ${serif}`;
  ctx.fillText(ref, W / 2, top + lines.length * lh + 50);
  ctx.globalAlpha = 0.55; ctx.font = "26px system-ui, sans-serif"; ctx.fillStyle = style.ink;
  ctx.fillText(translation, W / 2, H - 92); ctx.globalAlpha = 1;
}

const nextVerse = (v) => { let n = v.nextElementSibling; while (n && !n.classList.contains("verse")) n = n.nextElementSibling; return n; };

export function shareImage(start, bookTitle, translation, verseText) {
  if (!start) return;
  const verses = [start], s = sheet("Share as image");
  const canvas = el("canvas.ev-canvas", { "aria-label": "Preview of the verse image" });
  let styleIdx = +prefs.get("imgStyle", "0") || 0, square = prefs.get("imgShape", "square") === "square";
  const styles = el("div.ev-styles", { role: "group", "aria-label": "Background" },
    STYLES.map((st, i) => el("button", { type: "button", class: "ev-style ev-style-" + i, onclick: () => { styleIdx = i; prefs.set("imgStyle", i); paint(); } }, st.name)));
  const shape = el("button", { type: "button", onclick: () => { square = !square; prefs.set("imgShape", square ? "square" : "portrait"); paint(); } });
  const more = el("button", { type: "button", onclick: () => { const n = nextVerse(verses[verses.length - 1]); if (n) { verses.push(n); paint(); } } }, "+ Next verse");
  const fewer = el("button", { type: "button", onclick: () => { if (verses.length > 1) { verses.pop(); paint(); } } }, "− Last verse");
  s.body.appendChild(canvas);
  s.body.appendChild(el("div.ev-controls", styles, shape, more, fewer));
  const label = () => {
    const a = +verses[0].dataset.v, b = +verses[verses.length - 1].dataset.v;
    return `${bookTitle}:${a}${b > a ? "–" + b : ""}`;
  };
  function paint() {
    draw(canvas, verses.map(verseText).join(" "), label(), STYLES[styleIdx], square, translation);
    shape.textContent = square ? "Square" : "Portrait";
    $$(".ev-style", styles).forEach((b, i) => b.setAttribute("aria-pressed", String(i === styleIdx)));
    fewer.disabled = verses.length < 2;
    more.disabled = !nextVerse(verses[verses.length - 1]) || verses.length >= 6;
  }
  const fileName = () => label().replace(/[^A-Za-z0-9 _-]+/g, " ").trim() + ".png";
  const blob = () => new Promise((res) => canvas.toBlob(res, "image/png"));
  if (navigator.canShare && window.File) {
    s.foot.appendChild(el("button.primary", { type: "button", onclick: async () => {
      const file = new File([await blob()], fileName(), { type: "image/png" });
      if (navigator.canShare({ files: [file] })) navigator.share({ files: [file], title: label() }).catch(() => {});
      else toast("Sharing images isn't supported here. Use Download instead.");
    } }, "Share…"));
  }
  s.foot.appendChild(el("button", { type: "button", class: navigator.canShare ? "" : "primary", onclick: async () => {
    const url = URL.createObjectURL(await blob());
    const a = el("a", { href: url, download: fileName() }); document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  } }, "Download"));
  if (navigator.clipboard && window.ClipboardItem) {
    s.foot.appendChild(el("button", { type: "button", onclick: async () => {
      try { await navigator.clipboard.write([new window.ClipboardItem({ "image/png": blob() })]); toast("Image copied. Paste it into a message or post."); }
      catch (e) { toast("Couldn't copy the image here. Use Download instead."); }
    } }, "Copy image"));
  }
  paint();
}

// ---------- read aloud ----------
export class Listener {
  static available() { return !!(window.speechSynthesis && window.SpeechSynthesisUtterance); }

  constructor(verses, verseText, button, nextHref) {
    this.synth = window.speechSynthesis; this.verses = verses; this.verseText = verseText; this.button = button; this.nextHref = nextHref;
    this.bar = null; this.idx = 0; this.playing = false; this.paused = false;
    this.rate = parseFloat(prefs.get("ttsRate", "1")) || 1;
    button.addEventListener("click", () => (this.playing ? this.stop() : this.start(null)));
    if (prefs.get("ttsAutostart", "0") === "1") {
      prefs.set("ttsAutostart", "0");
      setTimeout(() => {
        this.start(null);
        setTimeout(() => { if (this.playing && !this.synth.speaking) { this.stop(); toast("Tap ▶ Listen to keep reading aloud."); } }, 1500);
      }, 400);
    }
  }
  voices() {
    const all = this.synth.getVoices();
    const en = all.filter((v) => /^en/i.test(v.lang));
    return en.length ? en : all;
  }
  voice() {
    const name = prefs.get("ttsVoice", ""), all = this.voices();
    return all.find((v) => v.name === name) || all.find((v) => /en[-_]US/i.test(v.lang) && v.localService) || all[0] || null;
  }
  mark(v) {
    $$(".verse.speaking").forEach((x) => x.classList.remove("speaking"));
    if (v) { v.classList.add("speaking"); v.scrollIntoView({ block: "center", behavior: "smooth" }); }
  }
  buildBar() {
    if (this.bar) return this.bar;
    const pp = el("button.primary.tts-pp", { type: "button" }, "Pause");
    pp.addEventListener("click", () => {
      if (this.paused) { this.synth.resume(); this.paused = false; pp.textContent = "Pause"; }
      else { this.synth.pause(); this.paused = true; pp.textContent = "Resume"; }
    });
    const speed = el("select", { "aria-label": "Speed", onchange: () => { this.rate = parseFloat(speed.value); prefs.set("ttsRate", this.rate); this.restart(); } },
      [0.75, 0.9, 1, 1.15, 1.3, 1.5].map((r) => el("option", { value: r, selected: r === this.rate }, r + "×")));
    const voice = el("select.tts-voice", { "aria-label": "Voice", onchange: () => { prefs.set("ttsVoice", voice.value); this.restart(); } });
    const fill = () => {
      const cur = this.voice(); voice.textContent = "";
      for (const v of this.voices()) voice.appendChild(el("option", { value: v.name, selected: !!cur && v.name === cur.name }, v.name));
    };
    fill(); this.synth.addEventListener && this.synth.addEventListener("voiceschanged", fill);
    const cb = el("input", { type: "checkbox", onchange: () => prefs.set("ttsContinue", cb.checked ? "1" : "0") });
    cb.checked = prefs.get("ttsContinue", "0") === "1";
    this.pp = pp;
    this.bar = el("div.tts-bar", { role: "region", "aria-label": "Read aloud" }, pp,
      el("button", { type: "button", onclick: () => this.stop() }, "Stop"), speed, voice, el("label.tts-cont", cb, " Next chapter"));
    document.body.appendChild(this.bar);
    return this.bar;
  }
  speakNext() {
    if (!this.playing) return;
    if (this.idx >= this.verses.length) {
      this.playing = false; this.mark(null);
      if (this.nextHref && prefs.get("ttsContinue", "0") === "1") { prefs.set("ttsAutostart", "1"); this.stop(); go(this.nextHref); return; }
      this.stop(); return;
    }
    const v = this.verses[this.idx], u = new SpeechSynthesisUtterance(this.verseText(v));
    const voice = this.voice(); if (voice) { u.voice = voice; u.lang = voice.lang; }
    u.rate = this.rate;
    u.onend = () => { if (this.playing && !this.paused) { this.idx += 1; this.speakNext(); } };
    u.onerror = (e) => { if (e.error !== "interrupted" && e.error !== "canceled") { this.idx += 1; this.speakNext(); } };
    this.mark(v); this.synth.speak(u);
  }
  restart() { if (!this.playing) return; this.synth.cancel(); this.paused = false; this.pp.textContent = "Pause"; setTimeout(() => this.speakNext(), 60); }
  start(from) {
    this.synth.cancel();
    this.idx = Math.max(0, this.verses.indexOf(from)); this.playing = true; this.paused = false;
    this.buildBar().hidden = false; this.pp.textContent = "Pause";
    this.button.setAttribute("aria-pressed", "true");
    this.speakNext();
  }
  stop() {
    this.playing = false; this.paused = false; this.synth.cancel(); this.mark(null);
    if (this.bar) { this.bar.remove(); this.bar = null; }
    this.button.setAttribute("aria-pressed", "false");
  }
}
