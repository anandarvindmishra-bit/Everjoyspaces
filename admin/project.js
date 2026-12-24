// Team editor for one customer's project.
const $ = (id) => document.getElementById(id);
const main = $("main");
const id = Number(new URLSearchParams(location.search).get("id"));
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const inr = (n) => "₹" + Number(n || 0).toLocaleString("en-IN");
const day = (iso) => (iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "");
const when = (iso) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const opts = (list, value, useIndex) => list.map((s, i) => `<option value="${useIndex ? i : esc(s)}" ${(useIndex ? i : s) === value ? "selected" : ""}>${esc(s)}</option>`).join("");

let d = null;
let draftRows = null; // lines being edited in the quotation editor

let toastTimer;
function toast(text) {
  $("toast-text").textContent = text;
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("toast").hidden = true), 4000);
}

async function api(path, method = "GET", body) {
  const res = await fetch(`/admin/api${path}`, {
    method,
    headers: { "Content-Type": "application/json", "X-Everjoy-Admin": "1" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const first = json.errors && Object.values(json.errors)[0];
    throw new Error(json.error || first || "That didn't save. Try again.");
  }
  return json;
}

/* Sections */
function overview() {
  const p = d.project;
  return `<section class="card" id="overview"><h2>Overview</h2>
    <p class="hint">Customer: ${esc(d.user.name)}, ${esc(d.user.phone)}, ${esc(d.user.email)}. Joined ${day(d.user.created_at)}.</p>
    <form data-form="overview" novalidate><div class="grid2">
      <div class="field"><label for="o-status">Project status</label><select id="o-status" name="status">${opts(d.statuses.project, p.status)}</select></div>
      <div class="field"><label for="o-stage">Stage</label><select id="o-stage" name="stage">${opts(d.stages, p.stage, true)}</select></div>
      <div class="field"><label for="o-progress">Progress, %</label><input id="o-progress" name="progress" type="number" min="0" max="100" value="${p.progress}"></div>
    </div>
    <div class="field"><label for="o-camera">Camera link for Watch live</label><input id="o-camera" name="camera_url" type="url" value="${esc(p.camera_url)}" placeholder="https://… (YouTube live or camera share link)"></div>
    <div class="field"><label for="o-note">Camera note</label><input id="o-note" name="camera_note" maxlength="200" value="${esc(p.camera_note)}" placeholder="For example, Hall camera, live 9am to 7pm"></div>
    <div class="form-foot"><button class="btn btn-green" type="submit">Save overview</button></div></form>
    <form data-form="password" class="compose" novalidate><h3>Reset the customer's password</h3>
      <p class="hint">Set a new password and share it with ${esc(d.user.name.split(" ")[0])} by phone or WhatsApp. This signs them out everywhere.</p>
      <div class="field"><label for="o-pw">New password</label><input id="o-pw" name="password" type="text" minlength="8" maxlength="200" autocomplete="off"></div>
      <div class="form-foot"><button class="ghost" type="submit">Reset password</button></div></form></section>`;
}

function details() {
  const p = d.project;
  const rows = [
    ["Interested for", p.interest], ["Property type", p.home_type], ["Carpet area", p.carpet_area && `${p.carpet_area} sq ft`], ["Floor", p.floor], ["Bedrooms", p.bedrooms], ["Bathrooms", p.bathrooms],
    ["The flat is", p.possession], ["Budget", p.budget], ["Move in by", p.move_in && day(p.move_in)], ["Styles", p.style],
    ["Address", [p.flat_no, p.building, p.street, p.area, p.city, p.pincode].filter(Boolean).join(", ")], ["Landmark", p.landmark],
  ];
  const map = p.map_link || (p.lat != null ? `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}` : "");
  return `<section class="card" id="details"><h2>Customer's details</h2><p class="hint">Filled in by the customer. Last changed ${day(p.updated_at)}.</p>
    <dl class="kv">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v || "Not given")}</dd></div>`).join("")}
    <div><dt>Location</dt><dd>${map ? `<a href="${esc(map)}" target="_blank" rel="noopener">Open in Google Maps</a>` : "Not pinned"}</dd></div></dl>
    <h3 class="mt">Requirements</h3><p class="qnotes">${esc(p.requirements || "Not given")}</p></section>`;
}

function quoteRowsHtml() {
  return draftRows
    .map(
      (r, i) => `<tr data-i="${i}">
      <td><input aria-label="Section, line ${i + 1}" data-k="section" value="${esc(r.section)}" placeholder="Kitchen"></td>
      <td><input aria-label="Description, line ${i + 1}" data-k="description" value="${esc(r.description)}" placeholder="Modular kitchen, acrylic finish"></td>
      <td><input aria-label="Quantity, line ${i + 1}" data-k="qty" inputmode="decimal" value="${esc(r.qty)}"></td>
      <td><input aria-label="Unit, line ${i + 1}" data-k="unit" value="${esc(r.unit)}" placeholder="sq ft"></td>
      <td><input aria-label="Rate in rupees, line ${i + 1}" data-k="rate" inputmode="numeric" value="${esc(r.rate)}"></td>
      <td class="num" data-amount>${inr(Math.round((Number(r.qty) || 0) * (Number(String(r.rate).replace(/[,₹\s]/g, "")) || 0)))}</td>
      <td><button type="button" class="linkish" data-act="row-del" aria-label="Remove line ${i + 1}">Remove</button></td></tr>`,
    )
    .join("");
}
const draftTotal = () => draftRows.reduce((s, r) => s + Math.round((Number(r.qty) || 0) * (Number(String(r.rate).replace(/[,₹\s]/g, "")) || 0)), 0);

function quotes() {
  const list = d.quotations;
  const draft = list.find((q) => q.status === "Draft");
  const latest = list[list.length - 1];
  if (draft && !draftRows) draftRows = draft.items.map((x) => ({ ...x }));
  const label = (q) => (q.version === 1 ? "Quotation" : `Revision ${q.version - 1}`);
  const history = list
    .filter((q) => q.status !== "Draft")
    .map((q) => `<li class="hist"><b>${label(q)}</b> <span class="chip ${q.status === "Approved" ? "go" : "wait"}">${q.status === "Sent" ? "Waiting for approval" : esc(q.status)}</span> ${inr(q.total)}, sent ${day(q.sent_at)}${q.approved_at ? `, approved ${day(q.approved_at)}` : ""}</li>`)
    .join("");
  let editor = "";
  if (draftRows) {
    const ver = draft ? draft.version : (latest?.version || 0) + 1;
    editor = `<form data-form="quote" novalidate class="compose"><h3>${ver === 1 ? "Quotation" : `Revision ${ver - 1}`}: draft</h3>
      <p class="hint">The customer sees it only after you send it. Sent quotations can't be edited; start a revision instead.</p>
      <div class="scroll"><table class="qtable edit"><thead><tr><th>Section or room</th><th>Description</th><th>Qty</th><th>Unit</th><th>Rate, ₹</th><th class="num">Amount</th><th></th></tr></thead>
      <tbody id="qrows">${quoteRowsHtml()}</tbody></table></div>
      <p><button type="button" class="ghost" data-act="row-add">Add line</button></p>
      <div class="qtotal"><span>Total</span><b id="qtotal">${inr(draftTotal())}</b></div>
      ${ver > 1 ? `<div class="field"><label for="q-reason">Why it changed</label><textarea id="q-reason" name="reason" rows="2" maxlength="1000">${esc(draft?.reason || "")}</textarea></div>` : ""}
      <div class="field"><label for="q-notes">Notes for the customer</label><textarea id="q-notes" name="notes" rows="3" maxlength="3000" placeholder="Brands, exclusions, payment milestones">${esc(draft?.notes ?? latest?.notes ?? "")}</textarea></div>
      <div class="form-foot"><button class="ghost" type="submit" data-send="0">Save draft</button><button class="btn btn-green" type="submit" data-send="1">Send to customer</button>
      ${draft ? '<button type="button" class="linkish" data-act="draft-del">Delete draft</button>' : '<button type="button" class="linkish" data-act="draft-cancel">Cancel</button>'}</div></form>`;
  }
  return `<section class="card" id="quotes"><h2>Quotations</h2>
    ${history ? `<ul class="hists">${history}</ul>` : '<p class="hint">No quotation sent yet.</p>'}
    ${editor || `<div class="form-foot"><button class="btn btn-green" type="button" data-act="${latest ? "revise" : "new-quote"}">${latest ? "Start a revision" : "Write the quotation"}</button></div>`}</section>`;
}

function scope() {
  const items = d.scope;
  const row = (s) => `<div class="sitem"><span></span><div><b>${esc(s.title)}</b> ${s.room ? `<span class="chip">${esc(s.room)}</span>` : ""}
      ${s.details ? `<p>${esc(s.details)}</p>` : ""}${s.requested_by === "customer" ? `<p>Asked for by the customer on ${day(s.created_at)}.</p>` : ""}
      ${s.kind === "additional" ? `<div class="acts"><label class="inline">Cost, ₹ <input data-scope-cost="${s.id}" inputmode="numeric" value="${s.cost ?? ""}"></label><button class="ghost" data-act="scope-cost" data-id="${s.id}">Save cost</button></div>` : ""}</div>
      <div class="acts"><select aria-label="Status of ${esc(s.title)}" data-scope-status="${s.id}">${opts(s.kind === "additional" ? d.statuses.extra : d.statuses.scope, s.status)}</select>
      <button class="linkish" data-act="scope-del" data-id="${s.id}">Delete</button></div></div>`;
  const base = items.filter((s) => s.kind === "scope");
  const extra = items.filter((s) => s.kind === "additional");
  return `<section class="card" id="scope"><h2>Scope and extra work</h2>
    <form data-form="scope" novalidate class="compose flat"><h3>Add an item</h3><div class="grid2">
      <div class="field"><label for="s-kind">Type</label><select id="s-kind" name="kind"><option value="scope">Scope</option><option value="additional">Additional scope (needs approval)</option></select></div>
      <div class="field"><label for="s-room">Room</label><input id="s-room" name="room" maxlength="80" placeholder="Kitchen"></div>
      <div class="field"><label for="s-title">Work</label><input id="s-title" name="title" maxlength="160" placeholder="Install modular kitchen"></div>
      <div class="field"><label for="s-cost">Cost, ₹ (additional scope)</label><input id="s-cost" name="cost" inputmode="numeric"></div></div>
      <div class="field"><label for="s-details">Details</label><textarea id="s-details" name="details" rows="2" maxlength="2000"></textarea></div>
      <div class="form-foot"><button class="btn btn-green" type="submit">Add item</button></div></form>
    <h3 class="mt">Scope</h3>${base.length ? base.map(row).join("") : '<p class="hint">Nothing yet.</p>'}
    <h3 class="mt">Additional scope</h3><p class="hint">Set the cost and the status "Quoted" to ask the customer to approve.</p>${extra.length ? extra.map(row).join("") : '<p class="hint">Nothing yet.</p>'}</section>`;
}

function updates() {
  const p = d.project;
  return `<section class="card" id="updates"><h2>Updates and photos</h2>
    <form data-form="update" novalidate><div class="grid2">
      <div class="field"><label for="u-title">Title</label><input id="u-title" name="title" maxlength="160" placeholder="Kitchen cabinets installed"></div>
      <div class="field"><label for="u-stage">Stage</label><select id="u-stage" name="stage">${opts(d.stages, p.stage, true)}</select></div>
      <div class="field"><label for="u-progress">Overall progress, %</label><input id="u-progress" name="progress" type="number" min="0" max="100" value="${p.progress}"></div>
      <div class="field"><label for="u-photos">Photos (up to 8)</label><input id="u-photos" name="photos" type="file" accept="image/jpeg,image/png,image/webp" multiple></div></div>
      <div class="field"><label for="u-body">What happened</label><textarea id="u-body" name="body" rows="3" maxlength="4000"></textarea></div>
      <div class="photos" id="u-preview"></div>
      <div class="form-foot"><button class="btn btn-green" type="submit">Post update</button><span class="saved" role="status"></span></div></form>
    <div class="feed mt">${d.updates
      .map(
        (u) => `<article class="upd card tint"><div class="meta"><time>${when(u.created_at)}</time> <span class="chip">${esc(d.stages[u.stage])}</span> <span class="chip go">${u.progress}%</span>
        <button class="linkish" data-act="update-del" data-id="${u.id}">Delete</button></div><h3>${esc(u.title)}</h3>${u.body ? `<p class="body">${esc(u.body)}</p>` : ""}
        ${u.photos.length ? `<div class="photos">${u.photos.map((ph) => `<a href="/admin/files/${esc(ph.id)}" target="_blank"><img src="/admin/files/${esc(ph.id)}" alt="Site photo" loading="lazy"></a>`).join("")}</div>` : ""}</article>`,
      )
      .join("")}</div></section>`;
}

function talk() {
  return `<section class="card" id="talk"><h2>Comments</h2><div class="thread">${
    d.comments.length
      ? d.comments
          .map(
            (c) => `<div class="msg ${c.author === "team" ? "me" : ""} ${c.kind === "instruction" ? "instr" : ""}"><p class="by">${c.author === "team" ? "Everjoy Spaces" : esc(c.author_name)}${c.kind === "instruction" ? ", instruction for site team" : ""}</p>
            <p class="text">${esc(c.body)}</p><time>${when(c.created_at)}</time></div>`,
          )
          .join("")
      : '<p class="hint">No messages yet.</p>'
  }</div>
    <form data-form="reply" class="compose" novalidate><div class="field top0"><label for="r-body">Reply as Everjoy Spaces</label><textarea id="r-body" name="body" rows="3" maxlength="3000"></textarea></div>
    <div class="form-foot"><button class="btn btn-green" type="submit">Send reply</button></div></form></section>`;
}

function render() {
  $("side-name").textContent = d.user.name;
  document.title = `${d.user.name}, Everjoy Spaces`;
  main.innerHTML = `<div class="panel-head"><div><h1 class="ph1">${esc(d.user.name)}</h1><p>${esc(d.statuses.project.includes(d.project.status) ? d.project.status : "")}, ${esc(d.stages[d.project.stage])}, ${d.project.progress}% complete</p></div>
    <a class="ghost" href="/admin/customers.html">All customers</a></div>${overview()}${details()}${quotes()}${scope()}${updates()}${talk()}`;
  const t = main.querySelector(".thread");
  if (t) t.scrollTop = t.scrollHeight;
}

async function load(next) {
  d = next || (await api(`/projects/${id}`));
  render();
}

/* Photos are shrunk in the browser before upload. */
async function shrink(file) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.8);
}

main.addEventListener("change", async (e) => {
  if (e.target.id === "u-photos") {
    const files = [...e.target.files].slice(0, 8);
    $("u-preview").innerHTML = files.map((f) => `<img src="${URL.createObjectURL(f)}" alt="">`).join("");
  }
  const sid = e.target.dataset.scopeStatus;
  if (sid) {
    try {
      await load(await api(`/scope/${sid}`, "PATCH", { status: e.target.value }));
      toast("Status saved.");
    } catch (err) {
      toast(err.message);
    }
  }
});

main.addEventListener("input", (e) => {
  const tr = e.target.closest("#qrows tr");
  if (!tr) return;
  draftRows[tr.dataset.i][e.target.dataset.k] = e.target.value;
  const r = draftRows[tr.dataset.i];
  tr.querySelector("[data-amount]").textContent = inr(Math.round((Number(r.qty) || 0) * (Number(String(r.rate).replace(/[,₹\s]/g, "")) || 0)));
  $("qtotal").textContent = inr(draftTotal());
});

main.addEventListener("click", async (e) => {
  const el = e.target.closest("[data-act]");
  if (!el) return;
  const act = el.dataset.act;
  const draft = d.quotations.find((q) => q.status === "Draft");
  try {
    if (act === "new-quote") {
      draftRows = [{ section: "", description: "", qty: 1, unit: "", rate: "" }];
      return render();
    }
    if (act === "revise") {
      draftRows = d.quotations[d.quotations.length - 1].items.map((x) => ({ ...x }));
      return render();
    }
    if (act === "row-add") {
      draftRows.push({ section: draftRows[draftRows.length - 1]?.section || "", description: "", qty: 1, unit: "", rate: "" });
      $("qrows").innerHTML = quoteRowsHtml();
      return $("qrows").lastElementChild.querySelector("[data-k=description]").focus();
    }
    if (act === "row-del") {
      draftRows.splice(Number(el.closest("tr").dataset.i), 1);
      $("qrows").innerHTML = quoteRowsHtml();
      return ($("qtotal").textContent = inr(draftTotal()));
    }
    if (act === "draft-cancel") {
      draftRows = null;
      return render();
    }
    if (act === "draft-del" && confirm("Delete this draft? This can't be undone.")) {
      draftRows = null;
      await load(await api(`/quotations/${draft.id}`, "DELETE"));
      return toast("Draft deleted.");
    }
    if (act === "scope-cost") {
      const cost = main.querySelector(`[data-scope-cost="${el.dataset.id}"]`).value;
      await load(await api(`/scope/${el.dataset.id}`, "PATCH", { cost }));
      return toast("Cost saved.");
    }
    if (act === "scope-del" && confirm("Delete this item? This can't be undone.")) {
      await load(await api(`/scope/${el.dataset.id}`, "DELETE"));
      return toast("Item deleted.");
    }
    if (act === "update-del" && confirm("Delete this update and its photos? This can't be undone.")) {
      await api(`/updates/${el.dataset.id}`, "DELETE");
      await load();
      return toast("Update deleted.");
    }
  } catch (err) {
    toast(err.message);
  }
});

main.addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.target;
  const kind = form.dataset.form;
  const values = Object.fromEntries([...new FormData(form)].filter(([, v]) => typeof v === "string").map(([k, v]) => [k, v.trim()]));
  const buttons = form.querySelectorAll("button");
  buttons.forEach((b) => (b.disabled = true));
  try {
    if (kind === "overview") {
      await load(await api(`/projects/${id}`, "PATCH", { ...values, stage: Number(values.stage), progress: Number(values.progress) }));
      toast("Overview saved. The customer sees it now.");
    } else if (kind === "password") {
      await api(`/users/${d.user.id}/password`, "POST", values);
      form.reset();
      toast("Password reset. Share it with the customer.");
    } else if (kind === "quote") {
      const send = e.submitter?.dataset.send === "1";
      if (send && !confirm("Send this to the customer? Once sent, it can't be edited.")) return;
      const body = { ...values, items: draftRows, send };
      const next = draftRows && d.quotations.find((q) => q.status === "Draft")
        ? await api(`/quotations/${d.quotations.find((q) => q.status === "Draft").id}`, "PATCH", body)
        : await api(`/projects/${id}/quotations`, "POST", body);
      draftRows = send ? null : draftRows;
      await load(next);
      toast(send ? "Sent. The customer can review and approve it now." : "Draft saved.");
    } else if (kind === "scope") {
      await load(await api(`/projects/${id}/scope`, "POST", values));
      toast("Item added.");
    } else if (kind === "update") {
      const status = form.querySelector(".saved");
      const files = [...$("u-photos").files].slice(0, 8);
      status.textContent = files.length ? "Preparing photos…" : "Posting…";
      const photoIds = [];
      for (const [i, f] of files.entries()) {
        status.textContent = `Uploading photo ${i + 1} of ${files.length}…`;
        photoIds.push((await api(`/projects/${id}/photos`, "POST", { data: await shrink(f), caption: "" })).id);
      }
      status.textContent = "Posting…";
      await load(await api(`/projects/${id}/updates`, "POST", { ...values, stage: Number(values.stage), progress: Number(values.progress), photoIds }));
      toast("Update posted. The customer sees it now.");
    } else if (kind === "reply") {
      await load(await api(`/projects/${id}/comments`, "POST", values));
      toast("Reply sent.");
    }
  } catch (err) {
    toast(err.message);
    form.querySelector(".saved") && (form.querySelector(".saved").textContent = "");
  } finally {
    buttons.forEach((b) => (b.disabled = false));
  }
});

if (!id) main.innerHTML = '<p>Choose a customer from <a href="/admin/customers.html">the customers list</a>.</p>';
else load().catch(() => (main.innerHTML = '<p>This project didn\'t load. <a href="/admin/customers.html">Back to customers</a></p>'));
