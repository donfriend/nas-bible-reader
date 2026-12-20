// Reading plans with progress kept on this device (store.js).
import { el, clear, todayISO, toast } from "../util.js";
import * as data from "../data.js";
import * as store from "../store.js";
import { go } from "../main.js";
import { schedule, describe, status } from "../plans.js";
import { countReadingDay } from "../common.js";

export async function render(view, p) {
  return p.pid ? detail(view, p.pid) : list(view);
}

function summary(st) {
  return `${st.done} of ${st.total} days done (${st.percent}%).`;
}

function list(view) {
  const meta = data.meta(), today = todayISO();
  clear(view, el("h1.page-title", "Reading plans"), el("div.card-grid", Object.entries(meta.plans).map(([pid, [title, desc]]) => {
    const state = store.planState(pid);
    if (!state) {
      const start = el("input", { type: "date", name: "start", value: today });
      return el("section.panel.plan", el("h2", title), el("p", desc),
        el("form.inline", { onsubmit: (e) => { e.preventDefault(); store.startPlan(pid, start.value || today); toast("Plan started"); go("/plans/" + pid); } },
          el("label", "Start date ", start), el("button.primary", { type: "submit" }, "Start plan")));
    }
    const st = status(pid, state.start_date, state.days_done, today);
    const sched = schedule(pid), nd = st.next_day && sched[st.next_day - 1];
    return el("section.panel.plan.is-active", el("h2", title), el("p", desc),
      el("progress", { max: st.total, value: st.done }, `${st.percent}%`),
      el("p", summary(st), " ", st.finished ? "Finished — well done!" : st.behind > 1 ? `${st.behind} days to catch up.` : st.behind === 1 ? "Today's reading is waiting." : "You're on track."),
      nd ? el("p", el("strong", `Day ${st.next_day}:`), " ", describe(nd), " ", nd.length ? el("a.btn.primary", { href: `/read/${nd[0][0]}/${nd[0][1]}` }, "Start reading") : null) : null,
      el("p", el("a", { href: "/plans/" + pid }, "See all days")));
  })));
  return { title: "Reading plans" };
}

function detail(view, pid) {
  const meta = data.meta();
  if (!meta.plans[pid]) { clear(view, el("section.panel", el("h1", "Plan not found"), el("p", el("a", { href: "/plans" }, "All plans")))); return { title: "Not found" }; }
  const state = store.planState(pid);
  if (!state) { go("/plans", { replace: true }); return { title: "Reading plans" }; }
  const today = todayISO(), sched = schedule(pid);
  let st = status(pid, state.start_date, state.days_done, today);
  const done = new Set(state.days_done);
  const sumEl = el("span", summary(st));
  const prog = el("progress", { max: st.total, value: st.done }, `${st.percent}%`);
  const days = el("ol.days", sched.map((day, i) => {
    const n = i + 1;
    const cb = el("input", { type: "checkbox", "data-day": n });
    cb.checked = done.has(n);
    return el("li", { class: "day" + (n === st.due_day ? " today" : ""), id: "day" + n },
      el("label", cb, " ", el("span.dnum", `Day ${n}`)), " ",
      day.length ? el("a", { href: `/read/${day[0][0]}/${day[0][1]}` }, describe(day)) : el("span", describe(day)),
      n === st.due_day ? [" ", el("span.badge", "Today")] : null);
  }));
  days.addEventListener("change", (e) => {
    const cb = e.target.closest("input[data-day]"); if (!cb) return;
    const s = store.setPlanDay(pid, +cb.dataset.day, cb.checked);
    if (cb.checked) countReadingDay("plan");
    st = status(pid, s.start_date, s.days_done, today);
    sumEl.textContent = summary(st); prog.value = st.done; prog.textContent = `${st.percent}%`;
  });
  clear(view, el("section.panel",
    el("p", el("a", { href: "/plans" }, "← All plans")),
    el("h1", meta.plans[pid][0]),
    el("p", `Started ${state.start_date}. `, sumEl), prog, days,
    el("button.danger", { type: "button", onclick: () => {
      if (window.confirm("Stop this plan and clear its progress?")) { store.stopPlan(pid); toast("Plan stopped"); go("/plans"); }
    } }, "Stop plan")));
  if (st.due_day) setTimeout(() => { const d = document.getElementById("day" + st.due_day); if (d && !location.hash) d.scrollIntoView({ block: "center" }); }, 30);
  return { title: meta.plans[pid][0], keepScroll: false };
}
