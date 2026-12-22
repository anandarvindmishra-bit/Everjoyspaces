const $ = (id) => document.getElementById(id);
let rows = [];
let statuses = [];

const el = (tag, props = {}, ...kids) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids.filter(Boolean));
  return node;
};
const when = (iso) => new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

// wa.me needs the country code. A bare 10-digit number is treated as Indian.
const waNumber = (phone) => {
  const d = phone.replace(/\D/g, "").replace(/^0+/, "");
  return d.length === 10 ? "91" + d : d;
};

async function change(id, options) {
  const res = await fetch(`/admin/api/enquiries/${id}`, {
    ...options,
    headers: { "Content-Type": "application/json", "X-Everjoy-Admin": "1" },
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "The change was not saved.");
}

function item(e) {
  const status = el("select", { ariaLabel: `Status for ${e.name}` }, ...statuses.map((s) => el("option", { value: s, textContent: s, selected: s === e.status })));
  status.addEventListener("change", async () => {
    try {
      await change(e.id, { method: "PATCH", body: JSON.stringify({ status: status.value }) });
      e.status = status.value;
      render();
    } catch (err) {
      status.value = e.status;
      $("note").textContent = `${err.message} Try again.`;
    }
  });
  const del = el("button", { type: "button", className: "del", textContent: "Delete" });
  del.addEventListener("click", async () => {
    if (!confirm(`Delete the enquiry from ${e.name}? This cannot be undone.`)) return;
    try {
      await change(e.id, { method: "DELETE" });
      rows = rows.filter((r) => r !== e);
      render();
    } catch (err) {
      $("note").textContent = `${err.message} Try again.`;
    }
  });
  const facts = [e.home_type, e.location, e.budget && `Budget: ${e.budget}`].filter(Boolean).join(", ");
  return el("li", { className: "item" },
    el("div", {},
      el("h2", { textContent: e.name }),
      el("time", { dateTime: e.created_at, textContent: when(e.created_at) }),
      el("div", {}, el("a", { href: `tel:${e.phone.replace(/[^\d+]/g, "")}`, textContent: e.phone })),
      el("div", {}, el("a", { href: `https://wa.me/${waNumber(e.phone)}`, rel: "noopener", target: "_blank", textContent: "Reply on WhatsApp" })),
      e.email && el("div", {}, el("a", { href: `mailto:${e.email}`, textContent: e.email }))),
    el("div", {}, el("strong", { textContent: facts }), el("p", { className: "msg", textContent: e.message || "No message." })),
    el("div", {}, status, del));
}

function render() {
  const q = $("search").value.trim().toLowerCase();
  const f = $("filter").value;
  const shown = rows.filter((e) => (!f || e.status === f) && (!q || [e.name, e.phone, e.email, e.location, e.message].join(" ").toLowerCase().includes(q)));
  $("list").replaceChildren(...shown.map(item));
  const fresh = rows.filter((e) => e.status === "New").length;
  $("note").textContent = !rows.length
    ? "No enquiries yet. They appear here as soon as someone sends the contact form."
    : shown.length ? `${shown.length} shown, ${fresh} new` : "No enquiries match. Clear the search or choose another status.";
}

$("search").addEventListener("input", render);
$("filter").addEventListener("change", render);

try {
  const res = await fetch("/admin/api/enquiries");
  if (!res.ok) throw new Error();
  ({ statuses, enquiries: rows } = await res.json());
  $("filter").append(...statuses.map((s) => el("option", { value: s, textContent: s })));
  render();
} catch {
  $("note").textContent = "Enquiries did not load. Refresh the page to try again.";
}
