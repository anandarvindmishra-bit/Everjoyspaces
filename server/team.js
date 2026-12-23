// Team tools for customer projects. Mounted inside the password-protected /admin.
import { mkdirSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import express from "express";
import { hashPassword } from "./auth.js";
import { clean, rules } from "./fields.js";
import { bundle } from "./portal.js";
import { EXTRA_STATUSES, newId, PROJECT_STATUSES, SCOPE_STATUSES, STAGES } from "./store.js";

const MAX_PHOTOS = 8;
const IMAGE_TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

function cleanItems(list) {
  if (!Array.isArray(list) || list.length > 300) return { error: "Add between 1 and 300 lines." };
  const items = [];
  for (const [i, raw] of list.entries()) {
    const { value, errors } = clean(raw, {
      section: rules.text(80),
      description: rules.text(300),
      qty: rules.number(0, 1e6, "quantity"),
      unit: rules.text(20),
      rate: rules.money(),
    });
    if (errors) return { error: `Line ${i + 1}: check the quantity and rate.` };
    if (!value.description && value.rate == null) continue;
    if (!value.description) return { error: `Line ${i + 1}: add a description.` };
    const qty = value.qty ?? 1;
    const rate = value.rate ?? 0;
    items.push({ ...value, qty, rate, amount: Math.round(qty * rate) });
  }
  if (!items.length) return { error: "Add at least one line with a description." };
  return { items, total: items.reduce((s, x) => s + x.amount, 0) };
}

function savePhoto(uploadsDir, dataUrl) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ""));
  if (!m) return null;
  const buf = Buffer.from(m[2], "base64");
  const magic = { jpg: [0xff, 0xd8, 0xff], png: [0x89, 0x50, 0x4e, 0x47], webp: [0x52, 0x49, 0x46, 0x46] }[IMAGE_TYPES[m[1]]];
  if (buf.length > 5e6 || !magic.every((b, i) => buf[i] === b)) return null;
  const id = newId();
  const file = `${id}.${IMAGE_TYPES[m[1]]}`;
  writeFileSync(join(uploadsDir, file), buf);
  return { id, file };
}

export function createTeam({ store, uploadsDir }) {
  mkdirSync(uploadsDir, { recursive: true });
  const r = express.Router();
  const json = express.json({ limit: "200kb" });
  const sameSite = (req, res, next) =>
    req.get("X-Everjoy-Admin") === "1" ? next() : res.status(403).json({ error: "Open the inbox to make changes." });
  const projectOr404 = (req, res, next) => {
    req.project = store.project(Number(req.params.id));
    return req.project ? next() : res.status(404).json({ error: "Project not found." });
  };
  const sendBundle = (res, project) => res.json({ user: store.getUser(project.user_id), ...bundle(store, store.project(project.id), { team: true }) });

  r.get("/api/projects", (_req, res) => res.json({ stages: STAGES, statuses: PROJECT_STATUSES, projects: store.listProjects() }));
  r.get("/api/projects/:id", projectOr404, (req, res) => sendBundle(res, req.project));

  r.patch("/api/projects/:id", sameSite, projectOr404, json, (req, res) => {
    const { value, errors } = clean(
      req.body,
      {
        status: rules.oneOf(PROJECT_STATUSES, req.project.status),
        stage: rules.int(0, STAGES.length - 1, "Choose a stage."),
        progress: rules.int(0, 100, "Progress must be 0 to 100."),
        camera_url: rules.https("Paste the camera's full https:// link."),
        camera_note: rules.text(200),
      },
      { partial: true },
    );
    if (errors) return res.status(422).json({ errors });
    store.updateProject(req.project.id, value);
    sendBundle(res, req.project);
  });

  r.post("/api/users/:id/password", sameSite, json, async (req, res) => {
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (password.length < 8 || password.length > 200) return res.status(422).json({ error: "Use at least 8 characters." });
    if (!store.setPassword(Number(req.params.id), await hashPassword(password))) return res.status(404).json({ error: "Customer not found." });
    res.json({ ok: true });
  });

  // Quotations
  const quoteBody = (body) => {
    const { items, total, error } = cleanItems(body?.items);
    if (error) return { error };
    const { value } = clean(body, { notes: rules.long(3000), reason: rules.long(1000) });
    return { data: { ...value, items, total } };
  };
  r.post("/api/projects/:id/quotations", sameSite, projectOr404, json, (req, res) => {
    const { data, error } = quoteBody(req.body);
    if (error) return res.status(422).json({ error });
    const id = store.addQuotation(req.project.id, data);
    if (req.body.send) store.sendQuotation(id);
    sendBundle(res, req.project);
  });
  r.patch("/api/quotations/:qid", sameSite, json, (req, res) => {
    const q = store.quotation(Number(req.params.qid));
    if (!q) return res.status(404).json({ error: "Quotation not found." });
    const { data, error } = quoteBody(req.body);
    if (error) return res.status(422).json({ error });
    if (!store.editQuotation(q.id, data)) return res.status(409).json({ error: "Sent quotations can't be changed. Start a revision instead." });
    if (req.body.send) store.sendQuotation(q.id);
    sendBundle(res, store.project(q.project_id));
  });
  r.delete("/api/quotations/:qid", sameSite, (req, res) => {
    const q = store.quotation(Number(req.params.qid));
    if (!q || !store.deleteDraft(q.id)) return res.status(409).json({ error: "Only drafts can be deleted." });
    sendBundle(res, store.project(q.project_id));
  });

  // Scope and additional scope
  const scopeRules = (kind) => ({
    room: rules.text(80),
    title: rules.text(160),
    details: rules.long(2000),
    cost: rules.money(),
    status: rules.oneOf(kind === "additional" ? EXTRA_STATUSES : SCOPE_STATUSES, kind === "additional" ? "Quoted" : "Planned"),
  });
  r.post("/api/projects/:id/scope", sameSite, projectOr404, json, (req, res) => {
    const kind = req.body?.kind === "additional" ? "additional" : "scope";
    const { value, errors } = clean(req.body, scopeRules(kind));
    if (errors) return res.status(422).json({ errors });
    if (value.title.length < 2) return res.status(422).json({ errors: { title: "Add a title." } });
    store.addScope(req.project.id, { ...value, kind });
    sendBundle(res, req.project);
  });
  r.patch("/api/scope/:sid", sameSite, json, (req, res) => {
    const item = store.scopeItem(Number(req.params.sid));
    if (!item) return res.status(404).json({ error: "Item not found." });
    const { value, errors } = clean(req.body, scopeRules(item.kind), { partial: true });
    if (errors) return res.status(422).json({ errors });
    store.editScope(item.id, value);
    sendBundle(res, store.project(item.project_id));
  });
  r.delete("/api/scope/:sid", sameSite, (req, res) => {
    const item = store.scopeItem(Number(req.params.sid));
    if (!item || !store.removeScope(item.id)) return res.status(404).json({ error: "Item not found." });
    sendBundle(res, store.project(item.project_id));
  });

  // Progress updates with site photos. Each photo is uploaded on its own, so no request gets too big.
  r.post("/api/projects/:id/photos", sameSite, projectOr404, express.json({ limit: "8mb" }), (req, res) => {
    const saved = savePhoto(uploadsDir, req.body?.data);
    if (!saved) return res.status(422).json({ error: "This photo couldn't be read. Use a JPEG, PNG or WebP photo under 5 MB." });
    store.addPhoto(req.project.id, { ...saved, caption: rules.text(160)(req.body.caption).value });
    res.status(201).json({ id: saved.id });
  });
  r.post("/api/projects/:id/updates", sameSite, projectOr404, json, (req, res) => {
    const { value, errors } = clean(req.body, {
      title: rules.text(160),
      body: rules.long(4000),
      stage: rules.int(0, STAGES.length - 1, "Choose a stage."),
      progress: rules.int(0, 100, "Progress must be 0 to 100."),
    });
    if (errors) return res.status(422).json({ errors });
    if (value.title.length < 2) return res.status(422).json({ errors: { title: "Add a short title." } });
    const photoIds = Array.isArray(req.body.photoIds) ? req.body.photoIds.filter((x) => typeof x === "string").slice(0, MAX_PHOTOS) : [];
    store.addUpdate(req.project.id, value, photoIds);
    sendBundle(res, req.project);
  });
  r.delete("/api/updates/:uid", sameSite, (req, res) => {
    const u = Number(req.params.uid);
    const files = store.removeUpdate(u);
    if (!files) return res.status(404).json({ error: "Update not found." });
    for (const f of files) {
      try {
        unlinkSync(join(uploadsDir, f));
      } catch {}
    }
    res.json({ ok: true });
  });

  r.post("/api/projects/:id/comments", sameSite, projectOr404, json, (req, res) => {
    const { value } = clean(req.body, { body: rules.long(3000) });
    if (!value.body) return res.status(422).json({ error: "Write your reply first." });
    store.addComment(req.project.id, { author: "team", author_name: "Everjoy Spaces", kind: "comment", body: value.body });
    sendBundle(res, req.project);
  });

  r.get("/files/:pid", (req, res) => {
    const photo = store.photo(req.params.pid);
    if (!photo) return res.status(404).send("Not found");
    res.set("Cache-Control", "private, max-age=86400");
    res.sendFile(join(uploadsDir, photo.file));
  });

  return r;
}
