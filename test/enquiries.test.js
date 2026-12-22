import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createApp } from "../server/app.js";
import { homedir } from "node:os";
import { openDb, resolvePath } from "../server/db.js";

const good = { name: "Asha Rao", phone: "+91 98200 00000", homeType: "2BHK", budget: "₹10 lacs", message: "Kitchen\nand mandir" };
const auth = { Authorization: "Basic " + Buffer.from("admin:test-pass").toString("base64") };
const mails = [];
let db, server, base;

before(async () => {
  db = openDb(":memory:");
  const app = createApp({ db, adminPassword: "test-pass", formLimit: 12, sendMail: async (id, e) => { mails.push({ id, e }); throw new Error("mail is down"); } });
  server = await new Promise((ok) => { const s = app.listen(0, () => ok(s)); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); db.close(); });

const send = (body) => fetch(`${base}/api/enquiries`, { method: "POST", headers: { "Content-Type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });

test("saves an enquiry, even when the email fails", async () => {
  const res = await send(good);
  assert.equal(res.status, 201);
  const [row] = db.list();
  assert.equal(row.name, "Asha Rao");
  assert.equal(row.budget, "₹10 lacs");
  assert.equal(row.message, "Kitchen\nand mandir");
  assert.equal(row.status, "New");
  assert.equal(mails.length, 1);
});

test("explains what is wrong with a bad enquiry and saves nothing", async () => {
  const n = db.list().length;
  const res = await send({ name: "", phone: "123", email: "nope" });
  assert.equal(res.status, 422);
  assert.deepEqual(Object.keys((await res.json()).errors), ["name", "phone", "email"]);
  assert.equal((await send("{broken")).status, 400);
  assert.equal((await send({ ...good, name: { a: 1 } })).status, 422);
  assert.equal(db.list().length, n);
});

test("drops bot enquiries quietly", async () => {
  const n = db.list().length;
  assert.equal((await send({ ...good, website: "http://spam.example" })).status, 201);
  assert.equal(db.list().length, n);
});

test("keeps the inbox private", async () => {
  for (const path of ["/admin", "/admin/", "/admin/admin.js", "/admin/api/enquiries", "/admin/enquiries.csv"]) {
    assert.equal((await fetch(base + path)).status, 401, path);
  }
  const wrong = { Authorization: "Basic " + Buffer.from("admin:wrong").toString("base64") };
  assert.equal((await fetch(`${base}/admin/`, { headers: wrong })).status, 401);
  assert.equal((await fetch(`${base}/admin/`, { headers: auth })).status, 200);
});

test("updates, exports and deletes", async () => {
  const id = db.list()[0].id;
  const url = `${base}/admin/api/enquiries/${id}`;
  const headers = { ...auth, "Content-Type": "application/json" };
  const patch = { method: "PATCH", body: JSON.stringify({ status: "Contacted" }) };
  assert.equal((await fetch(url, { ...patch, headers })).status, 403);
  assert.equal((await fetch(url, { ...patch, headers: { ...headers, "X-Everjoy-Admin": "1" } })).status, 200);
  assert.equal(db.list()[0].status, "Contacted");

  await send({ ...good, name: "=HYPERLINK(1)" });
  const csv = await (await fetch(`${base}/admin/enquiries.csv`, { headers: auth })).text();
  assert.match(csv, /"'=HYPERLINK\(1\)"/);
  assert.match(csv, /"\+91 98200 00000"/);

  assert.equal((await fetch(url, { method: "DELETE", headers: { ...auth, "X-Everjoy-Admin": "1" } })).status, 200);
  assert.ok(!db.list().some((r) => r.id === id));
});

test("the inbox is off without a password", async () => {
  const s = await new Promise((ok) => { const x = createApp({ db }).listen(0, () => ok(x)); });
  assert.equal((await fetch(`http://127.0.0.1:${s.address().port}/admin/`)).status, 503);
  s.close();
});

test("limits repeated enquiries", async () => {
  let last;
  for (let i = 0; i < 13; i++) last = await send(good);
  assert.equal(last.status, 429);
  assert.match((await last.json()).error, /15 minutes/);
});

test("puts ~/ paths in the home folder", () => {
  assert.equal(resolvePath("~/everjoy-data/everjoy.db"), `${homedir()}/everjoy-data/everjoy.db`);
  assert.equal(resolvePath("data/everjoy.db"), "data/everjoy.db");
});
