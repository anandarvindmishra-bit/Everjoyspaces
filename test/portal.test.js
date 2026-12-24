import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { createApp } from "../server/app.js";
import { openDb } from "../server/db.js";

const admin = { Authorization: "Basic " + Buffer.from("admin:test-pass").toString("base64"), "X-Everjoy-Admin": "1", "Content-Type": "application/json" };
let db, server, base;
const alerts = [];

before(async () => {
  db = openDb(":memory:");
  const app = createApp({ db, adminPassword: "test-pass", uploadsDir: mkdtempSync(join(tmpdir(), "ej-")), notify: (s) => alerts.push(s) });
  server = await new Promise((ok) => { const s = app.listen(0, () => ok(s)); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); db.close(); });

// A tiny browser: keeps the session cookie between calls.
function client() {
  let cookie = "";
  return async (path, { method = "GET", body, headers = {} } = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: { "Content-Type": "application/json", "X-Everjoy": "1", ...(cookie && { Cookie: cookie }), ...headers },
      body: body && JSON.stringify(body),
    });
    const set = res.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0];
    const text = await res.text();
    let json;
    try { json = JSON.parse(text); } catch { json = text; }
    return { status: res.status, body: json, cookie: set };
  };
}

const asha = { name: "Asha Rao", phone: "+91 98200 11111", email: "Asha@Example.com", password: "kitchen-2026", location: "Thane", interest: "Commercial" };
let a; // Asha's browser
let projectId;

test("signs up, then rejects a duplicate and weak input", async () => {
  a = client();
  const r = await a("/api/auth/signup", { method: "POST", body: asha });
  assert.equal(r.status, 201);
  assert.match(r.cookie, /everjoy_session=.+HttpOnly/i);
  assert.match(r.cookie, /SameSite=Lax/i);
  assert.ok(alerts.some((s) => s === "New sign-up: Asha Rao, Commercial"));

  const dup = await client()("/api/auth/signup", { method: "POST", body: { ...asha, email: "asha@example.com" } });
  assert.equal(dup.status, 409);
  assert.ok(dup.body.errors.email && dup.body.errors.phone);

  const bad = await client()("/api/auth/signup", { method: "POST", body: { name: "", phone: "12", email: "x", password: "short", interest: "Hotel" } });
  assert.deepEqual(Object.keys(bad.body.errors).sort(), ["email", "interest", "location", "name", "password", "phone"]);

  const forged = await client()("/api/auth/signup", { method: "POST", body: { ...asha, email: "b@example.com", phone: "9820099999" }, headers: { "X-Everjoy": "" } });
  assert.equal(forged.status, 403);
});

test("shows only the signed-in customer's project", async () => {
  const r = await a("/api/portal");
  assert.equal(r.status, 200);
  assert.equal(r.body.user.email, "asha@example.com");
  assert.equal(r.body.project.interest, "Commercial");
  assert.equal(r.body.project.area, "Thane");
  assert.equal(r.body.stages.length, 8);
  projectId = r.body.project.id;
  assert.equal((await client()("/api/portal")).status, 401);
});

test("signs in by email or phone, and out", async () => {
  const b = client();
  assert.equal((await b("/api/auth/login", { method: "POST", body: { login: "asha@example.com", password: "wrong-one" } })).status, 401);
  assert.equal((await b("/api/auth/login", { method: "POST", body: { login: "98200 11111", password: asha.password } })).status, 200);
  assert.equal((await b("/api/portal")).status, 200);
  assert.equal((await b("/api/auth/logout", { method: "POST" })).status, 200);
  assert.equal((await b("/api/portal")).status, 401);
});

test("saves flat details, address and location", async () => {
  let r = await a("/api/portal/project/flat", { method: "PATCH", body: { interest: "Residential", home_type: "3BHK", carpet_area: "1050", possession: "Ready to move in", move_in: "2027-04-01", requirements: "Open kitchen\nStudy" } });
  assert.equal(r.status, 200);
  assert.equal(r.body.project.home_type, "3BHK");
  assert.equal(r.body.project.interest, "Residential");
  assert.equal(r.body.project.requirements, "Open kitchen\nStudy");
  r = await a("/api/portal/project/address", { method: "PATCH", body: { building: "Lodha Amara", city: "Thane", pincode: "4006" } });
  assert.equal(r.status, 422);
  r = await a("/api/portal/project/address", { method: "PATCH", body: { building: "Lodha Amara", city: "Thane", pincode: "400607" } });
  assert.equal(r.body.project.pincode, "400607");
  r = await a("/api/portal/project/location", { method: "PATCH", body: { lat: 19.2, lng: 72.97, map_link: "javascript:alert(1)" } });
  assert.equal(r.status, 422);
  r = await a("/api/portal/project/location", { method: "PATCH", body: { lat: 19.2, lng: 72.97, map_link: "" } });
  assert.equal(r.body.project.lat, 19.2);
  r = await a("/api/portal/project/team", { method: "PATCH", body: { progress: 100 } });
  assert.equal(r.status, 404);
});

test("team sends a quotation and a revision; customer approves", async () => {
  const lines = [{ section: "Kitchen", description: "Modular kitchen", qty: 1, unit: "set", rate: "2,40,000" }, { section: "Bedroom", description: "Wardrobe", qty: 2, unit: "nos", rate: 85000 }];
  let r = await fetch(`${base}/admin/api/projects/${projectId}/quotations`, { method: "POST", headers: admin, body: JSON.stringify({ items: lines, notes: "Hettich fittings" }) });
  assert.equal(r.status, 200);
  let q = (await r.json()).quotations[0];
  assert.equal(q.total, 410000);
  assert.equal(q.status, "Draft");
  assert.equal((await a("/api/portal")).body.quotations.length, 0, "customer can't see drafts");

  r = await fetch(`${base}/admin/api/quotations/${q.id}`, { method: "PATCH", headers: admin, body: JSON.stringify({ items: lines, notes: "Hettich fittings", send: true }) });
  assert.equal((await r.json()).quotations[0].status, "Sent");
  assert.equal((await a(`/api/portal/quotations/${q.id}/approve`, { method: "POST" })).status, 200);
  assert.equal((await a(`/api/portal/quotations/${q.id}/approve`, { method: "POST" })).status, 409);

  r = await fetch(`${base}/admin/api/projects/${projectId}/quotations`, { method: "POST", headers: admin, body: JSON.stringify({ items: [...lines, { section: "Hall", description: "TV unit", qty: 1, rate: 45000 }], reason: "Added TV unit", send: true }) });
  const qs = (await r.json()).quotations;
  assert.equal(qs[1].version, 2);
  assert.equal(qs[1].total, 455000);
  const portal = (await a("/api/portal")).body;
  assert.equal(portal.quotations.length, 2);
  assert.equal(portal.quotations[0].status, "Approved");

  // Another customer can't approve Asha's revision.
  const b = client();
  await b("/api/auth/signup", { method: "POST", body: { ...asha, email: "ravi@example.com", phone: "9820022222", name: "Ravi" } });
  assert.equal((await b(`/api/portal/quotations/${qs[1].id}/approve`, { method: "POST" })).status, 409);
});

test("extra work: customer asks, team prices, customer approves", async () => {
  assert.equal((await a("/api/portal/scope", { method: "POST", body: { title: "Study table", room: "Bedroom 2" } })).status, 201);
  let item = (await a("/api/portal")).body.scope.find((s) => s.title === "Study table");
  assert.equal(item.status, "Requested");
  assert.equal((await a(`/api/portal/scope/${item.id}/decision`, { method: "POST", body: { decision: "Approved" } })).status, 409, "can't approve before it's priced");
  await fetch(`${base}/admin/api/scope/${item.id}`, { method: "PATCH", headers: admin, body: JSON.stringify({ cost: "18,500", status: "Quoted" }) });
  assert.equal((await a(`/api/portal/scope/${item.id}/decision`, { method: "POST", body: { decision: "Approved" } })).status, 200);
  item = (await a("/api/portal")).body.scope.find((s) => s.id === item.id);
  assert.equal(item.status, "Approved");
  assert.equal(item.cost, 18500);
});

test("updates with photos; photos are private", async () => {
  const png = "data:image/png;base64," + Buffer.from("89504e470d0a1a0a0000000d49484452", "hex").toString("base64");
  let r = await fetch(`${base}/admin/api/projects/${projectId}/photos`, { method: "POST", headers: admin, body: JSON.stringify({ data: png, caption: "Hall" }) });
  assert.equal(r.status, 201);
  const { id: photoId } = await r.json();
  r = await fetch(`${base}/admin/api/projects/${projectId}/photos`, { method: "POST", headers: admin, body: JSON.stringify({ data: "data:image/png;base64,AAAA" }) });
  assert.equal(r.status, 422);
  r = await fetch(`${base}/admin/api/projects/${projectId}/updates`, { method: "POST", headers: admin, body: JSON.stringify({ title: "Civil work started", body: "Walls marked", stage: 2, progress: 20, photoIds: [photoId] }) });
  assert.equal(r.status, 200);

  const portal = (await a("/api/portal")).body;
  assert.equal(portal.project.progress, 20);
  assert.equal(portal.project.stage, 2);
  const photo = portal.updates[0].photos[0];
  assert.equal(photo.caption, "Hall");
  assert.equal((await a(`/files/${photo.id}`)).status, 200);
  assert.equal((await client()(`/files/${photo.id}`)).status, 404);
  assert.equal((await fetch(`${base}/admin/files/${photo.id}`, { headers: admin })).status, 200);
  assert.equal((await fetch(`${base}/admin/files/${photo.id}`)).status, 401);
});

test("comments and instructions both ways; camera link", async () => {
  let r = await a("/api/portal/comments", { method: "POST", body: { kind: "instruction", body: "Keep the balcony door" } });
  assert.equal(r.status, 201);
  assert.equal(r.body.comments[0].kind, "instruction");
  assert.ok(alerts.some((s) => s === "Instruction from Asha Rao"));
  await fetch(`${base}/admin/api/projects/${projectId}/comments`, { method: "POST", headers: admin, body: JSON.stringify({ body: "Noted" }) });
  r = await fetch(`${base}/admin/api/projects/${projectId}`, { method: "PATCH", headers: admin, body: JSON.stringify({ camera_url: "http://insecure.example" }) });
  assert.equal(r.status, 422);
  await fetch(`${base}/admin/api/projects/${projectId}`, { method: "PATCH", headers: admin, body: JSON.stringify({ camera_url: "https://www.youtube.com/watch?v=abc123", status: "In progress" }) });
  const p = (await a("/api/portal")).body;
  assert.equal(p.comments.at(-1).author, "team");
  assert.equal(p.project.camera_url, "https://www.youtube.com/watch?v=abc123");
  assert.equal(p.project.status, "In progress");
});

test("team resets a password; old sessions end", async () => {
  const user = (await a("/api/portal")).body.user;
  const r = await fetch(`${base}/admin/api/users/${user.id}/password`, { method: "POST", headers: admin, body: JSON.stringify({ password: "new-password-1" }) });
  assert.equal(r.status, 200);
  assert.equal((await a("/api/portal")).status, 401);
  const b = client();
  assert.equal((await b("/api/auth/login", { method: "POST", body: { login: "asha@example.com", password: "new-password-1" } })).status, 200);
  const list = await (await fetch(`${base}/admin/api/projects`, { headers: admin })).json();
  assert.equal(list.projects.length, 2);
});

test("pages are served", async () => {
  for (const page of ["/signup", "/login", "/portal"]) {
    const res = await fetch(base + page);
    assert.equal(res.status, 200, page);
    assert.match(res.headers.get("content-security-policy"), /frame-src 'self' https:/);
    assert.match(await res.text(), /portal\.css\?v=\w+"|site\.css\?v=\w+"/);
  }
});

test("home and 404 pages carry versioned files", async () => {
  const home = await fetch(base + "/");
  assert.equal(home.status, 200);
  assert.match(await home.text(), /href="css\/site\.css\?v=\w+"[\s\S]*src="js\/site\.js\?v=\w+"/);
  const missing = await fetch(base + "/nope");
  assert.equal(missing.status, 404);
  assert.match(await missing.text(), /site\.css\?v=/);
  assert.equal((await fetch(base + "/css/site.css?v=abc")).status, 200);
});

test("older databases get the new interest column", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const { openStore } = await import("../server/store.js");
  const old = new DatabaseSync(":memory:");
  old.exec("CREATE TABLE users (id INTEGER PRIMARY KEY); CREATE TABLE projects (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL UNIQUE)");
  old.exec("INSERT INTO users VALUES (1); INSERT INTO projects (user_id) VALUES (1)");
  openStore(old);
  assert.equal(old.prepare("SELECT interest FROM projects").get().interest, "Residential");
});
