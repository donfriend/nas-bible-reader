// Built-in reading plans, generated from the chapter list (same as bible/plans.py).
import * as data from "./data.js";

const split = (chapters, days) => Array.from({ length: days }, (_, i) =>
  chapters.slice(Math.floor(i * chapters.length / days), Math.floor((i + 1) * chapters.length / days)));

export function schedule(pid) {
  const all = [];
  for (let b = 1; b <= 66; b++) for (let c = 1; c <= data.chapterCount(b); c++) all.push([b, c]);
  if (pid === "bible-year" || pid === "bible-90") return split(all, data.meta().plans[pid][2]);
  if (pid === "nt-90") return split(all.filter((x) => x[0] >= 40), 90);
  if (pid === "gospels-30") return split(all.filter((x) => x[0] >= 40 && x[0] <= 43), 30);
  if (pid === "psalms-proverbs") {
    const ps = split(all.filter((x) => x[0] === 19), 31);
    return ps.map((d, i) => [[20, i + 1], ...d]);
  }
  throw new Error("Unknown plan " + pid);
}

export function describe(day) {
  if (!day.length) return "Catch-up day";
  const parts = [];
  for (let i = 0; i < day.length;) {
    const [b, c] = day[i]; let j = i;
    while (j + 1 < day.length && day[j + 1][0] === b && day[j + 1][1] === day[j][1] + 1) j++;
    parts.push(i === j ? `${data.bookName(b)} ${c}` : `${data.bookName(b)} ${c}\u2013${day[j][1]}`);
    i = j + 1;
  }
  return parts.join(", ");
}

export function status(pid, start, done, today) {
  const total = schedule(pid).length, set = new Set(done);
  const days = Math.floor((Date.parse(today + "T00:00:00Z") - Date.parse(start + "T00:00:00Z")) / 86400000);
  const due = Math.max(0, Math.min(total, days + 1));
  let next = null; for (let d = 1; d <= total; d++) if (!set.has(d)) { next = d; break; }
  let behind = 0; for (let d = 1; d <= due; d++) if (!set.has(d)) behind++;
  return { total, done: set.size, due_day: due, next_day: next, behind, percent: total ? Math.round(100 * set.size / total) : 0, finished: next === null };
}
