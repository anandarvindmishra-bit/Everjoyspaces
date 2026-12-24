// Customer project page.
const $ = (id) => document.getElementById(id);
const panel = $("panel");

const TABS = [
  ["Your home", [["flat", "Flat details"], ["address", "Address"], ["location", "Location"]]],
  ["Quotation", [["quotation", "Quotation"], ["revised", "Revised quotation"]]],
  ["Work", [["scope", "Scope"], ["additional", "Additional scope"]]],
  ["Progress", [["latest", "Latest update"], ["live", "Live updates"], ["watch", "Watch live"]]],
  ["Talk to us", [["comments", "Comments and instructions"]]],
];
const TAB_IDS = TABS.flatMap(([, t]) => t.map(([id]) => id));
const INTERESTS = ["Residential", "Commercial", "Property Purchase"];
const TYPES = {
  Residential: ["1BHK", "2BHK", "3BHK", "4BHK", "Villa", "Other"],
  Commercial: ["Office", "Shop", "Showroom", "Restaurant", "Clinic", "Other"],
  "Property Purchase": ["1BHK", "2BHK", "3BHK", "4BHK", "Villa", "Plot", "Office", "Shop", "Other"],
};
const POSSESSION = ["Ready to move in", "Under construction", "Living there now"];
const isHome = () => data.project.interest === "Residential";
const detailsLabel = () => (isHome() ? "Flat details" : "Property details");

let data = null;
let current = "";

/* Helpers */
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const inr = (n) => "₹" + Number(n || 0).toLocaleString("en-IN");
const day = (iso) => (iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "");
const when = (iso) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const store = {
  get: (k) => { try { return localStorage.getItem(`ejs-${data.user.id}-${k}`); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(`ejs-${data.user.id}-${k}`, v); } catch {} },
};

async function api(path, { method = "GET", body } = {}) {
  const res = await fetch(path, {
    method,
    headers: body ? { "Content-Type": "application/json", "X-Everjoy": "1" } : { "X-Everjoy": "1" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401) {
    location.replace("/login");
    throw new Error("Signed out");
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(json.error || "That didn't work. Try again."), { errors: json.errors });
  return json;
}

let toastTimer;
function toast(text, action) {
  $("toast-text").textContent = text;
  const b = $("toast-btn");
  b.hidden = !action;
  if (action) {
    b.textContent = action.label;
    b.onclick = () => { $("toast").hidden = true; action.run(); };
  }
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("toast").hidden = true), action ? 12000 : 4000);
}

const head = (title, sub, extra = "") => `<div class="panel-head"><div><h2>${title}</h2>${sub ? `<p>${sub}</p>` : ""}</div>${extra}</div>`;
const empty = (title, text, doors = 1) =>
  `<div class="card empty"><div class="doors" aria-hidden="true">${"<i></i>".repeat(doors)}</div><h3>${title}</h3><p>${text}</p></div>`;
const field = (name, label, value, opts = {}) => {
  const id = `f-${name}`;
  const attrs = Object.entries(opts.attrs || {}).map(([k, v]) => `${k}="${esc(v)}"`).join(" ");
  const input = opts.area
    ? `<textarea id="${id}" name="${name}" rows="${opts.rows || 5}" ${attrs}>${esc(value)}</textarea>`
    : `<input id="${id}" name="${name}" value="${esc(value)}" ${attrs}>`;
  return `<div class="field"><label for="${id}">${label}</label>${input}<p class="err" id="${id}-err"></p></div>`;
};
const chips = (name, legend, list, value, cls = "") =>
  `<fieldset class="field"><legend>${legend}</legend><div class="chips ${cls}">${list
    .map((v) => `<label><input type="radio" name="${name}" value="${esc(v)}" ${v === value ? "checked" : ""}><span>${esc(v)}</span></label>`)
    .join("")}</div></fieldset>`;
const saveFoot = (label) => `<div class="form-foot"><button class="btn btn-green" type="submit">${label}</button><span class="saved" role="status"></span></div>`;

/* Header */
function renderHeader() {
  const { user, project: p, stages, quotations, updates } = data;
  $("who").textContent = user.name;
  $("hello").textContent = `Hello, ${user.name.split(" ")[0]}`;
  const where = p.building || p.area || p.city;
  const type = p.home_type && p.home_type !== "Other" ? p.home_type : "";
  $("title").textContent =
    p.interest === "Property Purchase"
      ? `Your property search${p.area || p.city ? ` in ${p.area || p.city}` : ""}`
      : `Your ${type ? (p.interest === "Commercial" ? type.toLowerCase() : type) : p.interest === "Commercial" ? "commercial space" : "home"}${where ? ` at ${where}` : ""}`;
  $("stage-line").textContent = `Stage ${p.stage + 1} of ${stages.length}: ${stages[p.stage]}`;
  const latestQuote = [...quotations].reverse()[0];
  const facts = [
    ["Status", p.status],
    ["Quotation", latestQuote ? inr(latestQuote.total) : "On its way"],
    ["Last update", updates[0] ? day(updates[0].created_at) : "None yet"],
  ];
  $("facts").innerHTML = facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("");
  const pct = Math.max(0, Math.min(100, p.progress));
  const h = (250 * pct) / 100;
  $("fill").setAttribute("y", 250 - h);
  $("fill").setAttribute("height", h);
  $("pct").textContent = `${pct}%`;
  $("meter").classList.toggle("low", pct < 58);
  $("meter").setAttribute("aria-label", `${pct}% complete`);
}

/* Tabs */
function badges() {
  const { quotations, scope, updates, comments } = data;
  const q1 = quotations.find((q) => q.version === 1);
  const revWaiting = quotations.filter((q) => q.version > 1 && q.status === "Sent").length;
  const toDecide = scope.filter((s) => s.kind === "additional" && s.status === "Quoted").length;
  const lastTeam = [...comments].reverse().find((c) => c.author === "team");
  return {
    quotation: q1?.status === "Sent" ? "Review" : "",
    revised: revWaiting ? "Review" : "",
    additional: toDecide ? String(toDecide) : "",
    latest: updates[0] && String(updates[0].id) !== store.get("seen-update") ? "dot" : "",
    live: "",
    comments: lastTeam && String(lastTeam.id) !== store.get("seen-comment") ? "dot" : "",
  };
}

function renderTabs() {
  const b = badges();
  $("tabs").innerHTML = TABS.map(
    ([group, tabs]) =>
      `<div class="group" role="presentation"><span>${group === "Your home" && !isHome() ? "Your property" : group}</span>${tabs
        .map(([id, label]) => [id, id === "flat" ? detailsLabel() : label])
        .map(
          ([id, label]) =>
            `<button class="ptab" role="tab" id="tab-${id}" aria-controls="panel" aria-selected="${id === current}" tabindex="${id === current ? 0 : -1}" data-tab="${id}"><span>${label}</span>${
              b[id] === "dot" ? '<i class="dot" aria-label="New"></i>' : b[id] ? `<span class="badge">${b[id]}</span>` : ""
            }</button>`,
        )
        .join("")}</div>`,
  ).join("");
  panel.setAttribute("aria-labelledby", `tab-${current}`);
}

$("tabs").addEventListener("click", (e) => {
  const t = e.target.closest("[data-tab]");
  if (t) go(t.dataset.tab, true);
});
$("tabs").addEventListener("keydown", (e) => {
  if (!["ArrowDown", "ArrowUp", "ArrowRight", "ArrowLeft", "Home", "End"].includes(e.key)) return;
  e.preventDefault();
  let i = TAB_IDS.indexOf(current);
  if (e.key === "Home") i = 0;
  else if (e.key === "End") i = TAB_IDS.length - 1;
  else i = (i + (["ArrowDown", "ArrowRight"].includes(e.key) ? 1 : -1) + TAB_IDS.length) % TAB_IDS.length;
  go(TAB_IDS[i], false);
  $(`tab-${current}`).focus();
});

function go(tab, focusPanel) {
  current = TAB_IDS.includes(tab) ? tab : current || TAB_IDS[0];
  if (location.hash !== `#${current}`) history.replaceState(null, "", `#${current}`);
  if (current === "latest" || current === "live") data.updates[0] && store.set("seen-update", data.updates[0].id);
  if (current === "comments") {
    const lastTeam = [...data.comments].reverse().find((c) => c.author === "team");
    if (lastTeam) store.set("seen-comment", lastTeam.id);
  }
  renderTabs();
  panel.innerHTML = PANELS[current]();
  after[current]?.();
  panel.querySelectorAll("[data-w]").forEach((el) => (el.style.width = `${el.dataset.w}%`));
  $(`tab-${current}`).scrollIntoView({ block: "nearest", inline: "nearest" });
  if (focusPanel) {
    panel.focus({ preventScroll: true });
    if (panel.getBoundingClientRect().top < 0) panel.scrollIntoView({ block: "start" });
  }
}
window.addEventListener("hashchange", () => go(location.hash.slice(1), false));

/* Quotation pieces */
function quoteTable(q) {
  let section = null;
  const rows = q.items
    .map((it) => {
      const s = it.section || "";
      const sec = s !== section ? `<tr class="sec"><td colspan="4">${esc(s || "Other work")}</td></tr>` : "";
      section = s;
      return `${sec}<tr><td>${esc(it.description)}</td><td class="num qty">${esc(it.qty)} ${esc(it.unit)}</td><td class="num rate">${inr(it.rate)}</td><td class="num">${inr(it.amount)}</td></tr>`;
    })
    .join("");
  return `<table class="qtable"><thead><tr><th>Item</th><th class="num">Quantity</th><th class="num">Rate</th><th class="num">Amount</th></tr></thead><tbody>${rows}</tbody></table>
    <div class="qtotal"><span>Total</span><b>${inr(q.total)}</b></div>${q.notes ? `<p class="qnotes">${esc(q.notes)}</p>` : ""}`;
}
const approveBar = (q, what) =>
  q.status === "Sent"
    ? `<div class="notice"><p>Review ${what} and approve it when you're happy with it.</p><button class="btn btn-green" data-act="approve" data-id="${q.id}">Approve ${what}</button></div>`
    : q.status === "Approved"
      ? `<div class="notice ok"><p>You approved ${what} on ${day(q.approved_at)}.</p></div>`
      : "";

function diffText(q, prev) {
  if (!prev) return "";
  const d = q.total - prev.total;
  if (!d) return `<span class="diff">Same total as before</span>`;
  return `<span class="diff ${d > 0 ? "up" : "down"}">${inr(Math.abs(d))} ${d > 0 ? "more" : "less"} than ${prev.version === 1 ? "the quotation" : `revision ${prev.version - 1}`}</span>`;
}

/* Progress pieces */
function photoGrid(photos) {
  if (!photos.length) return "";
  return `<div class="photos">${photos
    .map((p) => `<button type="button" data-act="photo" data-src="/files/${esc(p.id)}" data-cap="${esc(p.caption)}"><img src="/files/${esc(p.id)}" alt="${esc(p.caption || "Site photo")}" loading="lazy"></button>`)
    .join("")}</div>`;
}
const updateCard = (u) =>
  `<article class="card upd"><div class="meta"><time datetime="${esc(u.created_at)}">${when(u.created_at)}</time> <span class="chip">${esc(data.stages[u.stage])}</span> <span class="chip go">${u.progress}%</span></div>
   <h3>${esc(u.title)}</h3>${u.body ? `<p class="body">${esc(u.body)}</p>` : ""}${photoGrid(u.photos)}</article>`;
const stepper = () =>
  `<ol class="steps8">${data.stages
    .map((s, i) => `<li class="${i < data.project.stage ? "done" : i === data.project.stage ? "now" : ""}">${esc(s)}${i === data.project.stage ? " (now)" : ""}</li>`)
    .join("")}</ol>`;

function cameraEmbed(url) {
  try {
    const u = new URL(url);
    const yt = u.hostname.replace(/^www\.|^m\./, "");
    let id = "";
    if (yt === "youtube.com") id = u.searchParams.get("v") || (u.pathname.match(/^\/(?:live|embed)\/([\w-]+)/) || [])[1] || "";
    if (yt === "youtu.be") id = u.pathname.slice(1);
    return id ? `https://www.youtube.com/embed/${encodeURIComponent(id)}?autoplay=1&mute=1` : u.href;
  } catch {
    return "";
  }
}

function mapSrc(p) {
  if (p.lat != null && p.lng != null) return `https://maps.google.com/maps?q=${p.lat},${p.lng}&z=17&output=embed`;
  const addr = [p.building, p.street, p.area, p.city, p.pincode].filter(Boolean).join(", ");
  return addr ? `https://maps.google.com/maps?q=${encodeURIComponent(addr)}&z=15&output=embed` : "";
}

/* Panels */
const PANELS = {
  flat() {
    const p = data.project;
    const home = isHome();
    const buying = p.interest === "Property Purchase";
    const intro = buying
      ? "Tell us what you're looking for. We'll shortlist properties that fit your budget and location."
      : home
        ? "Tell us about your home. Our designers use this to plan your layout and quotation."
        : "Tell us about your space. Our designers use this to plan your layout and quotation.";
    return `${head(detailsLabel(), intro)}
    <form class="card" data-form="flat" novalidate>
      ${chips("interest", "Interested for", INTERESTS, p.interest, "three")}
      <div id="type-chips">${chips("home_type", buying ? "Property type" : home ? "Home type" : "Space type", TYPES[p.interest] || TYPES.Residential, p.home_type, "wide")}</div>
      <div class="grid2">
        ${field("carpet_area", buying ? "Carpet area you need, in sq ft" : "Carpet area, in sq ft", p.carpet_area, { attrs: { inputmode: "numeric", maxlength: 20 } })}
        ${field("floor", buying ? "Preferred floor" : "Floor", p.floor, { attrs: { maxlength: 20 } })}
        ${field("bedrooms", home || buying ? "Bedrooms" : "Rooms or cabins", p.bedrooms, { attrs: { inputmode: "numeric", maxlength: 10 } })}
        ${field("bathrooms", home || buying ? "Bathrooms" : "Washrooms", p.bathrooms, { attrs: { inputmode: "numeric", maxlength: 10 } })}
      </div>
      ${chips("possession", buying ? "You'd like a property that's" : home ? "The flat is" : "The space is", POSSESSION, p.possession)}
      <div class="grid2">
        ${field("budget", "Your budget", p.budget, { attrs: { maxlength: 60, placeholder: "For example, ₹10 lacs" } })}
        ${field("move_in", buying ? "When you'd like to buy by" : home ? "When you'd like to move in" : "When you'd like to open", p.move_in, { attrs: { type: "date" } })}
      </div>
      ${field("style", "Styles you like", p.style, { attrs: { maxlength: 200, placeholder: "For example, warm wood, minimal, lots of storage" } })}
      ${field("requirements", "Your requirements", p.requirements, { area: true, rows: 6, attrs: { maxlength: 4000, placeholder: buying ? "Areas you prefer, must-haves, loan or ready cash" : "Rooms to do, storage needs, anything that must stay" } })}
      ${saveFoot(`Save ${detailsLabel().toLowerCase()}`)}
    </form>`;
  },

  address() {
    const p = data.project;
    return `${head("Address", "Where your home is, for site visits and deliveries.")}
    <form class="card" data-form="address" novalidate>
      <div class="grid2">
        ${field("flat_no", "Flat or house number", p.flat_no, { attrs: { maxlength: 60, autocomplete: "address-line1" } })}
        ${field("building", "Building or society", p.building, { attrs: { maxlength: 120 } })}
        ${field("street", "Street", p.street, { attrs: { maxlength: 160, autocomplete: "address-line2" } })}
        ${field("area", "Area", p.area, { attrs: { maxlength: 120 } })}
        ${field("city", "City", p.city, { attrs: { maxlength: 80, autocomplete: "address-level2" } })}
        ${field("pincode", "PIN code", p.pincode, { attrs: { inputmode: "numeric", maxlength: 6, autocomplete: "postal-code" } })}
      </div>
      ${field("landmark", "Landmark", p.landmark, { attrs: { maxlength: 160, placeholder: "For example, opposite the metro station" } })}
      ${saveFoot("Save address")}
    </form>`;
  },

  location() {
    const p = data.project;
    const src = mapSrc(p);
    const pinned = p.lat != null && p.lng != null;
    const open = p.map_link || (pinned ? `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}` : "");
    return `${head("Location", "Pin your home on the map so our team finds it first time.")}
    <form class="card" data-form="location" novalidate>
      <div class="form-foot top0">
        <button class="btn btn-green" type="button" data-act="geo">Use my current location</button>
        <span id="geo-status" role="status">${pinned ? `Pinned at ${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}` : "Use this while you're at the flat."}</span>
      </div>
      <input type="hidden" name="lat" value="${p.lat ?? ""}"><input type="hidden" name="lng" value="${p.lng ?? ""}">
      ${field("map_link", "Or paste a Google Maps link", p.map_link, { attrs: { type: "url", maxlength: 500, placeholder: "https://maps.app.goo.gl/…" } })}
      ${saveFoot("Save location")}
      ${src ? `<iframe class="map" src="${esc(src)}" title="Map of your home" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe>` : ""}
      ${!pinned && src ? '<p class="hint">This map is based on your address. Pin the exact spot for site visits.</p>' : ""}
      ${open ? `<p class="mt"><a href="${esc(open)}" rel="noopener" target="_blank">Open in Google Maps</a></p>` : ""}
    </form>`;
  },

  quotation() {
    const q = data.quotations.find((x) => x.version === 1);
    if (!q) return head("Quotation") + empty("Your quotation is on its way", "After our site visit, your itemised quotation appears here for you to review and approve.");
    return `${head("Quotation", `Sent on ${day(q.sent_at)}`, '<button class="ghost" data-act="print" type="button">Print or save as PDF</button>')}
      ${approveBar(q, "this quotation")}<div class="card">${quoteTable(q)}</div>`;
  },

  revised() {
    const all = data.quotations;
    const revs = all.filter((q) => q.version > 1).reverse();
    if (!revs.length) return head("Revised quotation") + empty("No revisions", "If your scope changes, the revised quotation appears here, with what changed and the new total.", 2);
    return `${head("Revised quotation", "Every revision, newest first, compared with the one before it.", '<button class="ghost" data-act="print" type="button">Print or save as PDF</button>')}
      ${revs
        .map((q, i) => {
          const prev = all.filter((x) => x.version < q.version).pop();
          return `<details class="rev" ${i === 0 ? "open" : ""}><summary><div><h3>Revision ${q.version - 1}</h3><p>Sent ${day(q.sent_at)}</p><p>${diffText(q, prev)}</p></div>
            <div><span class="chip ${q.status === "Approved" ? "go" : "wait"}">${q.status === "Sent" ? "To review" : esc(q.status)}</span> <b class="cost">${inr(q.total)}</b></div></summary>
            <div class="rev-body">${q.reason ? `<p><b>Why it changed:</b> ${esc(q.reason)}</p>` : ""}${approveBar(q, "this revision")}${quoteTable(q)}</div></details>`;
        })
        .join("")}`;
  },

  scope() {
    const items = data.scope.filter((s) => s.kind === "scope");
    if (!items.length) return head("Scope") + empty("Your scope is being written", "Once your design is final, every piece of work is listed here, room by room.");
    const done = items.filter((s) => s.status === "Done").length;
    const rooms = [...new Set(items.map((s) => s.room || "Whole home"))];
    return `${head("Scope", "Everything we'll do in your home, room by room.")}
      <div class="card"><h3>${done} of ${items.length} done</h3><div class="bar"><i data-w="${Math.round((done / items.length) * 100)}"></i></div></div>
      <div class="card">${rooms
        .map(
          (r) =>
            `<div class="room"><h3>${esc(r)}</h3>${items
              .filter((s) => (s.room || "Whole home") === r)
              .map(
                (s) =>
                  `<div class="sitem ${s.status === "Done" ? "done" : s.status === "In progress" ? "doing" : ""}"><span class="tick" aria-hidden="true"></span>
                   <div><b>${esc(s.title)}</b>${s.details ? `<p>${esc(s.details)}</p>` : ""}</div>
                   <span class="chip ${s.status === "Done" ? "go" : s.status === "In progress" ? "wait" : ""}">${esc(s.status)}</span></div>`,
              )
              .join("")}</div>`,
        )
        .join("")}</div>`;
  },

  additional() {
    const items = data.scope.filter((s) => s.kind === "additional").reverse();
    const chipCls = { Approved: "go", Done: "go", "In progress": "go", Quoted: "wait", Declined: "no" };
    return `${head("Additional scope", "Work on top of your original scope. Nothing here starts, or is charged, without your approval.")}
      <form class="card" data-form="request" novalidate>
        <h3>Ask for extra work</h3>
        <div class="grid2">${field("title", "What would you like added?", "", { optional: false, attrs: { maxlength: 160, placeholder: "For example, a study table in bedroom 2" } })}
        ${field("room", "Room", "", { attrs: { maxlength: 80 } })}</div>
        ${field("details", "Details", "", { area: true, rows: 3, attrs: { maxlength: 2000 } })}
        ${saveFoot("Send request")}
      </form>
      ${
        items.length
          ? `<div class="card">${items
              .map(
                (s) => `<div class="sitem ${s.status === "Done" ? "done" : ""}"><span class="tick" aria-hidden="true"></span>
                <div><b>${esc(s.title)}</b>${s.room ? ` <span class="chip">${esc(s.room)}</span>` : ""}${s.details ? `<p>${esc(s.details)}</p>` : ""}
                <p>${s.requested_by === "customer" ? "You asked for this" : "Suggested by our team"} on ${day(s.created_at)}${s.decided_at ? `. ${esc(s.status)} on ${day(s.decided_at)}` : ""}.</p>
                ${s.status === "Quoted" ? `<div class="acts"><button class="btn btn-green" data-act="decide" data-id="${s.id}" data-decision="Approved">Approve for ${inr(s.cost)}</button><button class="ghost" data-act="decide" data-id="${s.id}" data-decision="Declined">Decline</button></div>` : ""}</div>
                <div><p class="cost">${s.cost != null ? inr(s.cost) : "Being priced"}</p><span class="chip ${chipCls[s.status] || ""}">${s.status === "Quoted" ? "Needs your approval" : esc(s.status)}</span></div></div>`,
              )
              .join("")}</div>`
          : ""
      }`;
  },

  latest() {
    const u = data.updates[0];
    return `${head("Latest update", u ? `Posted ${when(u.created_at)}` : "")}
      <div class="latest">${u ? updateCard(u) : empty("Updates start soon", "Every time we finish a milestone, our team posts an update here, with photos from your site.")}
      <div class="card"><h3>Stages</h3>${stepper()}</div></div>`;
  },

  live() {
    const list = data.updates;
    return `${head("Live updates", '<span class="live-dot" aria-hidden="true"></span>This page checks for new updates every 30 seconds.')}
      ${list.length ? `<div class="feed">${list.map(updateCard).join("")}</div>` : empty("No updates yet", "Updates from your site appear here as they happen, newest first.", 2)}`;
  },

  watch() {
    const p = data.project;
    const src = p.camera_url && cameraEmbed(p.camera_url);
    if (!src) return head("Watch live") + empty("Cameras go live on day 1 of work", "Once work starts at your home, you can watch your site here, any time, from anywhere.", 3);
    return `${head("Watch live")}
      <div class="card"><div class="cam-head"><p><span class="live-dot" aria-hidden="true"></span><b>Your site camera</b></p>${p.camera_note ? `<p class="hint">${esc(p.camera_note)}</p>` : ""}
      <a class="ghost" href="${esc(p.camera_url)}" target="_blank" rel="noopener">Open in a new tab</a></div>
      <div class="cam"><iframe src="${esc(src)}" title="Live camera at your site" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>
      <p class="hint">If the picture doesn't load here, open the camera in a new tab.</p></div>`;
  },

  comments() {
    return `${head("Comments and instructions", "Ask us anything, or leave an instruction for the site team. We reply here.")}
      <div class="card"><div class="thread" id="thread"></div>
      <form class="compose" data-form="comment" novalidate>
        <div class="seg" role="radiogroup" aria-label="Message type">
          <label><input type="radio" name="kind" value="comment" checked><span>Comment</span></label>
          <label><input type="radio" name="kind" value="instruction"><span>Instruction for site team</span></label>
        </div>
        <div class="field top0"><label for="f-body" class="sr">Your message</label>
        <textarea id="f-body" name="body" rows="3" maxlength="3000" placeholder="Write your message"></textarea><p class="err" id="f-body-err"></p></div>
        ${saveFoot("Send")}
      </form></div>`;
  },
};

function renderThread() {
  const t = $("thread");
  if (!t) return;
  const list = data.comments;
  t.innerHTML = list.length
    ? list
        .map(
          (c) => `<div class="msg ${c.author === "customer" ? "me" : ""} ${c.kind === "instruction" ? "instr" : ""}">
          <p class="by">${c.author === "customer" ? "You" : "Everjoy Spaces"}${c.kind === "instruction" ? ", instruction for site team" : ""}</p>
          <p class="text">${esc(c.body)}</p><time datetime="${esc(c.created_at)}">${when(c.created_at)}</time></div>`,
        )
        .join("")
    : '<p class="hint">No messages yet. Ask a question or leave an instruction for our team.</p>';
  t.scrollTop = t.scrollHeight;
}
const after = { comments: renderThread };

/* Actions */
function formErrors(form, errors = {}) {
  let first;
  form.querySelectorAll(".err").forEach((p) => {
    const name = p.id.replace(/^f-|-err$/g, "");
    const input = form.querySelector(`[name="${name}"]`);
    p.textContent = errors[name] || "";
    if (input) input.toggleAttribute("aria-invalid", Boolean(errors[name]));
    if (errors[name] && input && !first) first = input;
  });
  first?.focus();
}

panel.addEventListener("submit", async (e) => {
  const form = e.target.closest("[data-form]");
  if (!form) return;
  e.preventDefault();
  const kind = form.dataset.form;
  const status = form.querySelector(".saved");
  const button = form.querySelector("[type=submit]");
  const values = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, typeof v === "string" ? v.trim() : v]));
  formErrors(form);
  status.textContent = "";
  button.disabled = true;
  try {
    if (kind === "request") {
      await api("/api/portal/scope", { method: "POST", body: values });
      await refresh();
      go("additional");
      toast("Request sent. We'll price it and ask for your approval here.");
    } else if (kind === "comment") {
      if (!values.body) throw Object.assign(new Error(""), { errors: { body: "Write your message first." } });
      const r = await api("/api/portal/comments", { method: "POST", body: values });
      data.comments = r.comments;
      form.reset();
      renderThread();
      status.textContent = values.kind === "instruction" ? "Instruction sent to the site team." : "Sent.";
    } else {
      if (kind === "location") {
        values.lat = values.lat === "" ? null : Number(values.lat);
        values.lng = values.lng === "" ? null : Number(values.lng);
      }
      const r = await api(`/api/portal/project/${kind}`, { method: "PATCH", body: values });
      data.project = r.project;
      renderHeader();
      if (kind === "location") go("location");
      if (kind === "flat") renderTabs();
      const label = { flat: detailsLabel(), address: "Address", location: "Location" }[kind];
      (panel.querySelector(".saved") || status).textContent = `${label} saved.`;
    }
  } catch (err) {
    if (err.errors) formErrors(form, Object.fromEntries(Object.entries(err.errors)));
    if (err.message) status.innerHTML = `<span class="errline">${esc(err.message)}</span>`;
  } finally {
    button.disabled = false;
  }
});

// Changing "Interested for" swaps the list of property types.
panel.addEventListener("change", (e) => {
  if (e.target.name !== "interest") return;
  const v = e.target.value;
  const label = v === "Property Purchase" ? "Property type" : v === "Residential" ? "Home type" : "Space type";
  const box = $("type-chips");
  if (box) box.innerHTML = chips("home_type", label, TYPES[v], data.project.home_type, "wide");
});

panel.addEventListener("click", async (e) => {
  const el = e.target.closest("[data-act]");
  if (!el) return;
  const act = el.dataset.act;
  if (act === "print") return window.print();
  if (act === "photo") {
    $("lb-img").src = el.dataset.src;
    $("lb-img").alt = el.dataset.cap || "Site photo";
    $("lb-cap").textContent = el.dataset.cap || "";
    $("lb-cap").hidden = !el.dataset.cap;
    return $("lightbox").showModal();
  }
  if (act === "geo") {
    const s = $("geo-status");
    if (!navigator.geolocation) return (s.textContent = "Your browser can't share its location. Paste a Google Maps link instead.");
    s.textContent = "Finding you…";
    return navigator.geolocation.getCurrentPosition(
      (pos) => {
        const form = el.closest("form");
        form.lat.value = pos.coords.latitude.toFixed(6);
        form.lng.value = pos.coords.longitude.toFixed(6);
        s.textContent = "Found you. Save location to keep this pin.";
      },
      () => (s.textContent = "Your location couldn't be read. Allow location access, or paste a Google Maps link instead."),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }
  el.disabled = true;
  try {
    if (act === "approve") {
      await api(`/api/portal/quotations/${el.dataset.id}/approve`, { method: "POST" });
      await refresh();
      go(current);
      toast("Approved. Thank you, our team has been told.");
    }
    if (act === "decide") {
      await api(`/api/portal/scope/${el.dataset.id}/decision`, { method: "POST", body: { decision: el.dataset.decision } });
      await refresh();
      go(current);
      toast(el.dataset.decision === "Approved" ? "Approved. We'll add it to your work plan." : "Declined. This work won't go ahead.");
    }
  } catch (err) {
    toast(err.message);
    el.disabled = false;
  }
});

$("lb-close").addEventListener("click", () => $("lightbox").close());
$("lightbox").addEventListener("click", (e) => e.target === $("lightbox") && $("lightbox").close());

$("logout").addEventListener("click", async () => {
  try {
    await api("/api/auth/logout", { method: "POST" });
  } finally {
    location.replace("/login");
  }
});

/* Loading and live refresh */
async function refresh() {
  data = await api("/api/portal");
  renderHeader();
}

async function poll() {
  if (document.hidden) return;
  const before = data;
  try {
    await refresh();
  } catch {
    return;
  }
  const newUpdate = data.updates[0] && data.updates[0].id !== before.updates[0]?.id;
  const newComments = data.comments.length !== before.comments.length;
  const typing = panel.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
  if (current === "comments" && newComments) renderThread();
  if (["latest", "live", "watch", "quotation", "revised", "scope"].includes(current) && !typing) go(current);
  else renderTabs();
  if (newUpdate && current !== "latest" && current !== "live") toast(`New update: ${data.updates[0].title}`, { label: "View", run: () => go("latest", true) });
}

(async () => {
  try {
    await refresh();
  } catch (err) {
    if (err.message !== "Signed out") panel.innerHTML = empty("Your project didn't load", "Check your connection, then refresh the page.");
    return;
  }
  const start = location.hash.slice(1);
  go(TAB_IDS.includes(start) ? start : data.updates.length ? "latest" : "flat", false);
  if (start === "flat" && !data.project.carpet_area) toast(`Welcome! Add your ${detailsLabel().toLowerCase()} so we can get started.`);
  setInterval(poll, 30000);
  document.addEventListener("visibilitychange", () => !document.hidden && poll());
})();
