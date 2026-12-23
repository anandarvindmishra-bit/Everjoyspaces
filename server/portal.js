// Customer accounts: sign up, sign in, and the project page.
import { join } from "node:path";
import express from "express";
import { rateLimit } from "express-rate-limit";
import { checkPassword, DUMMY_HASH, endSession, fromOurPages, hashPassword, sessionUserId, startSession } from "./auth.js";
import { clean, HOME_TYPES, projectRules, rules } from "./fields.js";
import { EXTRA_STATUSES, PROJECT_STATUSES, SCOPE_STATUSES, STAGES } from "./store.js";

const signupRules = {
  name: rules.text(100),
  email: rules.text(200),
  phone: rules.text(20),
  password: (v) => ({ value: typeof v === "string" ? v : "" }),
  home_type: rules.oneOf(HOME_TYPES, "Other"),
  area: rules.text(120),
  budget: rules.text(60),
  requirements: rules.long(4000),
};

export function checkSignup(body) {
  const { value } = clean(body, signupRules);
  value.email = value.email.toLowerCase();
  const errors = {};
  if (value.name.length < 2) errors.name = "Enter your name.";
  const digits = value.phone.replace(/\D/g, "");
  if (!/^[+\d][\d\s().-]*$/.test(value.phone) || digits.length < 10 || digits.length > 15) errors.phone = "Enter a full phone number, with at least 10 digits.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email)) errors.email = "Enter your email address, like name@example.com.";
  if (value.password.length < 8) errors.password = "Use at least 8 characters.";
  else if (value.password.length > 200) errors.password = "Use 200 characters or fewer.";
  return Object.keys(errors).length ? { errors } : { value };
}

export function bundle(store, project, { team = false } = {}) {
  return {
    stages: STAGES,
    statuses: { project: PROJECT_STATUSES, scope: SCOPE_STATUSES, extra: EXTRA_STATUSES },
    project,
    quotations: store.quotations(project.id, team),
    scope: store.scope(project.id),
    updates: store.updates(project.id),
    comments: store.comments(project.id),
  };
}

export function createPortal({ store, notify = () => {}, uploadsDir }) {
  const router = express.Router();
  const json = express.json({ limit: "40kb" });
  const signupLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 10, legacyHeaders: false, message: { error: "Too many sign-ups from this connection. Try again in an hour." } });
  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    skipSuccessfulRequests: true,
    legacyHeaders: false,
    message: { error: "Too many attempts. Wait 15 minutes, or WhatsApp us on +91 8169779063 to reset your password." },
  });

  router.post("/api/auth/signup", signupLimiter, fromOurPages, json, async (req, res) => {
    const { value, errors } = checkSignup(req.body);
    if (errors) return res.status(422).json({ errors });
    const taken = {};
    if (store.emailTaken(value.email)) taken.email = "An account already uses this email. Sign in instead.";
    if (store.phoneTaken(value.phone)) taken.phone = "An account already uses this phone number. Sign in instead.";
    if (Object.keys(taken).length) return res.status(409).json({ errors: taken });
    const passwordHash = await hashPassword(value.password);
    let userId;
    try {
      userId = store.createAccount(
        { name: value.name, email: value.email, phone: value.phone, passwordHash },
        { home_type: value.home_type, area: value.area, budget: value.budget, requirements: value.requirements },
      );
    } catch (err) {
      if (/UNIQUE/.test(err.message)) return res.status(409).json({ error: "An account already uses this email or phone number. Sign in instead." });
      throw err;
    }
    startSession(store, req, res, userId);
    res.status(201).json({ ok: true });
    notify(`New account: ${value.name}, ${value.home_type}`, [
      `Name: ${value.name}`, `Phone: ${value.phone}`, `Email: ${value.email}`, `Home: ${value.home_type}`,
      `Area: ${value.area || "not given"}`, `Budget: ${value.budget || "not given"}`, "", value.requirements || "No requirements yet.",
    ]);
  });

  router.post("/api/auth/login", loginLimiter, fromOurPages, json, async (req, res) => {
    const login = typeof req.body?.login === "string" ? req.body.login : "";
    const password = typeof req.body?.password === "string" ? req.body.password.slice(0, 200) : "";
    const user = login ? store.findLogin(login) : undefined;
    const ok = await checkPassword(password, user?.password_hash || DUMMY_HASH);
    if (!user || !ok) return res.status(401).json({ error: "That email or phone number and password don't match. Check them and try again." });
    startSession(store, req, res, user.id);
    res.json({ ok: true });
  });

  router.post("/api/auth/logout", fromOurPages, (req, res) => {
    endSession(store, req, res);
    res.json({ ok: true });
  });

  // Everything below needs a signed-in customer.
  const signedIn = (req, res, next) => {
    res.set("Cache-Control", "no-store");
    const userId = sessionUserId(store, req);
    const project = userId && store.projectFor(userId);
    if (!project) return res.status(401).json({ error: "Sign in to see your project." });
    req.user = store.getUser(userId);
    req.project = project;
    next();
  };

  router.get("/api/portal", signedIn, (req, res) => res.json({ user: req.user, ...bundle(store, req.project) }));

  router.patch("/api/portal/project/:section", signedIn, fromOurPages, json, (req, res) => {
    const spec = projectRules[req.params.section];
    if (!spec) return res.status(404).json({ error: "Not found." });
    const { value, errors } = clean(req.body, spec);
    if (errors) return res.status(422).json({ errors });
    store.updateProject(req.project.id, value);
    res.json({ project: store.project(req.project.id) });
  });

  router.post("/api/portal/quotations/:id/approve", signedIn, fromOurPages, (req, res) => {
    const q = store.quotation(Number(req.params.id));
    if (!store.approveQuotation(q?.id, req.project.id)) return res.status(409).json({ error: "This quotation can't be approved. Refresh the page to see its latest status." });
    res.json({ ok: true });
    notify(`${req.user.name} approved ${q.version === 1 ? "the quotation" : `revision ${q.version - 1}`}`, [`Total: ₹${q.total.toLocaleString("en-IN")}`]);
  });

  router.post("/api/portal/scope", signedIn, fromOurPages, json, (req, res) => {
    const { value } = clean(req.body, { title: rules.text(160), room: rules.text(80), details: rules.long(2000) });
    if (value.title.length < 3) return res.status(422).json({ errors: { title: "Say what you'd like added." } });
    store.addScope(req.project.id, { ...value, kind: "additional", status: "Requested", requested_by: "customer" });
    res.status(201).json({ ok: true });
    notify(`${req.user.name} asked for extra work`, [value.title, value.room, "", value.details]);
  });

  router.post("/api/portal/scope/:id/decision", signedIn, fromOurPages, json, (req, res) => {
    const decision = req.body?.decision;
    if (!["Approved", "Declined"].includes(decision)) return res.status(422).json({ error: "Choose approve or decline." });
    const item = store.scopeItem(Number(req.params.id));
    if (!store.decideScope(item?.id, req.project.id, decision)) return res.status(409).json({ error: "This item can't be changed now. Refresh the page to see its latest status." });
    res.json({ ok: true });
    notify(`${req.user.name} ${decision.toLowerCase()} extra work: ${item.title}`, [item.cost != null ? `Cost: ₹${item.cost.toLocaleString("en-IN")}` : ""]);
  });

  router.post("/api/portal/comments", signedIn, fromOurPages, json, (req, res) => {
    const { value } = clean(req.body, { kind: rules.oneOf(["comment", "instruction"], "comment"), body: rules.long(3000) });
    if (!value.body) return res.status(422).json({ errors: { body: "Write your message first." } });
    store.addComment(req.project.id, { ...value, author: "customer", author_name: req.user.name });
    res.status(201).json({ comments: store.comments(req.project.id) });
    notify(`${value.kind === "instruction" ? "Instruction" : "Comment"} from ${req.user.name}`, [value.body]);
  });

  // Site photos, only for the project's owner.
  router.get("/files/:id", (req, res) => {
    res.set("Cache-Control", "private, max-age=86400");
    const userId = sessionUserId(store, req);
    const project = userId && store.projectFor(userId);
    const photo = store.photo(req.params.id);
    if (!project || !photo || photo.project_id !== project.id) return res.status(404).send("Not found");
    res.sendFile(join(uploadsDir, photo.file));
  });

  return router;
}
