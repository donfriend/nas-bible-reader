// Find a church near you: Gather Bible churches that list themselves (you can join them right here),
// then other churches from OpenStreetMap. Your location is rounded before it's sent and never stored.
import { el, clear, icon, toast, prefs } from "../util.js";
import { api, signedIn, PUBLIC } from "../account.js";
import { go } from "../main.js";

const US = /^en-US/.test(navigator.language || "en-US");
const RADII = US ? [[2, "1 mile"], [4, "2 miles"], [8, "5 miles"], [16, "10 miles"], [24, "15 miles"], [40, "25 miles"], [80, "50 miles"]]
  : [[2, "2 km"], [5, "5 km"], [10, "10 km"], [15, "15 km"], [25, "25 km"], [40, "40 km"], [80, "80 km"]];
const dist = (km) => US ? `${(km / 1.609).toFixed(km < 16 ? 1 : 0)} mi` : `${km.toFixed(km < 10 ? 1 : 0)} km`;
const mapsLink = (c) => /iPhone|iPad|Mac/.test(navigator.userAgent)
  ? `https://maps.apple.com/?daddr=${c.lat},${c.lon}&q=${encodeURIComponent(c.name)}`
  : `https://www.google.com/maps/dir/?api=1&destination=${c.lat},${c.lon}`;

// Studio admins can set up a church's page from a map listing, to hand over to its pastor later.
let canSetUp = false;

export async function render(view, p) {
  const q = (p && p.q) || new URLSearchParams();
  if (signedIn()) { try { const m = await api("/v1/admin/me"); canSetUp = !!(m && m.caps && m.caps.includes("churches")); } catch (e) { canSetUp = false; } }
  const place = el("input.fc-input", { type: "search", placeholder: US ? "Town, city or zip code" : "Town, city or postcode", "aria-label": "Where to look", value: q.get("q") || prefs.get("fcPlace", "") });
  const radius = el("select.pill-select", { "aria-label": "How far" }, RADII.map(([k, l]) => el("option", { value: k }, l)));
  radius.value = q.get("km") || prefs.get("fcKm", String(RADII[1][0]));
  const here = el("button.btn", { type: "button" }, icon("pin"), " Use my location");
  const results = el("div.fc-results");
  const status = el("p.hint.fc-status", { role: "status" });

  let lastSearch = null;
  async function search(params, label) {
    lastSearch = [params, label];
    clear(results); status.textContent = "Looking for churches…";
    let d;
    try {
      // Anyone can look, signed in or not.
      const r = await fetch(`${PUBLIC}/v1/places/near?${params}&km=${radius.value}`);
      d = await r.json();
      if (!r.ok) throw new Error((d.error && d.error.message) || "Something went wrong. Try again.");
    }
    catch (e) { status.textContent = /fetch|network/i.test(e.message) ? "Can't reach Gather Bible right now. Check your connection." : e.message; return; }
    prefs.set("fcKm", radius.value);
    const where = label || d.near.label || "you";
    // Gather Bible churches, then the full listings (photos, ratings, hours), then the bare map entries.
    const ours = d.churches.filter((c) => c.kind === "gather"), full = d.churches.filter((c) => c.kind === "google"), bare = d.churches.filter((c) => c.kind === "map");
    const map = full.length ? full : bare;
    status.textContent = d.churches.length ? `${d.churches.length} church${d.churches.length === 1 ? "" : "es"} near ${where}` : `We didn't find churches near ${where}. Try a wider area.`;
    if (ours.length) results.append(el("section.fc-section", el("h2", "On Gather Bible"), el("p.hint", "These churches use Gather Bible. Join to see their prayer wall, events and posts."), ours.map(churchCard)));
    if (map.length) results.append(el("section.fc-section", ours.length ? el("h2", "Other churches nearby") : null, map.map(churchCard)));
    if (full.length && bare.length) results.append(el("section.fc-section", el("h2", "More churches nearby"), el("p.hint", "Fewer details are known about these."), bare.map(churchCard)));
    observePhotos(results);
    const src = d.sources || { osm: true };
    results.append(el("p.fc-credit",
      src.google ? el("span.fc-google", "Listings from Google Maps. ") : null,
      src.osm ? ["Some church locations: ", el("a", { href: "https://www.openstreetmap.org/copyright", target: "_blank", rel: "noopener" }, "© OpenStreetMap contributors"), ", under the Open Database License. "] : null,
      "Is your church missing? Church leaders can list their church from their church settings in Community."));
  }

  here.addEventListener("click", () => {
    if (!navigator.geolocation) { toast("This browser can't share your location. Type a town instead."); return; }
    here.disabled = true; status.textContent = "Finding where you are…";
    navigator.geolocation.getCurrentPosition((pos) => {
      here.disabled = false;
      // Rounded to about a kilometre before it leaves your device.
      const lat = pos.coords.latitude.toFixed(2), lon = pos.coords.longitude.toFixed(2);
      search(`lat=${lat}&lon=${lon}`, "you");
    }, () => { here.disabled = false; status.textContent = "We couldn't get your location. Type a town or zip code instead."; }, { maximumAge: 600000, timeout: 15000 });
  });
  const form = el("form.fc-form", { onsubmit: (e) => {
    e.preventDefault(); const v = place.value.trim(); if (!v) return;
    prefs.set("fcPlace", v); go(`/churches?q=${encodeURIComponent(v)}`, { replace: true }); search(`q=${encodeURIComponent(v)}`);
  } }, place, el("button.primary", { type: "submit" }, icon("search"), el("span.fc-go", " Search")));
  // A new distance re-runs whatever was searched last: a typed place or your location.
  radius.addEventListener("change", () => { prefs.set("fcKm", radius.value); if (lastSearch) search(...lastSearch); });

  clear(view, el("div.fc-page",
    el("header.fc-head", el("h1", "Find a church"), el("p.hint", "Looking for a church family? Find churches near you, and join the ones on Gather Bible.")),
    form, el("div.fc-row", here, el("label.pill-label", el("span", "Within"), radius)), status, results));
  if (place.value.trim()) search(`q=${encodeURIComponent(place.value.trim())}`);
  return { title: "Find a church" };
}

// Photos load only when a card scrolls into view (each one is a request to Google).
let io = null;
function observePhotos(root) {
  const imgs = root.querySelectorAll("img[data-src]");
  if (!("IntersectionObserver" in window)) { imgs.forEach((i) => { i.src = i.dataset.src; }); return; }
  io = io || new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.src = e.target.dataset.src; e.target.removeAttribute("data-src"); io.unobserve(e.target); } }), { rootMargin: "200px" });
  imgs.forEach((i) => io.observe(i));
}

function stars(r, n) {
  const full = Math.round(r * 2) / 2;
  return el("p.fc-rating", { "aria-label": `Rated ${r} out of 5 by ${n} people on Google` },
    el("span.fc-stars", { "aria-hidden": "true" }, [1, 2, 3, 4, 5].map((i) => el("span", { class: i <= full ? "on" : i - 0.5 === full ? "half" : "" }, "★"))),
    ` ${r.toFixed(1)} `, el("span.fc-meta-n", `(${n.toLocaleString()})`));
}

function churchCard(c) {
  const acts = el("div.fc-acts",
    el("a.fc-ic", { href: c.maps || mapsLink(c), target: "_blank", rel: "noopener", "aria-label": `Directions to ${c.name}`, title: "Directions" }, icon("pin")),
    c.website ? el("a.fc-ic", { href: c.website, target: "_blank", rel: "noopener nofollow", "aria-label": `${c.name} website`, title: "Website" }, icon("globe")) : null,
    c.phone ? el("a.fc-ic", { href: `tel:${c.phone.replace(/[^\d+]/g, "")}`, "aria-label": `Call ${c.name}`, title: c.phone }, icon("phone")) : null);
  let join = null;
  if (c.kind === "gather") {
    join = signedIn() ? el("button.primary.small", { type: "button", onclick: async () => {
      join.disabled = true;
      try {
        const r = await api(`/v1/churches/${c.id}/join`, { method: "POST" });
        if (r.status === "pending") { join.textContent = "Request sent"; toast("Asked to join. The church will let you in soon."); }
        else go(`/community?tab=church&church=${r.id}`);
      } catch (e) { toast(e.message); join.disabled = false; }
    } }, c.join_mode === "approval" ? "Ask to join" : "Join")
      : el("a.btn.primary.small", { href: "/signup?next=/churches" }, "Create an account to join");
  }
  const pic = c.photo ? el("figure.fc-photo", el("img", { "data-src": `${PUBLIC}/v1/places/photo?name=${encodeURIComponent(c.photo.name)}`, alt: "", loading: "lazy", onerror: (e) => { const f = e.currentTarget.closest("figure"); f.parentElement.classList.remove("has-photo"); f.remove(); } }),
    c.photo.by ? el("figcaption", "Photo: ", c.photo.by_url ? el("a", { href: c.photo.by_url, target: "_blank", rel: "noopener nofollow" }, c.photo.by) : c.photo.by) : null) : null;
  return el("article", { class: "fc-card" + (c.kind === "gather" ? " is-ours" : "") + (pic ? " has-photo" : "") }, pic,
    el("div.fc-card-head", el("h3", c.name), el("span.fc-dist", dist(c.km))),
    c.rating ? stars(c.rating, c.ratings) : null,
    c.kind === "gather" ? el("p.fc-badge", icon("check"), " On Gather Bible", c.members ? ` · ${c.members} member${c.members === 1 ? "" : "s"}` : "") : null,
    c.denomination ? el("p.fc-meta", c.denomination.replace(/\b\w+/g, (x) => (["of", "and", "the"].includes(x) ? x : x[0].toUpperCase() + x.slice(1)))) : null,
    c.address ? el("p.fc-meta", c.address) : null,
    c.hours ? el("p.fc-hours", icon("clock"), " ", c.hours) : null,
    c.about ? el("p.fc-about", c.about) : null,
    el("div.fc-foot", acts, join, c.kind === "map" && canSetUp ? setUpButton(c) : null));
}

// Make an unclaimed Gather Bible page from this map listing (Studio admins only; the API checks).
function setUpButton(c) {
  const b = el("button.small", { type: "button", title: "Make this church's page now, to hand over to its pastor" }, icon("plus"), " Set up page");
  b.addEventListener("click", async () => {
    b.disabled = true;
    try {
      const r = await api("/v1/admin/churches/setup", { method: "POST", body: { osm_id: c.id } });
      const made = r.made && r.made[0];
      if (made) { toast(`${made.name}: page set up`); b.replaceWith(el("a.btn.small", { href: `/community?tab=church&church=${made.id}&manage=1` }, icon("check"), " Open page")); }
      else { toast(r.skipped && r.skipped[0] ? r.skipped[0].why : "Already set up"); b.textContent = "Already set up"; }
    } catch (e) { toast(e.message); b.disabled = false; }
  });
  return b;
}
