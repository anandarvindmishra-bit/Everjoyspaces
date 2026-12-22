import { createApp } from "./app.js";
import { openDb, resolvePath } from "./db.js";
import { createMailer } from "./mail.js";

const env = process.env;
const dbFile = env.DB_FILE || "data/everjoy.db";
const db = openDb(dbFile);
const sendMail = createMailer(env);
const app = createApp({
  db,
  sendMail,
  adminUser: env.ADMIN_USER || "admin",
  adminPassword: env.ADMIN_PASSWORD || "",
  trustProxy: Number(env.TRUST_PROXY || 0),
});

const port = Number(env.PORT || 3000);
const server = app.listen(port, (err) => {
  if (err) throw err;
  console.log(`Everjoy Spaces is running at http://localhost:${port}`);
  console.log(`Enquiries are saved in ${resolvePath(dbFile)}`);
  if (!env.ADMIN_PASSWORD) console.log("The enquiries inbox is off until ADMIN_PASSWORD is set.");
  if (!sendMail) console.log("Email alerts are off until SMTP_HOST is set. Enquiries are still saved.");
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => server.close(() => { db.close(); process.exit(0); }));
}
