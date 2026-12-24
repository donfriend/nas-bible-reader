// The story editor: a full-screen 9:16 canvas. A photo (drag and pinch to place it) or a coloured
// background; text you can add, drag, pinch, rotate and style (font, colour, alignment, a highlight
// behind it); a verse card; emoji; a link chip for something shared from the app; a trash target
// to drop things on; and undo. Sharing draws it all to a 1080x1920 picture with a canvas.
import { el, clear, toast, icon } from "./util.js";
import { api } from "./account.js";
import * as data from "./data.js";

const W = 1080, H = 1920;
// Backgrounds: two colours for a gradient at 160 degrees (the same as the bg-* classes).
export const BG = {
  gold: ["#d6b25c", "#8a6a1f"], sage: ["#7f9b74", "#33452f"], rust: ["#d9773e", "#7a3418"], plum: ["#8e6bb0", "#3e2a55"],
  night: ["#3a4560", "#141821"], sky: ["#6fa3c7", "#2c5370"], rose: ["#e8a0a8", "#9c4a5a"], sea: ["#4fb3a9", "#1d5560"],
  dawn: ["#f6d365", "#fda085"], dusk: ["#a18cd1", "#fbc2eb"], ink: ["#2b2b2b", "#000000"], snow: ["#ffffff", "#e6e1d6"],
};
const FONTS = {
  classic: { name: "Classic", css: 'Georgia, "Times New Roman", serif', weight: 500, style: "normal" },
  modern: { name: "Modern", css: '-apple-system, BlinkMacSystemFont, "Segoe UI", "Helvetica Neue", Arial, sans-serif', weight: 600, style: "normal" },
  strong: { name: "Strong", css: '"Arial Black", "Helvetica Neue", Impact, sans-serif', weight: 900, style: "normal" },
  hand: { name: "Hand", css: '"Snell Roundhand", "Segoe Script", "Bradley Hand", "Brush Script MT", cursive', weight: 500, style: "normal" },
  type: { name: "Typewriter", css: '"Courier New", Courier, monospace', weight: 700, style: "normal" },
};
const COLORS = ["#ffffff", "#1d1a16", "#d6b25c", "#e5484d", "#f08c3a", "#f5d547", "#4caf73", "#3f8ee0", "#8e6bb0", "#f2a2c0"];
const EMOJI = ["✝️", "🙏", "❤️", "🔥", "✨", "🌅", "🎄", "⭐", "🕊️", "📖", "🙌", "😊", "😂", "🥰", "👏", "💪", "🌿", "☕", "🎶", "⛪", "🌟", "💛", "🤍", "🎁"];
const TEXT_SIZE = 72, TEXT_MAX = 860, LINE = 1.25;
const reduced = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const lum = (hex) => { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };

// One canvas for measuring, so the screen and the finished picture wrap text the same way.
const measure = document.createElement("canvas").getContext("2d");
const fontStr = (f, size, italic) => `${italic ? "italic " : ""}${f.weight} ${size}px ${f.css}`;
function wrap(text, font, max) {
  measure.font = font;
  const out = [];
  for (const para of String(text).split("\n")) {
    let line = "";
    for (const word of para.split(/(\s+)/)) {
      const t = line + word;
      if (measure.measureText(t).width > max && line.trim()) { out.push(line.trimEnd()); line = word.trimStart(); }
      else line = t;
    }
    out.push(line.trimEnd());
  }
  return out;
}
// Each kind of thing on the canvas, laid out in canvas units (1080 wide).
function layout(it) {
  if (it.type === "text") {
    const f = FONTS[it.font] || FONTS.classic;
    // Wrap to the width of the canvas at this size, so bigger words take more lines instead of running off the edge.
    const lines = wrap(it.text, fontStr(f, TEXT_SIZE), Math.max(160, Math.min(TEXT_MAX, (W - 120) / Math.max(it.scale || 1, 0.2))));
    measure.font = fontStr(f, TEXT_SIZE);
    const widths = lines.map((l) => measure.measureText(l).width);
    return { lines, widths, w: Math.max(40, ...widths) + (it.pill ? 48 : 0), h: lines.length * TEXT_SIZE * LINE + (it.pill ? 20 : 0) };
  }
  if (it.type === "verse") {
    const lines = wrap(`“${it.text}”`, fontStr(FONTS.classic, 50, true), 740);
    return { lines, w: 840, h: 64 + lines.length * 50 * 1.35 + 24 + 40 + 56 };
  }
  if (it.type === "emoji") return { w: 170, h: 170 };
  if (it.type === "video") { const lines = wrap(it.title || "Watch on YouTube", fontStr(FONTS.modern, 38), 700).slice(0, 2); return { lines, w: 780, h: 20 + 760 * 9 / 16 + 30 + lines.length * 48 + 52 }; }
  if (it.type === "link") { measure.font = fontStr(FONTS.modern, 40); const tw = measure.measureText(it.text).width; return { w: tw + 120, h: 92 }; }
  return { w: 100, h: 100 };
}

const thumbs = new Map();   // video id -> { img, canvasOk }
const ytId = (s) => {
  const t = String(s || "").trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(t)) return t;
  const m = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/.exec(t);
  return m ? m[1] : null;
};
function loadThumb(id, then) {
  if (thumbs.has(id)) return thumbs.get(id);
  const src = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, t = { img: new Image(), canvasOk: true, src };
  thumbs.set(id, t);
  t.img.crossOrigin = "anonymous";
  t.img.onload = then;
  // Without permission to draw it into the picture, show it here and draw a plain card in the picture.
  t.img.onerror = () => { t.canvasOk = false; const im = new Image(); im.onload = then; im.src = src; t.img = im; };
  t.img.src = src;
  return t;
}

export async function open(done, preset = {}) {
  let st = { bg: BG[preset.bg] ? preset.bg : "gold", photo: null, items: [] };
  // Photos by key: undo keeps only the key and the placing, never the picture itself.
  const photos = new Map();
  const pimg = () => (st.photo ? photos.get(st.photo.key) : null);
  let seq = 0;
  const nid = () => ++seq;
  if (preset.body) st.items.push({ id: nid(), type: "text", text: preset.body.length > 220 ? preset.body.slice(0, 217).replace(/\s+\S*$/, "") + "…" : preset.body,
    font: "classic", color: "#ffffff", align: "center", pill: false, x: 0.5, y: 0.42, scale: preset.body.length > 120 ? 0.62 : 0.85, rot: 0 });
  if (preset.link) st.items.push({ id: nid(), type: "link", text: preset.link_title || "Open", x: 0.5, y: 0.8, scale: 1, rot: 0 });
  const undo = [];
  const snap = () => { undo.push(JSON.stringify(st, (k, v) => (k[0] === "_" ? undefined : v))); if (undo.length > 40) undo.shift(); undoBtn.disabled = false; };
  const restore = () => {
    if (!undo.length || editing) return;
    st = JSON.parse(undo.pop());
    undoBtn.disabled = !undo.length; selected = null; paint();
  };
  let selected = null;

  // ---- the screen
  const stage = el("div.sty-ed-stage", { role: "img", "aria-label": "Your story" });
  const bgLayer = el("div.sty-ed-bg"), layer = el("div.sty-ed-layer");
  const hint = el("p.sty-ed-hint", "Tap to type");
  // Guides while moving and turning: the centre lines, and a line through the thing when it's level.
  const gV = el("div.sty-ed-guide.is-v", { "aria-hidden": "true" }), gH = el("div.sty-ed-guide.is-h", { "aria-hidden": "true" });
  const gA = el("div.sty-ed-guide.is-a", { "aria-hidden": "true" });
  const angle = el("span.sty-ed-angle", { "aria-hidden": "true" });
  stage.append(bgLayer, layer, gV, gH, gA, angle, hint);
  const trash = el("div.sty-ed-trash", { "aria-hidden": "true" }, icon("trash"));
  const undoBtn = el("button.sty-ed-btn", { type: "button", "aria-label": "Undo", title: "Undo", disabled: true, onclick: () => restore() }, icon("undo"));
  const tool = (ic, label, fn) => el("button.sty-ed-btn", { type: "button", "aria-label": label, title: label, onclick: fn }, icon(ic));
  const file = el("input", { type: "file", accept: "image/*", hidden: true });
  const panel = el("div.sty-ed-panel", { hidden: true });
  const shareBtn = el("button.sty-ed-share", { type: "button", "aria-label": "Share to your story" }, "Share ", icon("chev"));
  const wrapEl = el("div.sty-ed-wrap", stage, trash);
  const root = el("div.sty-ed", { role: "dialog", "aria-modal": "true", "aria-label": "Add a story" },
    el("header.sty-ed-top",
      tool("close", "Close", () => close()), undoBtn, el("span.sty-ed-spacer"),
      tool("text", "Add text", () => addText()), tool("smile", "Emoji", () => showPanel("emoji")), tool("read", "Verse", () => showPanel("verse")), tool("video", "YouTube video", () => showPanel("video")),
      tool("camera", "Photo", () => file.click()), tool("palette", "Background", () => showPanel("bg"))),
    wrapEl, panel,
    el("footer.sty-ed-foot", el("span.sty-ed-note", icon("people"), " Friends see it for 24 hours"), shareBtn), file);
  document.body.appendChild(root);
  document.documentElement.classList.add("xm-open");
  // iPhone: the keyboard shrinks the visible area without resizing the page; keep the editor inside it.
  const vv = window.visualViewport;
  const fitVV = () => { if (!vv) return; root.style.height = `${vv.height}px`; root.style.top = `${vv.offsetTop}px`; };
  if (vv) { vv.addEventListener("resize", fitVV); vv.addEventListener("scroll", fitVV); fitVV(); }
  const noZoom = (e) => e.preventDefault();
  for (const t of ["gesturestart", "gesturechange", "gestureend"]) root.addEventListener(t, noZoom, { passive: false });
  const key = (e) => { if (e.key === "Escape" && !editing) close(); if ((e.metaKey || e.ctrlKey) && e.key === "z") { e.preventDefault(); restore(); } };
  document.addEventListener("keydown", key);
  function close() {
    root.remove(); document.documentElement.classList.remove("xm-open"); document.removeEventListener("keydown", key); window.removeEventListener("resize", fit);
    if (vv) { vv.removeEventListener("resize", fitVV); vv.removeEventListener("scroll", fitVV); }
  }

  // Fit a 9:16 stage into the space between the bars.
  let u = 0.3;
  function fit() {
    const r = { width: wrapEl.clientWidth - 12, height: wrapEl.clientHeight };
    let h = r.height, w = h * 9 / 16;
    if (w > r.width) { w = r.width; h = w * 16 / 9; }
    stage.style.width = `${w}px`; stage.style.height = `${h}px`;
    u = w / W; stage.style.setProperty("--u", `${u}px`);
    paint();
  }
  window.addEventListener("resize", fit);

  // ---- drawing on screen
  // Where the photo sits, in canvas units; px/py are kept so the photo always covers the whole canvas.
  function photoBox() {
    const ph = pimg(); if (!ph) return null;
    const { img } = ph, s0 = Math.max(W / img.naturalWidth, H / img.naturalHeight) * st.photo.scale;
    const w = img.naturalWidth * s0, h = img.naturalHeight * s0;
    const mx = (w - W) / 2 / W, my = (h - H) / 2 / H;
    st.photo.px = Math.min(mx, Math.max(-mx, st.photo.px)); st.photo.py = Math.min(my, Math.max(-my, st.photo.py));
    return { img, w, h, x: W / 2 + st.photo.px * W - w / 2, y: H / 2 + st.photo.py * H - h / 2 };
  }
  let picEl = null;
  function placeBg() {
    const b = photoBox(); if (!b || !picEl) return;
    picEl.style.width = `${b.w * u}px`; picEl.style.height = `${b.h * u}px`; picEl.style.left = `${b.x * u}px`; picEl.style.top = `${b.y * u}px`;
  }
  function paintBg() {
    clear(bgLayer); picEl = null; bgLayer.style.background = "";
    const ph = pimg();
    if (ph) {
      picEl = el("img", { src: ph.src, alt: "", draggable: "false" });
      bgLayer.className = "sty-ed-bg has-photo"; bgLayer.appendChild(picEl); placeBg();
    } else {
      bgLayer.className = "sty-ed-bg";
      const [a, b] = BG[st.bg]; bgLayer.style.background = `linear-gradient(160deg, ${a}, ${b})`;
    }
  }
  const nodes = new Map();
  function place(it) {
    const node = nodes.get(it.id); if (!node) return;
    node.style.left = `${it.x * 100}%`; node.style.top = `${it.y * 100}%`;
    node.style.transform = `translate(-50%, -50%) rotate(${it.rot}rad) scale(${it.scale})`;
    const h = node.querySelector(".sty-ed-handle"); if (h) h.style.transform = `scale(${1 / it.scale})`;
  }
  function itemEl(it) {
    const L = layout(it);
    const node = el(`div.sty-ed-item.t-${it.type}${selected === it.id ? ".is-sel" : ""}${editingId === it.id ? ".is-editing" : ""}`, { "data-id": it.id });
    nodes.set(it.id, node);
    if (it.type === "text") {
      const f = FONTS[it.font] || FONTS.classic;
      node.style.fontFamily = f.css; node.style.fontWeight = f.weight; node.style.fontSize = `${TEXT_SIZE * u}px`;
      node.style.textAlign = it.align; node.style.width = `${L.w * u}px`;
      const fg = it.pill ? (lum(it.color) > 0.6 ? "#1d1a16" : "#ffffff") : it.color;
      L.lines.forEach((ln, i) => {
        const row = el("div.sty-ed-line"); const span = el("span", ln || " ");
        span.style.color = fg;
        if (it.pill) { span.style.background = it.color; span.style.padding = `${4 * u}px ${18 * u}px`; span.style.borderRadius = `${16 * u}px`; }
        else span.classList.add("is-shadow");
        row.appendChild(span); node.appendChild(row);
      });
    } else if (it.type === "verse") {
      node.style.width = `${L.w * u}px`; node.style.padding = `${64 * u}px ${50 * u}px ${56 * u}px`;
      node.style.borderRadius = `${36 * u}px`;
      const q = el("p.sty-ed-vq"); q.style.fontSize = `${50 * u}px`; q.textContent = L.lines.join("\n");
      const r = el("p.sty-ed-vr"); r.style.fontSize = `${40 * u}px`; r.style.marginTop = `${24 * u}px`; r.textContent = it.ref;
      node.append(q, r);
    } else if (it.type === "video") {
      node.style.width = `${L.w * u}px`; node.style.padding = `${20 * u}px`; node.style.borderRadius = `${32 * u}px`;
      const t = loadThumb(it.vid, paint);
      const im = el("img", { src: t.src, alt: "", draggable: "false" });
      im.addEventListener("error", () => { im.hidden = true; });
      const pic = el("div.sty-ed-vthumb", im, el("span.sty-ed-vplay", icon("play")));
      pic.style.height = `${760 * 9 / 16 * u}px`; pic.style.borderRadius = `${20 * u}px`;
      const tt = el("p.sty-ed-vtitle"); tt.style.fontSize = `${38 * u}px`; tt.style.margin = `${30 * u}px ${10 * u}px 0`; tt.textContent = L.lines.join("\n");
      const by = el("p.sty-ed-vby"); by.style.fontSize = `${30 * u}px`; by.style.margin = `${8 * u}px ${10 * u}px ${6 * u}px`; by.textContent = it.author ? `${it.author} · YouTube` : "YouTube";
      node.append(pic, tt, by);
    } else if (it.type === "emoji") {
      node.style.fontSize = `${150 * u}px`; node.textContent = it.text;
    } else if (it.type === "link") {
      // The same chip the picture gets: a link sign and the title.
      node.style.fontSize = `${40 * u}px`; node.style.padding = `${22 * u}px ${36 * u}px`; node.textContent = `🔗 ${it.text}`;
    }
    if (selected === it.id) {
      const h = el("span.sty-ed-handle", { role: "button", "aria-label": "Turn and resize", title: "Turn and resize" });
      h.addEventListener("pointerdown", (e) => handleDrag(e, it, node));
      node.appendChild(h);
    }
    node.addEventListener("pointerdown", (e) => itemDrag(e, it, node));
    return node;
  }
  function paint() {
    paintBg(); nodes.clear();
    clear(layer, st.items.map(itemEl));
    for (const it of st.items) place(it);
    hint.hidden = !!(st.items.length || st.photo);
    shareBtn.disabled = !(st.items.length || st.photo);
  }

  // ---- gestures: one finger moves, two fingers pinch and turn; drop on the trash to delete
  const center = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const ang = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
  let active = null;   // a gesture in progress takes any further fingers
  // Snapping, like other story apps: to the centre lines while moving, and level (or 45°, 90°…) while turning.
  const SNAP_PX = 8, SNAP_ANG = 5 * Math.PI / 180, STEP_ANG = Math.PI / 4;
  let snapState = "";
  const buzz = (state) => { if (state && state !== snapState && navigator.vibrate) { try { navigator.vibrate(8); } catch (e) { /* not on this phone */ } } snapState = state; };
  function snapRot(r) {
    const k = Math.round(r / STEP_ANG), near = k * STEP_ANG;
    return Math.abs(r - near) < SNAP_ANG ? { r: near, on: true, deg: Math.round(((k * 45) % 360 + 540) % 360 - 180) } : { r, on: false };
  }
  function guides(it, sx, sy, sr) {
    gV.classList.toggle("is-on", !!sx); gH.classList.toggle("is-on", !!sy);
    const show = it && sr && sr.on;
    gA.classList.toggle("is-on", !!show); angle.hidden = !it || !(it._turning);
    if (it) {
      gA.style.left = `${it.x * 100}%`; gA.style.top = `${it.y * 100}%`; gA.style.transform = `translate(-50%, -50%) rotate(${it.rot}rad)`;
      angle.style.left = `${it.x * 100}%`; angle.style.top = `${it.y * 100}%`;
      let d = Math.round(it.rot * 180 / Math.PI) % 360; if (d > 180) d -= 360; if (d <= -180) d += 360;
      angle.textContent = `${d}°`;
    }
    buzz([sx ? "x" : "", sy ? "y" : "", show ? "a" + sr.deg : ""].join(""));
  }
  const noGuides = () => { gV.classList.remove("is-on"); gH.classList.remove("is-on"); gA.classList.remove("is-on"); angle.hidden = true; snapState = ""; };
  function gesture(e, target, { onTap, canTrash, apply, update }) {
    e.preventDefault(); e.stopPropagation();
    const pts = new Map(); let base = null, moved = false, snapped = false, overTrash = false;
    const t0 = Date.now(), start = { x: e.clientX, y: e.clientY };
    const rect = stage.getBoundingClientRect();
    const reset = () => {
      const p = [...pts.values()];
      base = { ...target(), p0: p[0], c: p.length > 1 ? center(p[0], p[1]) : p[0], d: p.length > 1 ? dist(p[0], p[1]) : 0, a: p.length > 1 ? ang(p[0], p[1]) : 0, n: p.length };
    };
    const down = (ev) => { pts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY }); reset(); };
    const move = (ev) => {
      if (!pts.has(ev.pointerId)) return;
      pts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (!moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 6) return;
      if (!moved) { moved = true; if (canTrash) root.classList.add("is-dragging"); }
      if (!snapped) { snap(); snapped = true; }
      const p = [...pts.values()];
      if (p.length !== base.n) reset();
      const c = p.length > 1 ? center(p[0], p[1]) : p[0];
      const dx = (c.x - base.c.x) / rect.width, dy = (c.y - base.c.y) / rect.height;
      const k = p.length > 1 && base.d ? dist(p[0], p[1]) / base.d : 1;
      const da = p.length > 1 ? ang(p[0], p[1]) - base.a : 0;
      apply(base, dx, dy, k, da, rect, p.length);
      if (canTrash) {
        const tr = trash.getBoundingClientRect();
        overTrash = ev.clientX > tr.left - 20 && ev.clientX < tr.right + 20 && ev.clientY > tr.top - 20 && ev.clientY < tr.bottom + 20;
        trash.classList.toggle("is-hot", overTrash);
      }
      if (update) update(); else paint();
    };
    const up = (ev) => {
      pts.delete(ev.pointerId);
      if (pts.size) { reset(); return; }
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); active = null;
      root.classList.remove("is-dragging"); trash.classList.remove("is-hot"); noGuides();
      if (canTrash && overTrash) { canTrash(); paint(); return; }
      if (moved) paint();
      if (!moved && Date.now() - t0 < 400 && onTap) onTap();
    };
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); reset();
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
    active = down;
  }
  function itemDrag(e, it) {
    if (e.target.classList.contains("sty-ed-handle")) return;
    if (active) { e.preventDefault(); e.stopPropagation(); active(e); return; }
    if (selected !== it.id) { selected = it.id; paint(); }
    gesture(e, () => ({ x: it.x, y: it.y, scale: it.scale, rot: it.rot }), {
      onTap: () => { if (it.type === "text") editText(it); },
      canTrash: () => { st.items = st.items.filter((x) => x !== it); selected = null; },
      apply: (b, dx, dy, k, da, rect, fingers) => {
        let x = Math.min(1.05, Math.max(-0.05, b.x + dx)), y = Math.min(1.05, Math.max(-0.05, b.y + dy));
        const sx = Math.abs(x - 0.5) * rect.width < SNAP_PX, sy = Math.abs(y - 0.5) * rect.height < SNAP_PX;
        if (sx) x = 0.5; if (sy) y = 0.5;
        it.x = x; it.y = y;
        it.scale = Math.min(4, Math.max(0.2, b.scale * k));
        let sr = null;
        if (fingers > 1) { sr = snapRot(b.rot + da); it.rot = sr.r; it._turning = true; } else it._turning = false;
        guides(it, sx, sy, sr);
      },
      update: () => place(it),
    });
  }
  // The round handle: drag it to turn and resize with one finger or a mouse.
  function handleDrag(e, it, node) {
    e.preventDefault(); e.stopPropagation();
    const r = node.getBoundingClientRect(), c = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    const p0 = { x: e.clientX, y: e.clientY }, d0 = dist(c, p0), a0 = ang(c, p0), s0 = it.scale, r0 = it.rot;
    snap();
    const move = (ev) => {
      const p = { x: ev.clientX, y: ev.clientY };
      it.scale = Math.min(4, Math.max(0.2, s0 * dist(c, p) / d0));
      const sr = snapRot(r0 + ang(c, p) - a0); it.rot = sr.r; it._turning = true;
      guides(it, false, false, sr); place(it);
    };
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); it._turning = false; noGuides(); paint(); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
  }
  stage.addEventListener("pointerdown", (e) => {
    if (active) { e.preventDefault(); active(e); return; }
    if (e.target.closest(".sty-ed-item")) return;
    if (selected) { selected = null; paint(); }
    if (st.photo) {
      gesture(e, () => ({ px: st.photo.px, py: st.photo.py, scale: st.photo.scale }), {
        onTap: () => { if (!st.items.length) addText(); },
        apply: (b, dx, dy, k) => { st.photo.px = b.px + dx; st.photo.py = b.py + dy; st.photo.scale = Math.min(5, Math.max(1, b.scale * k)); },
        update: () => placeBg(),
      });
    } else gesture(e, () => ({}), { onTap: () => addText(), apply: () => {} });
  });

  // ---- text: add and edit
  let editing = false, editingId = null;
  function addText() { snap(); const it = { id: nid(), type: "text", text: "", font: "modern", color: "#ffffff", align: "center", pill: false, x: 0.5, y: 0.4, scale: 1, rot: 0 }; st.items.push(it); selected = it.id; editText(it, true); }
  function editText(it, fresh) {
    editing = true; editingId = it.id; selected = it.id; paint();
    const ta = el("textarea.sty-ed-ta", { rows: 3, maxlength: 240, "aria-label": "Your words", placeholder: "Type something…" });
    ta.value = it.text;
    const style = () => {
      const f = FONTS[it.font];
      ta.style.fontSize = `${Math.max(14, Math.min(96, TEXT_SIZE * u * it.scale))}px`;
      ta.style.fontFamily = f.css; ta.style.fontWeight = f.weight; ta.style.textAlign = it.align;
      ta.style.color = it.pill ? (lum(it.color) > 0.6 ? "#1d1a16" : "#ffffff") : it.color;
      ta.style.background = it.pill ? it.color : "transparent";
      for (const b of fonts.children) b.setAttribute("aria-pressed", String(b.dataset.k === it.font));
      for (const b of colors.children) b.setAttribute("aria-pressed", String(b.dataset.c === it.color));
      clear(alignBtn, icon(it.align === "left" ? "alignl" : it.align === "right" ? "alignr" : "alignc"));
      pillBtn.setAttribute("aria-pressed", String(it.pill));
    };
    const fonts = el("div.sty-ed-fonts", Object.entries(FONTS).map(([k, f]) => {
      const b = el("button.sty-ed-chip", { type: "button", "data-k": k, onclick: () => { it.font = k; style(); } }, f.name);
      b.style.fontFamily = f.css; b.style.fontWeight = f.weight; return b;
    }));
    const colors = el("div.sty-ed-colors", COLORS.map((c) => { const b = el("button.sty-ed-dot", { type: "button", "data-c": c, "aria-label": `Colour ${c}`, onclick: () => { it.color = c; style(); } }); b.style.background = c; return b; }));
    const alignBtn = el("button.sty-ed-btn", { type: "button", "aria-label": "Alignment", title: "Alignment", onclick: () => { it.align = it.align === "center" ? "left" : it.align === "left" ? "right" : "center"; style(); } });
    const pillBtn = el("button.sty-ed-btn.sty-ed-pill", { type: "button", "aria-label": "Highlight behind the words", title: "Highlight", onclick: () => { it.pill = !it.pill; style(); } }, "A");
    // The size slider: our own, so it works the same on every phone (a native range turned on its side
    // doesn't on older iPhones). Drag up for bigger, down for smaller; arrow keys work too.
    const MIN = 0.3, MAX = 3;
    const thumb = el("span.sty-ed-size-thumb");
    const size = el("div.sty-ed-size", { role: "slider", tabindex: "0", "aria-label": "Text size", "aria-orientation": "vertical", "aria-valuemin": "30", "aria-valuemax": "300" },
      el("span.sty-ed-size-track"), thumb);
    const showSize = () => {
      const f = (Math.log(it.scale) - Math.log(MIN)) / (Math.log(MAX) - Math.log(MIN));
      thumb.style.top = `${(1 - f) * 100}%`;
      size.setAttribute("aria-valuenow", String(Math.round(it.scale * 100))); size.setAttribute("aria-valuetext", `${Math.round(it.scale * 100)} percent`);
    };
    const setFrac = (f) => { f = Math.min(1, Math.max(0, f)); it.scale = Math.exp(Math.log(MIN) + f * (Math.log(MAX) - Math.log(MIN))); showSize(); style(); };
    size.addEventListener("pointerdown", (e) => {
      e.preventDefault(); e.stopPropagation();
      const r = size.getBoundingClientRect();
      const at = (ev) => setFrac(1 - (ev.clientY - r.top) / r.height);
      at(e);
      try { size.setPointerCapture(e.pointerId); } catch (err) { /* fine */ }
      const mv = (ev) => { ev.preventDefault(); at(ev); };
      const end = () => { size.removeEventListener("pointermove", mv); size.removeEventListener("pointerup", end); size.removeEventListener("pointercancel", end); };
      size.addEventListener("pointermove", mv); size.addEventListener("pointerup", end); size.addEventListener("pointercancel", end);
    });
    size.addEventListener("keydown", (e) => {
      const f = (Math.log(it.scale) - Math.log(MIN)) / (Math.log(MAX) - Math.log(MIN));
      if (e.key === "ArrowUp" || e.key === "ArrowRight") { e.preventDefault(); setFrac(f + 0.05); }
      if (e.key === "ArrowDown" || e.key === "ArrowLeft") { e.preventDefault(); setFrac(f - 0.05); }
    });
    const finish = () => {
      it.text = ta.value.replace(/\s+$/, "");
      if (!it.text.trim()) { st.items = st.items.filter((x) => x !== it); selected = null; }
      ov.remove(); editing = false; editingId = null; paint();
    };
    if (!fresh) snap();
    const ov = el("div.sty-ed-edit",
      el("div.sty-ed-edit-top", alignBtn, pillBtn, el("span.sty-ed-spacer"), el("button.sty-ed-done", { type: "button", onclick: finish }, "Done")),
      el("div.sty-ed-edit-mid", size, ta),
      el("div.sty-ed-edit-bot", fonts, colors));
    ov.addEventListener("pointerdown", (e) => { if (e.target === ov) finish(); });
    ta.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); finish(); } });
    root.appendChild(ov); style(); showSize();
    // Focus straight away (still inside the tap), or the iPhone won't open its keyboard.
    ta.focus(); if (document.activeElement !== ta) setTimeout(() => ta.focus(), 0);
  }

  // ---- panels: backgrounds, emoji, a verse
  function showPanel(kind) {
    if (!panel.hidden && panel.dataset.kind === kind) { panel.hidden = true; return; }
    panel.dataset.kind = kind; panel.hidden = false;
    const x = el("button.sty-ed-btn.sty-ed-panel-x", { type: "button", "aria-label": "Close", onclick: () => { panel.hidden = true; } }, icon("close"));
    if (kind === "bg") {
      clear(panel, x, el("p.sty-ed-ptitle", "Background"), el("div.sty-ed-bgs", Object.entries(BG).map(([k, [a, b]]) => {
        const s = el("button.sty-ed-bgsw", { type: "button", "aria-label": k, "aria-pressed": String(!st.photo && st.bg === k), onclick: () => { snap(); st.bg = k; st.photo = null; panel.hidden = true; paint(); } });
        s.style.background = `linear-gradient(160deg, ${a}, ${b})`; return s;
      })), st.photo ? el("button.sty-ed-chip", { type: "button", onclick: () => { snap(); st.photo = null; panel.hidden = true; paint(); } }, "Remove photo") : null);
    } else if (kind === "emoji") {
      clear(panel, x, el("p.sty-ed-ptitle", "Emoji"), el("div.sty-ed-emoji", EMOJI.map((em) => el("button", { type: "button", "aria-label": em, onclick: () => {
        snap(); const it = { id: nid(), type: "emoji", text: em, x: 0.3 + Math.random() * 0.4, y: 0.3 + Math.random() * 0.3, scale: 1, rot: (Math.random() - 0.5) * 0.4 };
        st.items.push(it); selected = it.id; panel.hidden = true; paint();
      } }, em))));
    } else if (kind === "video") {
      const q = el("input", { type: "search", placeholder: "Search YouTube or paste a link", "aria-label": "Search YouTube or paste a link", autocomplete: "off", enterkeyhint: "search" });
      const msg = el("p.sty-ed-pmsg", { role: "status" });
      const results = el("div.sty-ed-yt", { role: "list" });
      const addVideo = async (id, title, author) => {
        if (!title) {
          msg.textContent = "Finding it…";
          try { const info = await api(`/v1/stories/video/${id}`); if (info.found === false) { msg.textContent = "That video isn't available."; return; } title = info.title; author = info.author; } catch (err) { /* offline: just the picture */ }
        }
        snap();
        st.items = st.items.filter((x) => x.type !== "video");   // one video per story
        const it = { id: nid(), type: "video", vid: id, title: title || "", author: author || "", x: 0.5, y: 0.5, scale: 0.9, rot: 0 };
        st.items.push(it); selected = it.id; panel.hidden = true; paint();
      };
      const go = async (e) => {
        e.preventDefault();
        const text = q.value.trim(); if (!text) return;
        const id = ytId(text);
        if (id && (text.length === 11 || /youtu/i.test(text))) { await addVideo(id); return; }
        if (/^https?:/i.test(text)) { msg.textContent = "That doesn't look like a YouTube link."; return; }
        msg.textContent = "Searching…"; clear(results);
        try {
          const r = await api(`/v1/youtube/search?q=${encodeURIComponent(text)}`);
          msg.textContent = r.videos.length ? "" : "Nothing found. Try other words.";
          clear(results, r.videos.map((v) => el("button.sty-ed-ytr", { type: "button", role: "listitem", "aria-label": `${v.title}, ${v.channel}`, onclick: () => addVideo(v.id, v.title, v.channel) },
            el("img", { src: v.thumb, alt: "", loading: "lazy" }), el("span.sty-ed-ytt", el("strong", v.title), el("span", v.channel)))));
        } catch (err) { msg.textContent = err.code === "not_configured" ? "Search isn't on yet. Paste a YouTube link instead." : err.message; }
      };
      clear(panel, x, el("p.sty-ed-ptitle", "Add a YouTube video"), el("form.sty-ed-vform", { onsubmit: go }, q, el("button.sty-ed-chip", { type: "submit" }, "Go")), msg, results,
        el("p.sty-ed-pmsg", "Friends can tap Watch on your story to play it."));
      setTimeout(() => q.focus(), 0);
    } else if (kind === "verse") {
      const q = el("input", { type: "text", placeholder: "John 3:16 or Psalm 23:1-3", "aria-label": "Bible reference", autocomplete: "off" });
      const msg = el("p.sty-ed-pmsg", { role: "status" });
      const go = async (e) => {
        e.preventDefault();
        try {
          if (!data.meta()) await data.loadMeta();
          const r = data.parseReference(q.value.trim());
          if (!r || !r.verse) { msg.textContent = "Try a reference like John 3:16."; return; }
          const end = Math.min(r.verseEnd || r.verse, r.verse + 3);
          const vs = await data.verses("kjv", r.book, r.chapter, r.verse, end);
          if (!vs.length) { msg.textContent = "Couldn’t find that verse."; return; }
          snap();
          const it = { id: nid(), type: "verse", text: vs.map((v) => v[1]).join(" "), ref: `${data.bookName(r.book)} ${r.chapter}:${r.verse}${end > r.verse ? `–${end}` : ""}`, x: 0.5, y: 0.45, scale: vs.length > 2 ? 0.8 : 0.95, rot: 0 };
          st.items.push(it); selected = it.id; panel.hidden = true; paint();
        } catch (err) { msg.textContent = "Couldn’t load that verse. Check your connection."; }
      };
      clear(panel, x, el("p.sty-ed-ptitle", "Add a verse"), el("form.sty-ed-vform", { onsubmit: go }, q, el("button.sty-ed-chip", { type: "submit" }, "Add")), msg,
        el("p.sty-ed-pmsg", "King James Version, up to four verses."));
      setTimeout(() => q.focus(), 0);
    }
  }

  // ---- a photo for the background
  file.addEventListener("change", () => {
    const f = file.files && file.files[0]; if (!f) return;
    const url = URL.createObjectURL(f), img = new Image();
    img.onload = () => {
      // Keep it big enough for a sharp 1080x1920 picture, small enough to handle.
      const s = Math.min(1, 2200 / Math.max(img.width, img.height));
      const c = document.createElement("canvas"); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      const src = c.toDataURL("image/jpeg", 0.9); const im = new Image();
      im.onload = () => { snap(); const k = "p" + nid(); photos.set(k, { src, img: im }); st.photo = { key: k, px: 0, py: 0, scale: 1 }; paint(); };
      im.src = src;
    };
    img.onerror = () => { URL.revokeObjectURL(url); toast("That photo couldn’t be opened."); };
    img.src = url; file.value = "";
  });

  // ---- the finished picture
  function render() {
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const g = c.getContext("2d");
    const pb = photoBox();
    if (pb) {
      g.fillStyle = "#000"; g.fillRect(0, 0, W, H);
      g.drawImage(pb.img, pb.x, pb.y, pb.w, pb.h);
    } else {
      const [a, b] = BG[st.bg], t = (160 - 90) * Math.PI / 180, L = Math.abs(W * Math.sin(t)) + Math.abs(H * Math.cos(t));
      const dx = Math.cos(t) * L / 2, dy = Math.sin(t) * L / 2;
      const gr = g.createLinearGradient(W / 2 - dx, H / 2 - dy, W / 2 + dx, H / 2 + dy); gr.addColorStop(0, a); gr.addColorStop(1, b);
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
    }
    for (const it of st.items) {
      const Lo = layout(it);
      g.save(); g.translate(it.x * W, it.y * H); g.rotate(it.rot); g.scale(it.scale, it.scale);
      if (it.type === "text") {
        const f = FONTS[it.font] || FONTS.classic;
        g.font = fontStr(f, TEXT_SIZE); g.textBaseline = "middle";
        const lh = TEXT_SIZE * LINE, top = -(Lo.lines.length * lh) / 2;
        const fg = it.pill ? (lum(it.color) > 0.6 ? "#1d1a16" : "#ffffff") : it.color;
        Lo.lines.forEach((ln, i) => {
          const w = Lo.widths[i], y = top + lh * i + lh / 2;
          const half = (Lo.w - (it.pill ? 48 : 0)) / 2;
          const x = it.align === "left" ? -half : it.align === "right" ? half - w : -w / 2;
          if (it.pill && ln) { g.fillStyle = it.color; roundRect(g, x - 18, y - lh / 2 + 2, w + 36, lh - 4, 16); g.fill(); }
          g.fillStyle = fg;
          if (!it.pill) { g.shadowColor = "rgba(0,0,0,.35)"; g.shadowBlur = 12; g.shadowOffsetY = 2; }
          g.textAlign = "left"; g.fillText(ln, x, y); g.shadowColor = "transparent";
        });
      } else if (it.type === "verse") {
        const w = Lo.w, h = Lo.h;
        g.fillStyle = "rgba(255,253,248,.96)"; g.shadowColor = "rgba(0,0,0,.25)"; g.shadowBlur = 30; g.shadowOffsetY = 8;
        roundRect(g, -w / 2, -h / 2, w, h, 36); g.fill(); g.shadowColor = "transparent";
        g.fillStyle = "#c9a24a"; g.fillRect(-w / 2, -h / 2 + 36, 8, h - 72);
        g.fillStyle = "#1d1a16"; g.font = fontStr(FONTS.classic, 50, true); g.textBaseline = "top"; g.textAlign = "left";
        Lo.lines.forEach((ln, i) => g.fillText(ln, -w / 2 + 50, -h / 2 + 64 + i * 50 * 1.35));
        g.fillStyle = "#8a6a1f"; g.font = fontStr(FONTS.modern, 40);
        g.fillText(it.ref, -w / 2 + 50, -h / 2 + 64 + Lo.lines.length * 50 * 1.35 + 24);
      } else if (it.type === "video") {
        const w = Lo.w, h = Lo.h, th = 760 * 9 / 16, t = thumbs.get(it.vid);
        g.fillStyle = "#ffffff"; g.shadowColor = "rgba(0,0,0,.3)"; g.shadowBlur = 30; g.shadowOffsetY = 8;
        roundRect(g, -w / 2, -h / 2, w, h, 32); g.fill(); g.shadowColor = "transparent";
        g.save(); roundRect(g, -w / 2 + 20, -h / 2 + 20, 760, th, 20); g.clip();
        if (t && t.canvasOk && t.img.complete && t.img.naturalWidth) {
          const s2 = Math.max(760 / t.img.naturalWidth, th / t.img.naturalHeight);
          g.drawImage(t.img, -w / 2 + 20 + (760 - t.img.naturalWidth * s2) / 2, -h / 2 + 20 + (th - t.img.naturalHeight * s2) / 2, t.img.naturalWidth * s2, t.img.naturalHeight * s2);
        } else { const gr = g.createLinearGradient(0, -h / 2, 0, -h / 2 + th); gr.addColorStop(0, "#3a3a3a"); gr.addColorStop(1, "#111"); g.fillStyle = gr; g.fillRect(-w / 2 + 20, -h / 2 + 20, 760, th); }
        g.restore();
        const cx = 0, cy = -h / 2 + 20 + th / 2;
        g.fillStyle = "rgba(229,72,77,.95)"; roundRect(g, cx - 70, cy - 48, 140, 96, 26); g.fill();
        g.fillStyle = "#fff"; g.beginPath(); g.moveTo(cx - 18, cy - 26); g.lineTo(cx + 30, cy); g.lineTo(cx - 18, cy + 26); g.closePath(); g.fill();
        g.fillStyle = "#1d1a16"; g.font = fontStr(FONTS.modern, 38); g.textAlign = "left"; g.textBaseline = "top";
        Lo.lines.forEach((ln, i) => g.fillText(ln, -w / 2 + 30, -h / 2 + 20 + th + 30 + i * 48));
        g.fillStyle = "#6b6457"; g.font = fontStr({ ...FONTS.modern, weight: 500 }, 30);
        g.fillText(it.author ? `${it.author} · YouTube` : "YouTube", -w / 2 + 30, -h / 2 + 20 + th + 30 + Lo.lines.length * 48 + 8);
      } else if (it.type === "emoji") {
        g.font = `150px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(it.text, 0, 8);
      } else if (it.type === "link") {
        g.fillStyle = "#ffffff"; g.shadowColor = "rgba(0,0,0,.25)"; g.shadowBlur = 20; roundRect(g, -Lo.w / 2, -Lo.h / 2, Lo.w, Lo.h, Lo.h / 2); g.fill(); g.shadowColor = "transparent";
        g.fillStyle = "#1d1a16"; g.font = fontStr(FONTS.modern, 40); g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(`🔗 ${it.text}`, 0, 2);
      }
      g.restore();
    }
    // Under 700 KB.
    for (const q of [0.86, 0.78, 0.7, 0.6, 0.5]) { const d = c.toDataURL("image/jpeg", q); if (d.length * 0.75 < 680 * 1024) return d; }
    return c.toDataURL("image/jpeg", 0.4);
  }
  function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

  shareBtn.addEventListener("click", async () => {
    if (!st.items.length && !st.photo) return;
    shareBtn.disabled = true; selected = null; paint();
    try { if (document.fonts && document.fonts.ready) await document.fonts.ready; } catch (e) { /* fine */ }
    const words = st.items.filter((x) => x.type === "text").map((x) => x.text).join("\n").slice(0, 280);
    const verse = st.items.find((x) => x.type === "verse");
    const link = st.items.some((x) => x.type === "link") ? preset.link : null;
    const video = st.items.find((x) => x.type === "video");
    try {
      await api("/v1/stories", { method: "POST", body: { photo: render(), body: words || (verse ? verse.ref : ""), composed: true, link, link_title: link ? preset.link_title : null,
        video: video ? video.vid : null, video_title: video ? video.title : null } });
      close(); toast("Shared with your friends for 24 hours"); done && done();
    } catch (e) { toast(e.message); shareBtn.disabled = false; }
  });
  file.hidden = true;
  if (!reduced()) root.classList.add("is-anim");
  requestAnimationFrame(fit);
  if (!preset.body && !preset.link && preset.start === "text") addText();
}
