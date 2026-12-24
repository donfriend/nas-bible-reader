// Sunday mornings: the app asks which church you're going to and, once you've said, opens in Sunday mode
// until the afternoon. Saturday evenings it asks whether you're going tomorrow and helps plan the morning.
import { el, clear, prefs, icon } from "./util.js";
import { api, signedIn } from "./account.js";
import { go } from "./main.js";
import { sheet } from "./everyday.js";
import { localDay } from "./alarms.js";

const STAY_UNTIL = 14;      // Sunday mode holds until 2 in the afternoon
const isSundayMorning = (d = new Date()) => d.getDay() === 0 && d.getHours() < STAY_UNTIL;

// The church you said you're at this morning, if Sunday mode should open.
export function staying() {
  if (!isSundayMorning()) return null;
  const s = prefs.get("sundayStay", "");
  const [day, cid] = String(s).split("|");
  return day === localDay() && /^\d+$/.test(cid || "") ? cid : null;
}
export function stay(cid) { prefs.set("sundayStay", `${localDay()}|${cid}`); prefs.set("sundayChurch", String(cid)); }
export function leave() { prefs.set("sundayStay", ""); prefs.set("sundayAsked", localDay()); }

async function myChurches() {
  const r = await api("/v1/churches").catch(() => ({ churches: [] }));
  return ((r && r.churches) || []).filter((x) => x.status === "active" || !x.status);
}

// Sunday morning, first time you open the app: "Going to church this morning? Which one?"
function askSunday(ch, planned) {
  const s = sheet("Good morning! It’s Sunday");
  const choose = async (c) => {
    stay(c.id); s.close();
    api("/v1/sunday/plan", { method: "POST", body: { day: localDay(), church: c.id, going: true } }).catch(() => {});
    go(`/sunday?church=${c.id}`);
  };
  s.body.append(
    el("p", ch.length > 1 ? "Which church are you going to this morning?" : `Going to ${ch[0].name} this morning?`),
    el("div.sun-ask", ch.map((c) => el("button" + (+c.id === +planned || ch.length === 1 ? ".primary" : ""), { type: "button", onclick: () => choose(c) }, icon("church"), " ", c.name))),
    el("p.hint", "Gather Bible will open in Sunday mode this morning, with the sermon, your notes and today’s songs. You can leave it any time."));
  s.foot.append(el("button", { type: "button", onclick: () => { prefs.set("sundayAsked", localDay()); s.close(); } }, "Not today"));
}

// Home's Sunday / Saturday-evening card (and the Sunday-morning question).
export async function sundayCard(box) {
  if (!signedIn()) return;
  const now = new Date(), dow = now.getDay(), h = now.getHours();
  if (dow !== 0 && !(dow === 6 && h >= 17)) return;
  const ch = await myChurches();
  if (!ch.length) return;
  if (dow === 0) {
    const plan = await api(`/v1/sunday/plan?day=${localDay()}`).catch(() => ({}));
    const pl = plan.plan;
    if (h < STAY_UNTIL && prefs.get("sundayAsked", "") !== localDay() && !(pl && !pl.going)) askSunday(ch, pl && pl.church);
    const cid = (pl && pl.going && pl.church) || "";
    clear(box, el("a.home-sunday-go", { href: cid ? `/sunday?church=${cid}` : "/sunday" }, el("span.acct-badge", icon("church")),
      el("span.home-sunday-text", el("strong", "It’s Sunday"), el("span", ch.length === 1 ? `Follow along at ${ch[0].name}` : "Follow along at church")),
      el("span.home-share-go", "Sunday mode ›")));
    box.hidden = false;
    return;
  }
  // Saturday evening
  const tomorrow = localDay(new Date(now.getTime() + 864e5));
  const plan = await api(`/v1/sunday/plan?day=${tomorrow}`).catch(() => ({}));
  const pl = plan.plan;
  if (pl && !pl.going) return;
  const name = pl && pl.church ? (ch.find((c) => +c.id === +pl.church) || {}).name : null;
  clear(box, el("a.home-sunday-go", { href: `/sunday/plan?day=${tomorrow}` }, el("span.acct-badge", icon("church")),
    el("span.home-sunday-text", el("strong", name ? `Church tomorrow: ${name}` : "Going to church tomorrow?"),
      el("span", name ? "See when to get up and when to leave" : "Pick your church and plan the morning")),
    el("span.home-share-go", name ? "Your plan ›" : "Plan it ›")));
  box.hidden = false;
}
