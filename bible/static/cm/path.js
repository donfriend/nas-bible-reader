// Lamp: the guided side of Gather Bible. "Thy word is a lamp unto my feet" (Psalm 119:105).
// Everyone answers two short things once, where they are with the Bible and how they connect with
// God, and from then on Lamp leads them: the next step on their path, a word for how they feel today
// (one feeling or several), a practice that fits how they're made, and help when they don't know
// which way to go. Kept on this device (nbr.lamp) and, when signed in, with the account (/v1/lamp).
import { prefs } from "./util.js";
import * as store from "./store.js";

const KEY = "lamp";
let saveHook = null;
export function onSave(fn) { saveHook = fn; }
/** Take a copy from the account if it's newer than this device's. */
export function adopt(remote) {
  if (!remote || !remote.level) return false;
  const here = profile();
  if (here && here.updated && remote.updated && here.updated >= remote.updated) return false;
  prefs.set(KEY, JSON.stringify({ ...(here || {}), ...remote }));
  return true;
}

// ---------- where you are with the Bible ----------
export const LEVELS = {
  new: { label: "I’m brand new", sub: "Never really read the Bible, or not sure where to start",
    name: "First steps", path: ["start-here", "first-steps", "john-in-21-days", "learning-to-pray", "sermon-on-the-mount"] },
  some: { label: "I’ve read some", sub: "I know a few stories and verses, and want to grow",
    name: "Growing roots", path: ["first-steps", "john-in-21-days", "learning-to-pray", "the-turn", "fruit-of-the-spirit", "psalms-30-days"] },
  well: { label: "I know it well", sub: "I’ve read it for years and want to go deeper, or come back",
    name: "Going deeper", path: ["return", "sermon-on-the-mount", "the-turn", "armor-of-god", "psalms-30-days"] },
};

// ---------- how you connect with God (a few questions; no two people are led the same way) ----------
export const STYLES = {
  think: { name: "Thinker", line: "You meet God by understanding. Lamp will point you to the connections, the original words and the story behind the text." },
  feel: { name: "Worshiper", line: "You meet God with your heart. Lamp will help you pray Scripture back to Him and linger where it moves you." },
  do: { name: "Doer", line: "You meet God by obeying. Lamp will turn each reading into one clear step to take today." },
  quiet: { name: "Contemplative", line: "You meet God in stillness. Lamp will slow you down: fewer words, read twice, and room to listen." },
  together: { name: "Gatherer", line: "You meet God with others. Lamp will help you share what you read and pray with your people." },
};
export const QUIZ = [
  { q: "When something in the Bible grabs you, what do you want to do?",
    a: [["think", "Understand it: dig into what it means"], ["feel", "Pray it, and let it move me"], ["do", "Do something about it today"],
        ["quiet", "Sit with it quietly and let it sink in"], ["together", "Talk about it with someone"]] },
  { q: "When do you feel closest to God?",
    a: [["think", "When I’m learning something new about Him"], ["feel", "In worship, or praying from the heart"], ["do", "When I’m serving or helping someone"],
        ["quiet", "Alone, in silence or outdoors"], ["together", "With other believers"]] },
  { q: "Your ideal ten minutes with God looks like…",
    a: [["think", "A passage and a study note"], ["feel", "A psalm and a prayer"], ["do", "A verse and a challenge for the day"],
        ["quiet", "One verse, read slowly, and stillness"], ["together", "A reading I can talk over with a friend"]] },
];
export function scoreQuiz(answers) {
  const n = {};
  answers.forEach((s) => { if (s) n[s] = (n[s] || 0) + 1; });
  const best = Math.max(0, ...Object.values(n));
  return answers.find((s) => s && n[s] === best) || "think";   // a tie goes to the first answer
}

// ---------- how you're feeling (pick any; people feel more than one thing at once) ----------
export const MOODS = [
  ["anxious", "Anxious", "Philippians 4:6–7", "overcoming-anxiety"],
  ["sad", "Sad or grieving", "Psalm 34:18", "grief-and-loss"],
  ["tired", "Tired", "Matthew 11:28–30", "psalms-30-days"],
  ["lonely", "Lonely", "Deuteronomy 31:8", "hope-in-dark-days"],
  ["discouraged", "Discouraged", "Isaiah 40:29–31", "hope-in-dark-days"],
  ["unsure", "Unsure which way to go", "Proverbs 3:5–6", "which-way"],
  ["guilty", "Guilty or ashamed", "1 John 1:9", "fresh-start"],
  ["angry", "Hurt or angry", "Ephesians 4:31–32", "forgiveness"],
  ["tempted", "Tempted", "1 Corinthians 10:13", "armor-of-god"],
  ["grateful", "Grateful", "Psalm 103:1–5", "gratitude"],
  ["joyful", "Joyful", "Psalm 118:24", "gratitude"],
  ["hopeful", "Hopeful", "Romans 15:13", "finding-purpose"],
].map(([id, label, ref, dv]) => ({ id, label, ref, dv }));
export const moodById = (id) => MOODS.find((m) => m.id === id) || null;

// ---------- the profile ----------
export function profile() {
  try { const p = JSON.parse(prefs.get(KEY, "null")); return p && p.level ? p : null; } catch (e) { return null; }
}
export function save(fields) {
  const p = { ...(profile() || {}), ...fields, updated: new Date().toISOString() };
  prefs.set(KEY, JSON.stringify(p));
  if (saveHook) try { saveHook(p); } catch (e) { /* offline */ }
  // Brand new readers start in modern English (they can switch any time).
  if (fields.level === "new" && prefs.get("translation", "") === "") prefs.set("translation", "web");
  return p;
}
export function reset() { prefs.set(KEY, "null"); }

const today = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
export function todaysMoods() {
  const p = profile();
  if (p && p.moods && p.moods.date === today()) return p.moods.ids;
  try { const m = JSON.parse(prefs.get("moodsToday", "null")); return m && m.date === today() ? m.ids : []; } catch (e) { return []; }
}
export function setMoods(ids) {
  prefs.set("moodsToday", JSON.stringify({ date: today(), ids }));
  return profile() ? save({ moods: { date: today(), ids } }) : null;
}
// A line icon for each feeling (util.js ICONS).
export const MOOD_ICON = { anxious: "leaf", sad: "drop", tired: "moon", lonely: "people", discouraged: "anchor", unsure: "compass",
  guilty: "cross", angry: "heart", tempted: "shield", grateful: "pray", joyful: "sun", hopeful: "sparkle" };
export const MOOD_EMOJI = { anxious: "😟", sad: "😢", tired: "😮‍💨", lonely: "🫂", discouraged: "😞", unsure: "🤔", guilty: "😔", angry: "😠", tempted: "⚔️", grateful: "🙏", joyful: "😊", hopeful: "🌱" };

// ---------- where you are on your path ----------
export function progressOf(dv, days) {
  const done = new Set(store.devoDays(dv).filter((r) => r.done).map((r) => Number(r.day)));
  let next = 1;
  while (done.has(next)) next += 1;
  return { done: done.size, next: Math.min(next, days || next), finished: !!days && done.size >= days };
}
// The journey to do next: one you've already started on your path comes first (so a half-done
// journey is never pushed aside by an earlier one you haven't begun), else the first unfinished one.
// meta: {id: {title, days}} from the devotionals index.
export function nextStep(p, meta) {
  if (!p) return null;
  const path = (LEVELS[p.level] || LEVELS.new).path.filter((id) => meta[id]);
  const prs = path.map((id) => ({ id, pr: progressOf(id, meta[id].days) }));
  const pick = prs.find((x) => x.pr.done > 0 && !x.pr.finished) || prs.find((x) => !x.pr.finished);
  if (pick) return { id: pick.id, title: meta[pick.id].title, day: pick.pr.next, days: meta[pick.id].days, done: pick.pr.done, index: path.indexOf(pick.id), of: path.length };
  return path.length ? { id: null, finishedAll: true, of: path.length } : null;
}

// ---------- today's practice, shaped by how you connect ----------
// d: a devotional day {keyVerse, reading, todo}. Returns {title, text, href?, label?}.
export function practice(style, d, bookChap, dayHref) {
  const key = d && d.keyVerse ? d.keyVerse.ref : "today’s verse";
  const read = d && d.reading ? d.reading.label : "today’s reading";
  const at = bookChap || "";
  switch (style) {
    case "think": return { title: "Dig deeper", text: `Open ${key} in the reader. Tap it, then try Related to follow it across the Bible, and Words to see the original Hebrew or Greek.`, href: at, label: "Study it" };
    case "feel": return { title: "Pray it back", text: `Read ${key} slowly, then pray it back to God in your own words, line by line. Stay with the phrase that moves you most.`, href: at, label: `Open ${key}` };
    case "do": return { title: "Your one step", text: d && d.todo ? d.todo : "Choose one thing from today’s reading to do before tonight, and do it.", href: dayHref || "", label: "Open today’s day" };
    case "quiet": return { title: "Slow down", text: `Read ${read} twice, slowly. The second time, stop at any word that stands out. Then sit in silence for two minutes and listen.`, href: at, label: `Open ${key}`, timer: 120 };
    case "together": return { title: "Share it", text: `Send ${key} to a friend, or share it with your church, and tell them what it means to you today.`, href: "/community", label: "Open Community" };
    default: return null;
  }
}
