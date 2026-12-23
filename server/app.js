import { createHash, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import { STATUSES } from "./db.js";
import { createPortal } from "./portal.js";
import { openStore } from "./store.js";
import { createTeam } from "./team.js";
import { validateEnquiry } from "./validate.js";

const dir = (name) => fileURLToPath(new URL(`../${name}`, import.meta.url));
const hash = (s) => createHash("sha256").update(s).digest();

// Hosts cache stylesheets and scripts for days. Each start of the server gets a new version tag,
// added to every stylesheet and script link, so visitors get the new files right after an update.
const BUILD = Date.now().toString(36);
const pages = new Map();
function page(name) {
  if (!pages.has(name)) {
    const html = readFileSync(dir(name), "utf8").replace(/((?:href|src)="[^"?#]+\.(?:css|js))"/g, `$1?v=${BUILD}"`);
    pages.set(name, html);
  }
  return pages.get(name);
}
const sendPage = (name, status = 200) => (_req, res) => res.status(status).type("html").set("Cache-Control", "no-cache").send(page(name));

export function createApp({ db, sendMail = null, notify = () => {}, adminUser = "admin", adminPassword = "", trustProxy = 0, formLimit = 8, uploadsDir }) {
  const app = express();
  const store = openStore(db.sql);
  const uploads = uploadsDir || (db.file === ":memory:" ? join(tmpdir(), "everjoy-uploads") : join(dirname(db.file), "uploads"));
  app.set("trust proxy", trustProxy);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          styleSrc: ["'self'"],
          fontSrc: ["'self'"],
          imgSrc: ["'self'", "data:", "blob:"],
          // Site cameras and Google Maps are shown in frames.
          frameSrc: ["'self'", "https:"],
          upgradeInsecureRequests: null,
        },
      },
    }),
  );

  app.get("/api/health", (_req, res) => res.json({ ok: true }));

  // Contact form
  const formLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: formLimit,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many enquiries from this connection. Wait 15 minutes, or WhatsApp us on +91 8169779063." },
  });
  app.post("/api/enquiries", formLimiter, express.json({ limit: "20kb" }), (req, res) => {
    // Real visitors never see the "website" box. If it is filled in, a bot did it.
    if (req.body?.website) return res.status(201).json({ ok: true });
    const { value, errors } = validateEnquiry(req.body);
    if (errors) return res.status(422).json({ errors });
    const id = db.add(value);
    res.status(201).json({ ok: true });
    // The enquiry is already saved, so a mail failure never loses it.
    if (sendMail) sendMail(id, value).catch((err) => console.error(`Enquiry ${id} saved, but the email failed:`, err.message));
  });

  // Enquiries inbox, behind a password
  const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, skipSuccessfulRequests: true, legacyHeaders: false });
  const requireAdmin = (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (!adminPassword) return res.status(503).send("The enquiries inbox is off. Set ADMIN_PASSWORD and restart the site.");
    const [scheme, encoded = ""] = (req.headers.authorization || "").split(" ");
    const given = scheme === "Basic" ? Buffer.from(encoded, "base64").toString() : "";
    if (timingSafeEqual(hash(given), hash(`${adminUser}:${adminPassword}`))) return next();
    res.set("WWW-Authenticate", 'Basic realm="Everjoy Spaces enquiries", charset="UTF-8"').status(401).send("Sign in to see enquiries.");
  };
  // Changes must come from the inbox page itself, not from another site.
  const sameSite = (req, res, next) =>
    req.get("X-Everjoy-Admin") === "1" ? next() : res.status(403).json({ error: "Open the inbox to make changes." });

  const admin = express.Router();
  admin.use(loginLimiter, requireAdmin);
  admin.get("/api/enquiries", (_req, res) => res.json({ statuses: STATUSES, enquiries: db.list() }));
  admin.patch("/api/enquiries/:id", sameSite, express.json(), (req, res) => {
    if (!STATUSES.includes(req.body?.status)) return res.status(422).json({ error: "Unknown status." });
    if (!db.setStatus(Number(req.params.id), req.body.status)) return res.status(404).json({ error: "Enquiry not found." });
    res.json({ ok: true });
  });
  admin.delete("/api/enquiries/:id", sameSite, (req, res) => {
    if (!db.remove(Number(req.params.id))) return res.status(404).json({ error: "Enquiry not found." });
    res.json({ ok: true });
  });
  admin.get("/enquiries.csv", (_req, res) => {
    const cols = ["id", "created_at", "status", "name", "phone", "email", "home_type", "location", "budget", "message"];
    const cell = (v) => {
      let s = String(v);
      // Stop spreadsheets from running text as a formula. Phone numbers such as +91 ... stay as they are.
      if (/^[=+\-@\t\r]/.test(s) && !/^\+[\d\s().-]+$/.test(s)) s = `'${s}`;
      return `"${s.replaceAll('"', '""')}"`;
    };
    const rows = db.list().map((e) => cols.map((c) => cell(e[c])).join(","));
    res.type("text/csv").attachment("everjoy-enquiries.csv").send(`﻿${[cols.join(","), ...rows].join("\r\n")}`);
  });
  admin.use(createTeam({ store, uploadsDir: uploads }));
  for (const name of ["index", "customers", "project"]) admin.get(name === "index" ? ["/", "/index.html"] : `/${name}.html`, sendPage(`admin/${name}.html`));
  admin.use(express.static(dir("admin"), { index: false }));
  app.use("/admin", admin);

  // Customer accounts
  app.use(createPortal({ store, notify, uploadsDir: uploads }));
  app.get(["/", "/index.html"], sendPage("public/index.html"));
  for (const name of ["signup", "login", "portal"]) app.get([`/${name}`, `/${name}.html`], sendPage(`public/${name}.html`));

  app.use("/fonts", express.static(dir("public/fonts"), { maxAge: "1y", immutable: true }));
  app.use("/img", express.static(dir("public/img"), { maxAge: "7d" }));
  app.use(express.static(dir("public"), { index: false }));

  app.use("/api", (_req, res) => res.status(404).json({ error: "Not found." }));
  app.use(sendPage("public/404.html", 404));
  app.use((err, _req, res, _next) => {
    const status = err.status >= 400 && err.status < 500 ? err.status : 500;
    if (status === 500) console.error(err);
    res.status(status).json({ error: status === 500 ? "That didn't work because of a problem on our side. Try again, or WhatsApp us on +91 8169779063." : "That request could not be read." });
  });
  return app;
}
