// Notifications: a bell in the top bar with an unread count. It lists friend requests (answer them
// right there), comments and reactions on your posts, and friends who accepted your request. It
// checks every minute while the page is in view. A dot on the Community switch means something's new.
import { $, el, clear, icon, toast } from "./util.js";
import { api, signedIn } from "./account.js";

const EVERY = 60 * 1000;
const ONE = { amen: "said Amen 🙏 to", love: "loved ❤️", praise: "praised God 🙌 for", encouraged: "was encouraged 💪 by", prayed: "prayed for" };
const MANY = { ...ONE, encouraged: "were encouraged 💪 by" };

const KIND_ICON = { amen: "🙏", prayed: "🙏", love: "❤️", praise: "🙌", encouraged: "💪" };

// Pure: the words for one notification.
export function describe(n) {
  if (n.text) n = { ...n, text: String(n.text).replace(/https?:\/\/(?:www\.)?gatherbible\.app\S*/g, "").replace(/\s+/g, " ").trim() };
  const who = n.from ? n.from.name : n.last_name || "Someone";
  if (n.type === "friend_request") return `${who} wants to be friends`;
  if (n.type === "together_added") return `${who} invited you to read a devotional together`;
  if (n.type === "together_comment") return `${who} wrote on Day ${n.day}: ${n.text}`;
  if (n.type === "friend_post") return n.kind === "prayer" ? `${who} shared a prayer request: “${n.text}”` : n.text ? `${who} posted: “${n.text}”` : `${who} shared something`;
  if (n.type === "friend_accepted") return `${who} accepted your friend request`;
  if (n.type === "family_invite") return `${who} wants to link as your parent`;
  if (n.type === "family_linked") return `${who} accepted your family link`;
  if (n.type === "comment") return `${who} commented: “${n.text}”`;
  if (n.type === "church_request") return `${who} asked to join ${n.church.name}`;
  if (n.type === "mention") return n.comment ? `${who} tagged you in a comment: “${n.text}”` : `${who} tagged you in a post: “${n.text}”`;
  if (n.type === "message") return `${n.from.name} sent you ${n.count > 1 ? `${n.count} messages` : "a message"}`;
  if (n.type === "circle_ask") return `${who} asked your wisdom circle for counsel`;
  if (n.type === "circle_reply") { const o = (n.count || 1) - 1; return `${n.last_name || "Someone"}${o ? ` and ${o} other${o === 1 ? "" : "s"}` : ""} answered your question`; }
  if (n.type === "circle_closed") return `${who} shared what they decided`;
  if (n.type === "prayed") {
    const others = (n.count || 1) - 1;
    return others ? `${who} and ${others} other${others === 1 ? "" : "s"} prayed for your request` : `${who} prayed for your request`;
  }
  if (n.type === "prayer_answered") return `${n.from ? n.from.name + "'s" : "A"} prayer request you prayed for was answered`;
  if (n.type === "prayer_update") return `${n.from ? n.from.name : "Someone"} shared an update on a request you prayed for`;
  if (n.type === "private_prayer") return `${who} shared a prayer request with the pastors of ${n.church.name}`;
  if (n.type === "church_event") return `New at ${n.church.name}: ${n.title}, ${when(n.starts_at)}`;
  if (n.type === "event_soon") return `Coming up: ${n.title}, ${when(n.starts_at)}`;
  if (n.type === "signup_confirmed") return `You're signed up for ${n.title}, ${when(n.starts_at)}`;
  if (n.type === "signup_moved_up") return `A place opened up: you're in for ${n.title}, ${when(n.starts_at)}`;
  if (n.type === "serve_request") return `Can you serve? ${n.position}, ${n.title}, ${when(n.starts_at)}`;
  if (n.type === "serve_accepted") return `${who} can serve: ${n.position}, ${n.title}`;
  if (n.type === "serve_declined") return `${who} can't serve: ${n.position}, ${n.title}`;
  if (n.type === "serve_soon") return `You're serving tomorrow: ${n.position}, ${n.title}`;
  if (n.type === "safety_expiring") return `${n.title}'s background check expires ${new Date(n.expires_on + "T12:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" })} (${n.church.name})`;
  if (n.type === "team_wall") return n.text ? `${who} posted on the ${n.team.name} wall: “${n.text}”` : `${who} posted on the ${n.team.name} wall`;
  if (n.type === "wall_post") return n.text ? `${who} wrote on your profile: “${n.text}”` : `${who} wrote on your profile`;
  if (n.type === "story_reaction") return `${who} ${n.kind === "amen" ? "said Amen 🙏 to" : n.kind === "praise" ? "praised God 🙌 for" : "loved ❤️"} your story`;
  if (n.type === "partner_application") return `${n.org} applied to be a partner`;
  if (n.type === "partner_submitted") return `${n.partner} sent “${n.title}” for review`;
  if (n.type === "partner_changes") return `Gather Bible suggested changes to “${n.title}”: ${n.text}`;
  if (n.type === "partner_published") return `“${n.title}” is published on Gather Bible`;
  if (n.type === "reaction") {
    const others = (n.count || 1) - 1;
    if (!others) return `${who} ${ONE[n.kind] || "reacted to"} your post`;
    return `${who} and ${others} other${others === 1 ? "" : "s"} ${MANY[n.kind] || "reacted to"} your post`;
  }
  return "Something new in Community";
}
function when(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }) + " " + d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}
export function hrefFor(n) {
  if (n.type === "family_invite" || n.type === "family_linked") return "/family";
  if (n.type === "message") return `/community?tab=messages&with=${n.from.handle}`;
  if (n.type === "story_reaction") return "/?story=mine";
  if (n.type === "team_wall") return `/community?tab=church&church=${n.church}&view=teams&team=${n.team.id}&post=${n.post}`;
  if (n.type === "wall_post") return `/community?tab=friends&post=${n.post}`;
  if (n.type === "partner_application") return "/studio?tab=partners";
  if (n.type === "partner_submitted" || n.type === "partner_changes" || n.type === "partner_published")
    return n.kind === "devotional" ? `/studio/devotionals/${n.id}` : `/studio/${n.kind}/${n.id}`;
  if (n.type === "together_added") return `/devotionals/${n.devotional}`;
  if (n.type === "together_comment") return `/devotionals/${n.devotional}/day/${n.day}#together`;
  if (n.type && n.type.startsWith("circle_")) return (document.querySelector('.modes a[data-mode="lamp"]') ? "" : "https://gatherbible.app") + `/lamp/ask/${n.ask}`;
  const church = n.church ? `/community?tab=church&church=${n.church.id}` : "";
  if (["prayed", "prayer_answered", "prayer_update", "private_prayer"].includes(n.type)) return `${church}&view=prayer${n.type === "prayer_answered" ? "&show=answered" : ""}`;
  if (["church_event", "event_soon", "signup_confirmed", "signup_moved_up"].includes(n.type)) return `${church}&view=events&item=${n.event}`;
  if (n.type && n.type.startsWith("serve_")) return `${church}&view=schedule&item=${n.service}`;
  if (n.type === "safety_expiring") return `${church}&view=safety`;
  if (n.type === "comment") return `/community?tab=mine&post=${n.post}&open=comments`;
  if (n.type === "church_request") return `/community?tab=church&church=${n.church.id}&manage=1`;
  if (n.type === "mention") return `/community?tab=${n.tab || "friends"}&post=${n.post}${n.comment ? "&open=comments" : ""}`;
  if (n.type === "reaction") return `/community?tab=mine&post=${n.post}`;
  if (n.type === "friend_post") return `/community?tab=friends&post=${n.post}`;
  return "/community?tab=people";
}

let timer = null, last = null, bell = null, badge = null, mail = null, mailBadge = null;

function paint(d) {
  last = d;
  const n = d ? d.unread : 0;
  if (bell) {
    bell.hidden = !d;
    badge.hidden = !n; badge.textContent = n > 9 ? "9+" : String(n);
    bell.setAttribute("aria-label", n ? `Notifications, ${n} new` : "Notifications");
  }
  if (mail) {
    const m = d ? d.items.filter((x) => x.type === "message").reduce((t, x) => t + (x.count || 1), 0) : 0;
    mail.hidden = !d;
    mailBadge.hidden = !m; mailBadge.textContent = m > 9 ? "9+" : String(m);
    mail.setAttribute("aria-label", m ? `Messages, ${m} new` : "Messages");
  }
  const mode = document.querySelector('.modes a[data-mode="community"]');
  if (mode) mode.classList.toggle("has-dot", !!n);
}

async function check() {
  if (!signedIn() || document.visibilityState === "hidden") return;
  try { paint(await api("/v1/notifications")); }
  catch (e) { if (e.code === "profile_required" || e.status === 401) paint(null); }
}

function ago(iso) {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

async function openPanel() {
  const { sheet } = await import("./everyday.js");
  const box = sheet("Notifications");
  const list = el("ul.notif-list");
  const markAll = el("button", { type: "button", onclick: async () => { markAll.disabled = true; await seen(); draw(); markAll.disabled = false; } }, "Mark all read");
  box.body.appendChild(list);
  box.foot.appendChild(markAll);
  async function seen() { try { await api("/v1/notifications/seen", { method: "POST", body: {} }); } catch (e) { /* ignore */ } await check(); }
  function row(n) {
    const text = el("span.notif-text", describe(n));
    const meta = el("span.notif-meta", ago(n.at));
    if (n.type === "friend_request") {
      const answer = (accept) => async () => {
        try { await api("/v1/friends/respond", { method: "POST", body: { handle: n.from.handle, accept } }); toast(accept ? `You and ${n.from.name} are friends` : "Request declined"); await check(); draw(); }
        catch (e) { toast(e.message); }
      };
      return el(n.unread ? "li.notif.is-request.unread" : "li.notif.is-request", el("span.acct-badge", { "aria-hidden": "true" }, (n.from.name || "?")[0].toUpperCase()),
        el("div.notif-main", text, el("span.cm-handle", "@" + n.from.handle), el("div.notif-actions",
          el("button.primary", { type: "button", onclick: answer(true) }, "Accept"), el("button", { type: "button", onclick: answer(false) }, "Decline"))));
    }
    return el(n.unread ? "li.notif.unread" : "li.notif",
      el("a.notif-link", { href: hrefFor(n), onclick: () => box.close() }, el("span.notif-icon", { "aria-hidden": "true" },
        n.type === "message" ? "✉️" : n.type === "friend_post" ? (n.kind === "prayer" ? "🙏" : "✨") : n.type === "comment" ? "💬" : n.type === "mention" ? "@" : n.type === "church_request" ? "⛪" : n.type === "reaction" ? (KIND_ICON[n.kind] || "🙏") : n.type === "wall_post" ? "✍️" : n.type === "team_wall" ? "🎸" : n.type === "story_reaction" ? ({ love: "❤️", amen: "🙏", praise: "🙌" }[n.kind] || "❤️") : n.type.startsWith("partner_") ? "🤝" : "👥"), el("div.notif-main", text, meta)));
  }
  function draw() {
    if (!last) { clear(list, el("li.notif-empty", "Join the Community to get notifications.")); return; }
    if (!last.items.length) { clear(list, el("li.notif-empty", "Nothing new yet. Friend requests, comments and reactions on your posts show up here.")); return; }
    clear(list, last.items.map(row));
    markAll.hidden = !last.items.some((n) => n.unread && n.type !== "friend_request" && n.type !== "church_request" && !n.sticky);
  }
  clear(list, el("li.notif-empty", "Loading…"));
  await check(); draw();
  // Opening the list counts as seeing it (friend requests stay until they're answered).
  if (last && last.unread) setTimeout(seen, 1500);
}

export function start() {
  if (!bell) {
    badge = el("span.notif-badge", { hidden: true });
    bell = el("button.notif-bell", { type: "button", hidden: true, "aria-label": "Notifications", title: "Notifications", onclick: openPanel }, icon("bell"), badge);
    mailBadge = el("span.notif-badge", { hidden: true });
    mail = el("a.notif-bell.mail-btn", { href: "/community?tab=messages", hidden: true, "aria-label": "Messages", title: "Messages" }, icon("mail"), mailBadge);
    const acct = $("[data-acct]");
    if (acct) { acct.before(mail); acct.before(bell); }
  }
  if (!signedIn()) { paint(null); clearInterval(timer); timer = null; return; }
  check();
  import("./live.js").then((L) => {
    L.startLive();
    if (!start.live) { start.live = true; window.addEventListener("gb:live", (e) => { const t = e.detail.type; if (t === "message" || t === "seen" || t === "notify") check(); }); }
  });
  if (!timer) {
    // With the live connection up, events bring news straight away, so the regular check is rare.
    let n = 0;
    timer = setInterval(() => { n++; import("./live.js").then((L) => { if (!L.connected() || n % 5 === 0) check(); }); }, EVERY);
    if (!start.watching) { start.watching = true; document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") check(); }); }
  }
}
export const refresh = check;
