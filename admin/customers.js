const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const day = (iso) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
let rows = [];
let stages = [];

function render() {
  const q = $("search").value.trim().toLowerCase();
  const f = $("filter").value;
  const i = $("interest").value;
  const shown = rows.filter((p) => (!f || p.status === f) && (!i || p.interest === i) && (!q || [p.name, p.phone, p.email, p.building, p.area, p.city].join(" ").toLowerCase().includes(q)));
  $("list").innerHTML = shown
    .map((p) => {
      const flags = [
        p.last_comment_by === "customer" ? '<span class="chip wait">Waiting for your reply</span>' : "",
        p.open_requests ? `<span class="chip wait">${p.open_requests} extra work ${p.open_requests === 1 ? "request" : "requests"}</span>` : "",
      ].join(" ");
      return `<li class="item cust"><div><h2><a href="/admin/project.html?id=${p.id}">${esc(p.name)}</a></h2>
        <time datetime="${esc(p.created_at)}">Joined ${day(p.created_at)}</time>
        <div>${esc(p.phone)}</div><div>${esc(p.email)}</div></div>
        <div><span class="chip wait">${esc(p.interest)}</span> <strong>${esc([p.home_type, p.building || p.area, p.city].filter(Boolean).join(", ") || "No property details yet")}</strong>
        <p>${esc(stages[p.stage] || "")}, ${p.progress}% complete${p.budget ? `. Budget: ${esc(p.budget)}` : ""}</p><p>${flags}</p></div>
        <div><span class="chip">${esc(p.status)}</span><p><a class="btn btn-green" href="/admin/project.html?id=${p.id}">Open project</a></p></div></li>`;
    })
    .join("");
  $("note").textContent = !rows.length
    ? "No customers yet. They appear here when someone creates an account at /signup."
    : shown.length
      ? `${shown.length} shown`
      : "No customers match. Clear the search or choose another status.";
}

$("search").addEventListener("input", render);
$("filter").addEventListener("change", render);
$("interest").addEventListener("change", render);

try {
  const res = await fetch("/admin/api/projects");
  if (!res.ok) throw new Error();
  const body = await res.json();
  rows = body.projects;
  stages = body.stages;
  $("filter").insertAdjacentHTML("beforeend", body.statuses.map((s) => `<option>${esc(s)}</option>`).join(""));
  render();
} catch {
  $("note").textContent = "Customers did not load. Refresh the page to try again.";
}
