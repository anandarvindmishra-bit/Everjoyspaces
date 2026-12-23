import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scryptAsync = promisify(scrypt);
const SESSION_DAYS = 30;
export const COOKIE = "everjoy_session";

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, 64);
  return `scrypt$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function checkPassword(password, stored) {
  const [scheme, salt, key] = String(stored).split("$");
  if (scheme !== "scrypt" || !salt || !key) return false;
  const given = await scryptAsync(password, Buffer.from(salt, "base64"), 64);
  const want = Buffer.from(key, "base64");
  return given.length === want.length && timingSafeEqual(given, want);
}

// Used when no account matches, so a wrong email takes as long as a wrong password.
export const DUMMY_HASH = "scrypt$AAAAAAAAAAAAAAAAAAAAAA==$" + Buffer.alloc(64).toString("base64");

export const tokenHash = (token) => createHash("sha256").update(token).digest("base64url");

export function readCookie(req, name) {
  for (const part of (req.headers.cookie || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return "";
}

export function startSession(store, req, res, userId) {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5);
  store.addSession(tokenHash(token), userId, expires.toISOString());
  store.loggedIn(userId);
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: req.secure, path: "/", expires });
}

export function endSession(store, req, res) {
  const token = readCookie(req, COOKIE);
  if (token) store.endSession(tokenHash(token));
  res.clearCookie(COOKIE, { httpOnly: true, sameSite: "lax", secure: req.secure, path: "/" });
}

export const sessionUserId = (store, req) => {
  const token = readCookie(req, COOKIE);
  return token ? store.sessionUser(tokenHash(token)) : undefined;
};

// Changes must come from our own pages. Other sites can't add this header without our permission.
export const fromOurPages = (req, res, next) =>
  req.get("X-Everjoy") === "1" ? next() : res.status(403).json({ error: "Open the page again and retry." });
