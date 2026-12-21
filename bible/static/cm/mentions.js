// @mentions: type "@" in a post or comment to pick a friend, and show "@handle" in posts as a tag.
// Only friends can be tagged; the API ignores anyone else, and they show as plain text.
import { el } from "./util.js";
import { api } from "./account.js";

const AT = /(^|[^A-Za-z0-9_@])@([A-Za-z0-9_]{3,20})\b/g;

// Text with each @handle wrapped in a tag, for showing a post or comment.
export function withMentions(text) {
  const out = [];
  let last = 0;
  for (const m of String(text || "").matchAll(AT)) {
    const start = m.index + m[1].length;
    if (start > last) out.push(text.slice(last, start));
    out.push(el("span.cm-mention", "@" + m[2]));
    last = start + m[2].length + 1;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

let friendsCache = null, friendsAt = 0;
async function friends() {
  if (friendsCache && Date.now() - friendsAt < 60000) return friendsCache;
  try { friendsCache = (await api("/v1/friends")).friends || []; friendsAt = Date.now(); }
  catch { friendsCache = friendsCache || []; }
  return friendsCache;
}

// Adds friend suggestions to a textarea or text input while someone types "@…".
// Returns the element to put in the page in place of the field (the field inside a wrapper).
export function mentionField(field) {
  const list = el("ul.mention-list", { role: "listbox", hidden: true, "aria-label": "Tag a friend" });
  const wrap = el("div.mention-wrap", field, list);
  let items = [], active = 0, token = null;

  function query() {
    const pos = field.selectionStart ?? field.value.length;
    const before = field.value.slice(0, pos);
    const m = /(^|[^A-Za-z0-9_@])@([A-Za-z0-9_]{0,20})$/.exec(before);
    return m ? { start: pos - m[2].length - 1, end: pos, text: m[2].toLowerCase() } : null;
  }
  function close() { list.hidden = true; items = []; token = null; field.removeAttribute("aria-activedescendant"); }
  function paint() {
    list.replaceChildren(...items.map((f, i) => el("li.mention-item", {
      role: "option", id: `mention-${i}`, "aria-selected": String(i === active),
      onmousedown: (e) => { e.preventDefault(); pick(i); },
    }, el("strong", f.name), " ", el("span.cm-handle", "@" + f.handle))));
    list.hidden = !items.length;
    if (items.length) field.setAttribute("aria-activedescendant", `mention-${active}`);
  }
  function pick(i) {
    const f = items[i];
    if (!f || !token) return close();
    const v = field.value, insert = "@" + f.handle + " ";
    field.value = v.slice(0, token.start) + insert + v.slice(token.end);
    const at = token.start + insert.length;
    field.setSelectionRange(at, at);
    close(); field.focus();
    field.dispatchEvent(new Event("input", { bubbles: true }));
  }
  field.addEventListener("input", async () => {
    const q = query();
    if (!q) return close();
    token = q;
    const all = await friends();
    if (token !== q) return;   // they kept typing
    items = all.filter((f) => f.handle.toLowerCase().startsWith(q.text) || f.name.toLowerCase().split(/\s+/).some((w) => w.startsWith(q.text))).slice(0, 6);
    active = 0; paint();
  });
  field.addEventListener("keydown", (e) => {
    if (list.hidden || !items.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); e.stopImmediatePropagation(); active = (active + 1) % items.length; paint(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); e.stopImmediatePropagation(); active = (active - 1 + items.length) % items.length; paint(); }
    else if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); e.stopImmediatePropagation(); pick(active); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); close(); }
  }, true);
  field.addEventListener("blur", () => setTimeout(close, 150));
  return wrap;
}
