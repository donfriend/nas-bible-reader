// Handing a church page over to its pastor: a one-time claim code, shown as a big QR code and a link.
// Whoever opens it first, signs in and confirms becomes the church's admin; then the code stops working.
import { el, clear, toast, icon } from "./util.js";
import { api } from "./account.js";
import { qrSvg } from "./qr.js";

export async function handOver(church) {
  const { sheet } = await import("./everyday.js");
  const s = sheet(`Hand over ${church.name}`);
  const box = el("div.cc-hand", el("p.hint", "Making a one-time code…"));
  s.body.appendChild(box);
  const show = async () => {
    let r;
    try { r = await api(`/v1/admin/churches/${church.id}/claim-code`, { method: "POST", body: {} }); }
    catch (e) { clear(box, el("p.auth-msg.error", e.message)); return; }
    const code = el("div.qr-code.cc-qr"); code.innerHTML = qrSvg(r.url, { label: `Claim code for ${church.name}` });
    const until = new Date(r.expires_at).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
    clear(box,
      el("p.cc-lead", "Show this to the church's pastor or leader. They scan it, sign in, and the page becomes theirs to run."),
      code,
      el("p.cc-name", church.name),
      el("p.hint.cc-small", `Works once, until ${until}. Anyone who scans it can claim the church, so only show it to the pastor.`),
      el("div.cc-acts",
        el("button.btn.small", { type: "button", onclick: async () => {
          try { await navigator.clipboard.writeText(r.url); toast("Claim link copied. Send it only to the pastor."); } catch (e) { window.prompt("Copy this link:", r.url); }
        } }, icon("copy"), " Copy link"),
        el("button.btn.small", { type: "button", onclick: () => { if (window.confirm("Make a new code? This one will stop working.")) show(); } }, icon("shuffle"), " New code"),
        el("button.btn.small", { type: "button", onclick: async () => {
          if (!window.confirm("Cancel this code? It will stop working.")) return;
          try { await api(`/v1/admin/churches/${church.id}/claim-code`, { method: "DELETE" }); toast("Code cancelled"); s.close(); } catch (e) { toast(e.message); }
        } }, icon("close"), " Cancel code")),
      el("p.hint.cc-small", "Want to show them what they get first? ", el("a", { href: "/for-churches", onclick: () => s.close() }, "What Gather Bible does for churches"), "."));
  };
  show();
}
