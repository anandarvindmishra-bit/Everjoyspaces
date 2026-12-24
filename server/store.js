// Customer accounts and their projects.
import { randomBytes } from "node:crypto";

export const STAGES = [
  "Design and 3D",
  "Contract signed",
  "Civil work",
  "Electrical and plumbing",
  "False ceiling and painting",
  "Kitchen and wardrobes",
  "Furniture and furnishings",
  "Cleaning and handover",
];
export const PROJECT_STATUSES = ["New", "Site visit", "Quoted", "Contract signed", "In progress", "Handed over", "Closed"];
export const SCOPE_STATUSES = ["Planned", "In progress", "Done"];
export const EXTRA_STATUSES = ["Requested", "Quoted", "Approved", "Declined", "In progress", "Done"];

export const PROJECT_FIELDS = {
  flat: ["interest", "home_type", "carpet_area", "floor", "bedrooms", "bathrooms", "possession", "budget", "move_in", "style", "requirements"],
  address: ["flat_no", "building", "street", "area", "city", "pincode", "landmark"],
  location: ["map_link", "lat", "lng"],
  team: ["status", "stage", "progress", "camera_url", "camera_note"],
};

const now = () => new Date().toISOString();
export const newId = () => randomBytes(12).toString("base64url");
export const phoneKey = (phone) => String(phone || "").replace(/\D/g, "").slice(-10);

export function openStore(sql) {
  sql.exec("PRAGMA foreign_keys = ON");
  sql.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      created_at    TEXT NOT NULL,
      name          TEXT NOT NULL,
      email         TEXT NOT NULL UNIQUE,
      phone         TEXT NOT NULL,
      phone_key     TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      last_login_at TEXT
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS projects (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id      INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      created_at   TEXT NOT NULL,
      updated_at   TEXT NOT NULL,
      status       TEXT NOT NULL DEFAULT 'New',
      stage        INTEGER NOT NULL DEFAULT 0,
      progress     INTEGER NOT NULL DEFAULT 0,
      home_type    TEXT NOT NULL DEFAULT '',
      carpet_area  TEXT NOT NULL DEFAULT '',
      floor        TEXT NOT NULL DEFAULT '',
      bedrooms     TEXT NOT NULL DEFAULT '',
      bathrooms    TEXT NOT NULL DEFAULT '',
      possession   TEXT NOT NULL DEFAULT '',
      budget       TEXT NOT NULL DEFAULT '',
      move_in      TEXT NOT NULL DEFAULT '',
      style        TEXT NOT NULL DEFAULT '',
      requirements TEXT NOT NULL DEFAULT '',
      flat_no      TEXT NOT NULL DEFAULT '',
      building     TEXT NOT NULL DEFAULT '',
      street       TEXT NOT NULL DEFAULT '',
      area         TEXT NOT NULL DEFAULT '',
      city         TEXT NOT NULL DEFAULT '',
      pincode      TEXT NOT NULL DEFAULT '',
      landmark     TEXT NOT NULL DEFAULT '',
      map_link     TEXT NOT NULL DEFAULT '',
      lat          REAL,
      lng          REAL,
      camera_url   TEXT NOT NULL DEFAULT '',
      camera_note  TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS quotations (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id  INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      version     INTEGER NOT NULL,
      created_at  TEXT NOT NULL,
      sent_at     TEXT,
      approved_at TEXT,
      status      TEXT NOT NULL DEFAULT 'Draft',
      reason      TEXT NOT NULL DEFAULT '',
      notes       TEXT NOT NULL DEFAULT '',
      items       TEXT NOT NULL DEFAULT '[]',
      total       INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS scope_items (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id   INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      created_at   TEXT NOT NULL,
      kind         TEXT NOT NULL,
      room         TEXT NOT NULL DEFAULT '',
      title        TEXT NOT NULL,
      details      TEXT NOT NULL DEFAULT '',
      cost         INTEGER,
      status       TEXT NOT NULL,
      requested_by TEXT NOT NULL DEFAULT 'team',
      decided_at   TEXT
    );
    CREATE TABLE IF NOT EXISTS updates (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      title      TEXT NOT NULL,
      body       TEXT NOT NULL DEFAULT '',
      stage      INTEGER NOT NULL,
      progress   INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS photos (
      id         TEXT PRIMARY KEY,
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      update_id  INTEGER REFERENCES updates(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      caption    TEXT NOT NULL DEFAULT '',
      file       TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS comments (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id  INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      created_at  TEXT NOT NULL,
      author      TEXT NOT NULL,
      author_name TEXT NOT NULL DEFAULT '',
      kind        TEXT NOT NULL DEFAULT 'comment',
      body        TEXT NOT NULL
    );
  `);

  // Columns added after launch. Existing databases get them on the next start.
  const projectCols = sql.prepare("PRAGMA table_info(projects)").all().map((c) => c.name);
  if (!projectCols.includes("interest")) sql.exec("ALTER TABLE projects ADD COLUMN interest TEXT NOT NULL DEFAULT 'Residential'");

  const q = (s) => sql.prepare(s);
  const one = (s, ...a) => q(s).get(...a);
  const all = (s, ...a) => q(s).all(...a);
  const run = (s, ...a) => q(s).run(...a);
  const tx = (fn) => {
    sql.exec("BEGIN");
    try {
      const r = fn();
      sql.exec("COMMIT");
      return r;
    } catch (e) {
      sql.exec("ROLLBACK");
      throw e;
    }
  };
  const touch = (projectId) => run("UPDATE projects SET updated_at = ? WHERE id = ?", now(), projectId);
  const setFields = (table, id, fields) => {
    const keys = Object.keys(fields);
    if (!keys.length) return false;
    const r = run(`UPDATE ${table} SET ${keys.map((k) => `${k} = @${k}`).join(", ")} WHERE id = @id`, { ...fields, id });
    return r.changes == 1;
  };
  const quote = (row) => row && { ...row, items: JSON.parse(row.items) };

  return {
    // Accounts
    createAccount(user, project) {
      return tx(() => {
        const t = now();
        const userId = Number(
          run(
            "INSERT INTO users (created_at, name, email, phone, phone_key, password_hash) VALUES (?, ?, ?, ?, ?, ?)",
            t, user.name, user.email, user.phone, phoneKey(user.phone), user.passwordHash,
          ).lastInsertRowid,
        );
        const fields = { ...project, user_id: userId, created_at: t, updated_at: t };
        const keys = Object.keys(fields);
        run(`INSERT INTO projects (${keys.join(", ")}) VALUES (${keys.map((k) => "@" + k).join(", ")})`, fields);
        return userId;
      });
    },
    emailTaken: (email) => Boolean(one("SELECT 1 FROM users WHERE email = ?", email)),
    phoneTaken: (phone) => Boolean(one("SELECT 1 FROM users WHERE phone_key = ?", phoneKey(phone))),
    findLogin(login) {
      const s = String(login || "").trim().toLowerCase();
      return s.includes("@") ? one("SELECT * FROM users WHERE email = ?", s) : one("SELECT * FROM users WHERE phone_key = ?", phoneKey(s));
    },
    getUser: (id) => one("SELECT id, name, email, phone, created_at FROM users WHERE id = ?", id),
    setPassword(userId, passwordHash) {
      run("DELETE FROM sessions WHERE user_id = ?", userId);
      return run("UPDATE users SET password_hash = ? WHERE id = ?", passwordHash, userId).changes == 1;
    },
    loggedIn: (userId) => run("UPDATE users SET last_login_at = ? WHERE id = ?", now(), userId),

    // Sessions are stored by a hash of the token, never the token itself.
    addSession: (tokenHash, userId, expiresAt) => run("INSERT INTO sessions VALUES (?, ?, ?)", tokenHash, userId, expiresAt),
    sessionUser: (tokenHash) => one("SELECT user_id FROM sessions WHERE token_hash = ? AND expires_at > ?", tokenHash, now())?.user_id,
    endSession: (tokenHash) => run("DELETE FROM sessions WHERE token_hash = ?", tokenHash),
    pruneSessions: () => run("DELETE FROM sessions WHERE expires_at <= ?", now()),

    // Projects
    projectFor: (userId) => one("SELECT * FROM projects WHERE user_id = ?", userId),
    project: (id) => one("SELECT * FROM projects WHERE id = ?", id),
    updateProject(id, fields) {
      const ok = setFields("projects", id, fields);
      if (ok) touch(id);
      return ok;
    },
    listProjects: () =>
      all(`
        SELECT p.id, p.created_at, p.updated_at, p.status, p.stage, p.progress, p.interest, p.home_type, p.area, p.building, p.city, p.budget,
               u.id AS user_id, u.name, u.phone, u.email,
               (SELECT author FROM comments c WHERE c.project_id = p.id ORDER BY c.id DESC LIMIT 1) AS last_comment_by,
               (SELECT COUNT(*) FROM scope_items s WHERE s.project_id = p.id AND s.status = 'Requested') AS open_requests
        FROM projects p JOIN users u ON u.id = p.user_id ORDER BY p.updated_at DESC`),

    // Quotations. Version 1 is the quotation, later versions are revisions.
    quotations: (projectId, withDrafts) =>
      all(`SELECT * FROM quotations WHERE project_id = ? ${withDrafts ? "" : "AND status != 'Draft'"} ORDER BY version`, projectId).map(quote),
    quotation: (id) => quote(one("SELECT * FROM quotations WHERE id = ?", id)),
    addQuotation(projectId, data) {
      const version = (one("SELECT MAX(version) AS v FROM quotations WHERE project_id = ?", projectId).v || 0) + 1;
      const id = Number(
        run(
          "INSERT INTO quotations (project_id, version, created_at, reason, notes, items, total) VALUES (?, ?, ?, ?, ?, ?, ?)",
          projectId, version, now(), data.reason, data.notes, JSON.stringify(data.items), data.total,
        ).lastInsertRowid,
      );
      touch(projectId);
      return id;
    },
    editQuotation(id, data) {
      return run(
        "UPDATE quotations SET reason = ?, notes = ?, items = ?, total = ? WHERE id = ? AND status = 'Draft'",
        data.reason, data.notes, JSON.stringify(data.items), data.total, id,
      ).changes == 1;
    },
    sendQuotation: (id) => run("UPDATE quotations SET status = 'Sent', sent_at = ? WHERE id = ? AND status = 'Draft'", now(), id).changes == 1,
    deleteDraft: (id) => run("DELETE FROM quotations WHERE id = ? AND status = 'Draft'", id).changes == 1,
    approveQuotation: (id, projectId) =>
      run("UPDATE quotations SET status = 'Approved', approved_at = ? WHERE id = ? AND project_id = ? AND status = 'Sent'", now(), id, projectId).changes == 1,

    // Scope and additional scope
    scope: (projectId) => all("SELECT * FROM scope_items WHERE project_id = ? ORDER BY kind DESC, room, id", projectId),
    scopeItem: (id) => one("SELECT * FROM scope_items WHERE id = ?", id),
    addScope(projectId, item) {
      const id = Number(
        run(
          "INSERT INTO scope_items (project_id, created_at, kind, room, title, details, cost, status, requested_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
          projectId, now(), item.kind, item.room, item.title, item.details, item.cost ?? null, item.status, item.requested_by || "team",
        ).lastInsertRowid,
      );
      touch(projectId);
      return id;
    },
    editScope: (id, fields) => setFields("scope_items", id, fields),
    removeScope: (id) => run("DELETE FROM scope_items WHERE id = ?", id).changes == 1,
    decideScope: (id, projectId, decision) =>
      run(
        "UPDATE scope_items SET status = ?, decided_at = ? WHERE id = ? AND project_id = ? AND kind = 'additional' AND status = 'Quoted'",
        decision, now(), id, projectId,
      ).changes == 1,

    // Updates and photos
    updates(projectId) {
      const photos = all("SELECT id, update_id, caption FROM photos WHERE project_id = ? ORDER BY created_at", projectId);
      return all("SELECT * FROM updates WHERE project_id = ? ORDER BY id DESC", projectId).map((u) => ({
        ...u,
        photos: photos.filter((p) => p.update_id === u.id).map(({ id, caption }) => ({ id, caption })),
      }));
    },
    // Photos are uploaded one at a time first, then attached when the update is posted.
    addPhoto: (projectId, p) => run("INSERT INTO photos VALUES (?, ?, NULL, ?, ?, ?)", p.id, projectId, now(), p.caption, p.file),
    addUpdate(projectId, u, photoIds) {
      return tx(() => {
        const t = now();
        const id = Number(
          run("INSERT INTO updates (project_id, created_at, title, body, stage, progress) VALUES (?, ?, ?, ?, ?, ?)", projectId, t, u.title, u.body, u.stage, u.progress)
            .lastInsertRowid,
        );
        for (const pid of photoIds) run("UPDATE photos SET update_id = ? WHERE id = ? AND project_id = ? AND update_id IS NULL", id, pid, projectId);
        run("UPDATE projects SET stage = ?, progress = ?, updated_at = ? WHERE id = ?", u.stage, u.progress, t, projectId);
        return id;
      });
    },
    removeUpdate(id) {
      const files = all("SELECT file FROM photos WHERE update_id = ?", id).map((p) => p.file);
      const ok = run("DELETE FROM updates WHERE id = ?", id).changes == 1;
      return ok ? files : null;
    },
    photo: (id) => one("SELECT * FROM photos WHERE id = ?", id),

    // Comments and instructions
    comments: (projectId) => all("SELECT * FROM comments WHERE project_id = ? ORDER BY id", projectId),
    addComment(projectId, c) {
      const id = Number(
        run("INSERT INTO comments (project_id, created_at, author, author_name, kind, body) VALUES (?, ?, ?, ?, ?, ?)", projectId, now(), c.author, c.author_name, c.kind, c.body)
          .lastInsertRowid,
      );
      touch(projectId);
      return id;
    },
  };
}
