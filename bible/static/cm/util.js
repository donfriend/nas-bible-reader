export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

// el("div.cls#id", {attrs}, children...) — builds DOM without innerHTML (strict CSP, no injection).
// The browser's own append() and prepend() print "null" for an empty slot; the app passes empty slots
// on purpose (a part with nothing to show), so they're skipped everywhere instead.
if (typeof Element !== "undefined" && !Element.prototype.append.__gbSkipsEmpty) {
  for (const P of [Element.prototype, DocumentFragment.prototype]) {
    for (const name of ["append", "prepend"]) {
      const orig = P[name];
      const safe = function (...kids) { return orig.apply(this, kids.filter((k) => k != null && k !== false)); };
      safe.__gbSkipsEmpty = true;
      P[name] = safe;
    }
  }
}

export function el(spec, attrs, ...kids) {
  const m = /^([a-z0-9]+)?((?:[.#][\w-]+)*)$/i.exec(spec) || [];
  const node = document.createElement(m[1] || "div");
  for (const part of (m[2] || "").match(/[.#][\w-]+/g) || []) {
    if (part[0] === ".") node.classList.add(part.slice(1)); else node.id = part.slice(1);
  }
  if (attrs && (typeof attrs !== "object" || attrs instanceof Node || Array.isArray(attrs))) { kids.unshift(attrs); attrs = null; }
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2), v);
    else if (k === "text") node.textContent = v;
    else if (k === "dataset") Object.assign(node.dataset, v);
    else node.setAttribute(k, v === true ? "" : v);
  }
  add(node, kids);
  return node;
}
function add(node, kids) {
  for (const k of kids) {
    if (k == null || k === false) continue;
    if (Array.isArray(k)) add(node, k);
    else node.appendChild(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}
export function clear(node, ...kids) { node.textContent = ""; add(node, kids); return node; }

export function toast(msg, ms = 2800) {
  const t = $("#toast"); if (!t) return;
  t.textContent = msg; t.classList.add("show");
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("show"), ms);
}

export const prefs = {
  get(k, d) { try { const v = localStorage.getItem("nbr." + k); return v === null ? d : v; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem("nbr." + k, v); } catch (e) { /* private mode */ } },
};

export const pad = (n) => (n < 10 ? "0" : "") + n;
export function todayISO(d = new Date()) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
export function dayIndex(d = new Date()) {   // 0..365, Feb 29 = 59 every year (as the desktop app)
  return Math.round((Date.UTC(2024, d.getMonth(), d.getDate()) - Date.UTC(2024, 0, 1)) / 86400000);
}

export function setTitle(t) { document.title = (t ? t + " · " : "") + "Gather Bible"; }

const SVG = "http://www.w3.org/2000/svg";
const ICONS = {
  home: ["M3.5 11 12 4l8.5 7", "M5.5 9.5V20h13V9.5", "M10 20v-5.5h4V20"],
  read: ["M2.5 5.5C5 4 8.5 4 12 6c3.5-2 7-2 9.5-.5V19c-2.5-1.5-6-1.5-9.5.5-3.5-2-7-2-9.5-.5z", "M12 6v13.5"],
  search: [["circle", { cx: 11, cy: 11, r: 6.5 }], "m20 20-4.2-4.2"],
  study: ["M6.5 3.5h11v17l-5.5-3.8-5.5 3.8z"],
  devo: ["M3 18.5h18", "M7 18.5a5 5 0 0 1 10 0", "M12 7v3M5.6 11.6l1.8 1.5M18.4 11.6l-1.8 1.5"],
  topics: ["M4 6.5h16M4 12h16M4 17.5h10", ["circle", { cx: 19, cy: 17.5, r: 2.2 }]],
  plans: [["rect", { x: 3.5, y: 5, width: 17, height: 15.5, rx: 2.5 }], "M3.5 10h17M8 3v4M16 3v4", "m9 15 2 2 4-4"],
  me: [["circle", { cx: 12, cy: 8.5, r: 3.8 }], "M4.5 20.5c1.3-3.6 4.2-5.5 7.5-5.5s6.2 1.9 7.5 5.5"],
  // verse tools
  hl: ["m14.5 4.5 5 5L10 19H5v-5z", "M4 21h16"],
  bm: ["M6.5 3.5h11v17l-5.5-3.8-5.5 3.8z"],
  note: ["M4 20h4L19 9l-4-4L4 16z", "m13.5 6.5 4 4"],
  share: [["rect", { x: 3.5, y: 4.5, width: 17, height: 15, rx: 2.5 }], "m3.5 16 5-5 4 4 3-3 5 5", ["circle", { cx: 15, cy: 9, r: 1.6 }]],
  copy: [["rect", { x: 8, y: 8, width: 12, height: 12, rx: 2 }], "M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8"],
  play: ["M8 5.5v13l10-6.5z"],
  related: ["M7 7h11m0 0-3-3m3 3-3 3", "M17 17H6m0 0 3-3m-3 3 3 3"],
  words: ["M3.5 19 8 6l4.5 13M5.2 14.5h5.6", "M15.5 10.5c.5-1 1.5-1.5 2.7-1.5 1.7 0 2.8 1 2.8 2.7V19", "M21 14c-3 0-5.5.4-5.5 2.6 0 1.4 1 2.4 2.5 2.4s3-1 3-3"],
  link: ["M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7L11.5 6.8", "M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.4-1.4"],
  star: ["m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"],
  lamp: ["M9 18.5h6", "M10 21h4", "M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.4 1.1 2.2v.5h5v-.5c0-.8.4-1.6 1.1-2.2A6 6 0 0 0 12 3z", "M12 7.5v3"],
  talks: ["M4 14.5v-2a8 8 0 0 1 16 0v2", ["rect", { x: 3.5, y: 14, width: 4.5, height: 6.5, rx: 1.6 }], ["rect", { x: 16, y: 14, width: 4.5, height: 6.5, rx: 1.6 }]],
  church: ["M12 2.5v4M10 4.5h4", "M5 21V11.5l7-4.5 7 4.5V21", "M3.5 21h17", "M10 21v-4.5h4V21"],
  gear: [["circle", { cx: 12, cy: 12, r: 3 }], "M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"],
  logout: ["M14.5 4H18a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3.5", "M9.5 16.5 5 12l4.5-4.5", "M5 12h10.5"],
  sun: [["circle", { cx: 12, cy: 12, r: 4 }], "M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"],
  moon: ["M20 14.5A8.5 8.5 0 1 1 9.5 4a6.6 6.6 0 0 0 10.5 10.5z"],
  contrast: [["circle", { cx: 12, cy: 12, r: 8.5 }], "M12 3.5v17", "M12 3.5a8.5 8.5 0 0 1 0 17z"],
  pin: ["M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z", ["circle", { cx: 12, cy: 10, r: 2.3 }]],
  sparkle: ["M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9z", "M18.5 16.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z"],
  music: ["M9 18V5.5l10.5-2v12.5", ["circle", { cx: 6.5, cy: 18, r: 2.5 }], ["circle", { cx: 17, cy: 16, r: 2.5 }]],
  serve: [["rect", { x: 3, y: 7.5, width: 18, height: 12.5, rx: 2 }], "M9 7.5V5.5a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 5.5v2", "M3 12.5h18"],
  gift: [["rect", { x: 3.5, y: 8, width: 17, height: 4, rx: 1 }], "M5 12v8.5h14V12", "M12 8v12.5", "M12 8S10.5 3.5 8 4.5 8.5 8 12 8zM12 8s1.5-4.5 4-3.5S15.5 8 12 8z"],
  camera: [["rect", { x: 3, y: 7, width: 18, height: 13, rx: 2.5 }], "M8.5 7l1.6-2.5h3.8L15.5 7", ["circle", { cx: 12, cy: 13.5, r: 3.5 }]],
  edit: ["M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17z", "M14 7.5l2.5 2.5"],
  plus: ["M12 5v14M5 12h14"],
  check: ["M5 12.5l4.5 4.5L19 7.5"],
  clock: [["circle", { cx: 12, cy: 12, r: 8.5 }], "M12 7.5V12l3 2"],
  close: ["M6.5 6.5l11 11M17.5 6.5l-11 11"],
  trash: ["M4.5 7h15", "M9.5 7V4.5h5V7", "M6.5 7l1 12.5h9l1-12.5", "M10.2 10.5v5.5", "M13.8 10.5v5.5"],
  chev: ["M9.5 6l6 6-6 6"],
  phone: ["M6.5 3.5h3l1.5 4.5-2 1.5a12 12 0 0 0 5.5 5.5l1.5-2 4.5 1.5v3a2 2 0 0 1-2 2A16 16 0 0 1 4.5 5.5a2 2 0 0 1 2-2z"],
  globe: [["circle", { cx: 12, cy: 12, r: 8.5 }], "M3.5 12h17", "M12 3.5c2.8 3.2 2.8 13.8 0 17M12 3.5c-2.8 3.2-2.8 13.8 0 17"],
  insta: [["rect", { x: 4, y: 4, width: 16, height: 16, rx: 4.5 }], ["circle", { cx: 12, cy: 12, r: 3.6 }], ["circle", { cx: 16.6, cy: 7.4, r: 0.6 }]],
  video: [["rect", { x: 3, y: 6, width: 18, height: 12, rx: 3.5 }], "M10.5 9.5l4 2.5-4 2.5z"],
  fb: ["M14 21v-7.5h2.6l.4-3H14V8.8c0-.9.3-1.5 1.6-1.5H17.1V4.6A19 19 0 0 0 14.8 4.5c-2.3 0-3.8 1.4-3.8 4v2H8.5v3H11V21"],
  calendar: [["rect", { x: 3.5, y: 5, width: 17, height: 15.5, rx: 2 }], "M3.5 10h17M8 3v4M16 3v4"],
  download: ["M12 4v11", "M7.5 10.5 12 15l4.5-4.5", "M5 20h14"],
  shuffle: ["M4 7h3.5l9 10H20", "M4 17h3.5l2.5-2.8", "M14 9.8 16.5 7H20", "M17.5 4.5 20 7l-2.5 2.5", "M17.5 14.5 20 17l-2.5 2.5"],
  // Two hands pressed together, fingertips up.
  pray: ["M12 3.5c-1 0-1.6.7-1.8 1.6L8.6 12l-2.9 3.3a1.4 1.4 0 0 0 .1 2l3 2.7", "M12 3.5c1 0 1.6.7 1.8 1.6L15.4 12l2.9 3.3a1.4 1.4 0 0 1-.1 2l-3 2.7", "M12 3.5V17", "M8.8 20 12 17l3.2 3"],
  send: ["M12 15V3.5", "M7.5 8 12 3.5 16.5 8", "M5 12.5v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"],
  more: [["circle", { cx: 5.5, cy: 12, r: 1.3 }], ["circle", { cx: 12, cy: 12, r: 1.3 }], ["circle", { cx: 18.5, cy: 12, r: 1.3 }]],
  cross: ["M12 3v18", "M6.5 8.5h11"],
  question: [["circle", { cx: 12, cy: 12, r: 8.5 }], "M9.6 9.4a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.2-2.4 3.7", "M12 17h.01"],
  leaf: ["M5 19c0-8 5-13.5 14-14 0 9-5.5 14-14 14z", "M5 19 13 11"],
  compass: [["circle", { cx: 12, cy: 12, r: 8.5 }], "M15.5 8.5l-2 5-5 2 2-5z"],
  anchor: [["circle", { cx: 12, cy: 5.5, r: 2 }], "M12 7.5V20.5", "M8.5 11h7", "M4.5 13.5a7.5 7.5 0 0 0 15 0"],
  shield: ["M12 3l7.5 3v5.5c0 4.6-3.2 8.2-7.5 9.5-4.3-1.3-7.5-4.9-7.5-9.5V6z"],
  drop: ["M12 3.5s6 6.4 6 10.5a6 6 0 0 1-12 0c0-4.1 6-10.5 6-10.5z"],
  qr: [["rect", { x: 4, y: 4, width: 6, height: 6, rx: 1 }], ["rect", { x: 14, y: 4, width: 6, height: 6, rx: 1 }], ["rect", { x: 4, y: 14, width: 6, height: 6, rx: 1 }],
    "M14 14h2.5v2.5H14z", "M18 18h2v2h-2z", "M14 19.5v.5", "M19.5 14h.5"],
  grid: [["rect", { x: 4, y: 4, width: 7, height: 7, rx: 1.5 }], ["rect", { x: 13, y: 4, width: 7, height: 7, rx: 1.5 }], ["rect", { x: 4, y: 13, width: 7, height: 7, rx: 1.5 }], ["rect", { x: 13, y: 13, width: 7, height: 7, rx: 1.5 }]],
  back: ["M14.5 6l-6 6 6 6"],
  pause: ["M9 6v12M15 6v12"],
  heart: ["M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.3 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"],
  mail: [["rect", { x: 3, y: 5.5, width: 18, height: 13, rx: 2.5 }], "m4 7.5 8 5.5 8-5.5"],
  bell: ["M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2H4.5z", "M10 20.5a2 2 0 0 0 4 0"],
  text: ["M5 7V5h14v2", "M12 5v14", "M9 19h6"],
  smile: [["circle", { cx: 12, cy: 12, r: 8.5 }], "M8.5 14a4 4 0 0 0 7 0", "M9.2 9.6h.01M14.8 9.6h.01"],
  undo: ["M9 14 4.5 9.5 9 5", "M4.5 9.5H14a5.5 5.5 0 0 1 0 11h-3"],
  alignl: ["M4 6h16", "M4 10h10", "M4 14h16", "M4 18h10"],
  alignc: ["M4 6h16", "M7 10h10", "M4 14h16", "M7 18h10"],
  alignr: ["M4 6h16", "M10 10h10", "M4 14h16", "M10 18h10"],
  palette: ["M12 3.5a8.5 8.5 0 1 0 0 17c1.2 0 1.8-.9 1.4-2l-.3-.7c-.5-1.1.3-2.3 1.5-2.3H17a3.5 3.5 0 0 0 3.5-3.5c0-4.7-3.8-8.5-8.5-8.5z", "M7.5 11h.01M10 7.5h.01M14.5 7.5h.01"],
  people: [["circle", { cx: 9, cy: 8.5, r: 3.3 }], "M2.8 19.5c1-3.2 3.4-4.8 6.2-4.8s5.2 1.6 6.2 4.8", ["circle", { cx: 16.8, cy: 9.5, r: 2.6 }], "M16.5 14.7c2.2.1 3.9 1.5 4.7 4"],
};
export function icon(name) {
  const s = document.createElementNS(SVG, "svg");
  for (const [k, v] of Object.entries({ class: "ico", viewBox: "0 0 24 24", width: 22, height: 22, "aria-hidden": "true",
    focusable: "false", fill: "none", stroke: "currentColor", "stroke-width": 1.7, "stroke-linecap": "round", "stroke-linejoin": "round" })) s.setAttribute(k, v);
  for (const p of ICONS[name] || []) {
    const [tag, at] = typeof p === "string" ? ["path", { d: p }] : p;
    const n = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(at)) n.setAttribute(k, v);
    s.appendChild(n);
  }
  return s;
}

// Lexicon definitions may contain only <b>, <i>, <br> and <a data-ref="b/c/v">; build them as DOM.
export function safeDefinition(html) {
  const out = document.createDocumentFragment();
  const re = /<(\/?)(b|i|br|a)(?:\s+data-ref="(\d+)\/(\d+)\/(\d+)")?\s*\/?>/g;
  const stack = [out];
  let last = 0, m;
  const text = (s) => stack[stack.length - 1].appendChild(document.createTextNode(
    s.replace(/<[^>]*>/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&")));
  while ((m = re.exec(html))) {
    text(html.slice(last, m.index)); last = re.lastIndex;
    const [, close, tag, b, c, v] = m;
    if (tag === "br") { stack[stack.length - 1].appendChild(document.createElement("br")); continue; }
    if (close) { if (stack.length > 1) stack.pop(); continue; }
    let node;
    if (tag === "a") { if (!b) continue; node = el("a", { href: `/read/${b}/${c}#v${v}`, dataset: { ref: `${b}/${c}/${v}`, to: v } }); }
    else node = document.createElement(tag);
    stack[stack.length - 1].appendChild(node); stack.push(node);
  }
  text(html.slice(last));
  return out;
}

// Colour themes, for the pickers in Settings and the reader's Aa menu.
export const THEMES = [
  ["auto", "Auto", "#f6f3ee", "#0f0d0b"], ["light", "Light", "#ffffff", "#f6f3ee"], ["sepia", "Sepia", "#fbf5e9", "#efe5d2"],
  ["dark", "Dark", "#18150f", "#0f0d0b"], ["night", "Midnight", "#16203a", "#0c1324"], ["forest", "Forest", "#f7faf5", "#e6eee2"],
  ["ocean", "Ocean", "#f6f9fc", "#e3ecf5"], ["rose", "Rose", "#fffafa", "#f6e7e6"], ["contrast", "High contrast", "#ffffff", "#000000"],
];
export function themePicker() {
  return el("div.theme-pick", { role: "group", "aria-label": "Theme" }, THEMES.map(([id, name]) =>
    el("button", { type: "button", "data-theme-set": id, title: name },
      el("span.theme-dot", { "aria-hidden": "true", "data-dot": id }), el("span", name))));
}
