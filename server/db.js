import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";

export const STATUSES = ["New", "Contacted", "Quoted", "Won", "Closed"];

// "~/..." means a folder in the home directory, which hosts such as Hostinger keep between updates.
export const resolvePath = (file) => (file.startsWith("~/") ? join(homedir(), file.slice(2)) : file);

export function openDb(path) {
  const file = resolvePath(path);
  if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode = WAL");
  db.exec(`
    CREATE TABLE IF NOT EXISTS enquiries (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      created_at TEXT NOT NULL,
      name       TEXT NOT NULL,
      phone      TEXT NOT NULL,
      email      TEXT NOT NULL DEFAULT '',
      home_type  TEXT NOT NULL,
      location   TEXT NOT NULL DEFAULT '',
      budget     TEXT NOT NULL DEFAULT '',
      message    TEXT NOT NULL DEFAULT '',
      status     TEXT NOT NULL DEFAULT 'New'
    )
  `);
  const insert = db.prepare(`
    INSERT INTO enquiries (created_at, name, phone, email, home_type, location, budget, message)
    VALUES (@createdAt, @name, @phone, @email, @homeType, @location, @budget, @message)
  `);
  const all = db.prepare("SELECT * FROM enquiries ORDER BY id DESC");
  const setStatus = db.prepare("UPDATE enquiries SET status = ? WHERE id = ?");
  const remove = db.prepare("DELETE FROM enquiries WHERE id = ?");
  return {
    add: (e) => Number(insert.run({ ...e, createdAt: new Date().toISOString() }).lastInsertRowid),
    list: () => all.all(),
    setStatus: (id, status) => setStatus.run(status, id).changes == 1,
    remove: (id) => remove.run(id).changes == 1,
    sql: db,
    file,
    close: () => db.close(),
  };
}
