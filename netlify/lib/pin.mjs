// Shared PIN check for Store Tools.
// The owner's PIN is the FOOD_PIN environment variable in Netlify and opens everything, including the Staff tab.
// Staff PINs are added in Store Tools → Staff (Blobs "staff", stored scrambled, never in plain text) and only open
// the tabs the owner ticked for that person. No Netlify setting is needed for staff.
// Wrong PINs are counted per visitor (IP address). After MAX_FAILS wrong PINs that visitor is locked out for 15 minutes, then 1 hour, then 4 hours
// if they keep guessing. If very many wrong PINs arrive from everywhere at once, all PIN checks pause for 15 minutes.
// SIGN-IN (2026-12-19): people now sign in with a username + password (login.mjs). That gives them a session token ("bd." + 48 hex)
// which every page sends in the same "pin" field, so all the code below and every function keeps working. The owner's Netlify PIN
// (FOOD_PIN) still works for the apps that talk to the website by themselves (Mac/Windows link, store printer, scheduled jobs).
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { getStore } from "@netlify/blobs";
import { describe, logChange } from "./activity.mjs";
import { visitorIp } from "./throttle.mjs";

const LOCK_KEY = "pin-lock";
const MAX_FAILS = 8;
const LOCK_STEPS = [15, 60, 240];                 // minutes, by how many times this visitor has been locked
const GLOBAL_FAILS = 60, GLOBAL_WINDOW = 15 * 60000;
export const AREAS = ["schedule", "food", "sales", "seasonal", "hours", "notify", "layout", "banners", "drinks", "nofind", "top", "requests", "club", "officeview"];

function samePin(a, b) {
  a = String(a || ""); b = String(b || "");
  if (!a || !b) return false;
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}
export const hashPin = (pin, salt) => createHash("sha256").update(salt + ":" + String(pin)).digest("hex");


// ---- passwords (scrypt, salted) ----
export const hashPw = (pw, salt) => scryptSync(String(pw), String(salt), 32).toString("hex");
export function pwOk(pw, salt, hash) {
  if (!pw || !salt || !hash) return false;
  try { const a = Buffer.from(hashPw(pw, salt), "hex"), b = Buffer.from(String(hash), "hex"); return a.length === b.length && timingSafeEqual(a, b); } catch { return false; }
}
export const okUsername = u => /^[a-z0-9._-]{3,30}$/.test(String(u || ""));
export const cleanUsername = u => String(u || "").trim().toLowerCase();

// ---- sessions: one small blob per token in the "sessions" store (the token itself is never saved, only its hash) ----
const sessStore = () => getStore({ name: "sessions", consistency: "strong" });
const tokHash = t => createHash("sha256").update("s:" + String(t)).digest("hex");
export async function newSession(uid, pv, days, full, info) {
  const token = "bd." + randomBytes(24).toString("hex"), exp = Date.now() + days * 86400000, ss = sessStore();
  await ss.setJSON(tokHash(token), { uid, pv: pv || 0, exp, at: Date.now(), seen: Date.now(), full: !!full, ua: String((info && info.ua) || "").slice(0, 300), ip: String((info && info.ip) || "").slice(0, 60), site: String((info && info.site) || "").slice(0, 20) });
  try {   // tidy a few old ones now and then
    if (Math.random() < 0.1) { const l = await ss.list(); let n = 0; for (const b of l.blobs || []) { if (n++ > 40) break; const r = await ss.get(b.key, { type: "json" }); if (!r || r.exp < Date.now()) await ss.delete(b.key); } }
  } catch {}
  return { token, exp };
}
// Every active sign-in (never shows the token itself). id = the saved hash, only useful to the owner's Staff Logins page.
export async function listSessions() {
  const ss = sessStore(), out = [];
  try { const l = await ss.list(); for (const b of (l.blobs || []).slice(0, 300)) { const r = await ss.get(b.key, { type: "json" }); if (r && r.exp > Date.now()) out.push({ id: b.key, uid: r.uid, at: r.at || 0, seen: r.seen || r.at || 0, exp: r.exp, full: !!r.full, ua: r.ua || "", ip: r.ip || "", site: r.site || "" }); } } catch {}
  return out.sort((a, b) => b.seen - a.seen);
}
export async function killSession(id) { try { if (/^[0-9a-f]{64}$/.test(String(id))) await sessStore().delete(String(id)); } catch {} }
export async function killAllSessions(exceptId) { for (const x of await listSessions()) if (x.id !== exceptId) await killSession(x.id); }
export const sessionIdOf = tok => tokHash(tok);
export function deviceLabel(ua) {
  ua = String(ua || ""); if (!ua) return "Unknown device";
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS X|Macintosh/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "Device";
  const br = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /(Chrome|CriOS)\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : /Electron/.test(ua) ? "App" : "Browser";
  return os + " " + br;
}
export async function endSession(token) { try { await sessStore().delete(tokHash(token)); } catch {} }
const isToken = p => /^bd\.[0-9a-f]{48}$/.test(String(p || ""));
async function sessionUser(store, token) {
  let r = null; try { r = await sessStore().get(tokHash(token), { type: "json" }); } catch {}
  if (!r || !r.exp || r.exp < Date.now()) return null;
  if (!r.seen || Date.now() - r.seen > 300000) { try { r.seen = Date.now(); await sessStore().setJSON(tokHash(token), r); } catch {} }   // remembers when this sign-in was last used
  if (r.uid === "owner") {
    const a = await store.get("owner-account", { type: "json" });
    if (!a || a.on === false || (a.pwAt || 0) !== (r.pv || 0)) return null;
    return { owner: true, name: a.name || "Owner", tabs: AREAS, login: true, full: !!r.full };
  }
  const list = ((await store.get("staff", { type: "json" })) || { members: [] }).members || [];
  const m = list.find(x => x.id === r.uid && x.on !== false && x.pwHash && (x.pwAt || 0) === (r.pv || 0));
  return m ? staffShape(m) : null;
}
const staffShape = m => ({ staff: true, id: m.id, name: m.name, boss: !!m.manager, tabs: m.manager ? AREAS : (m.tabs || []).filter(t => AREAS.includes(t) && t !== "schedule") });   // manager = every tab + schedule approvals, but never the owner-only Staff tab

// Who a PIN (or sign-in token) belongs to: { owner:true } | { staff:{ id, name, tabs } } | null
export async function pinUser(store, pin) {
  pin = String(pin || "");
  if (!pin) return null;
  if (isToken(pin)) return await sessionUser(store, pin);
  if (samePin(pin, process.env.FOOD_PIN)) return { owner: true, name: "Owner", tabs: AREAS, full: true };
  const list = ((await store.get("staff", { type: "json" })) || { members: [] }).members || [];
  const m = list.find(x => x.on !== false && !x.pwHash && x.hash && samePin(hashPin(pin, x.salt), x.hash));   // a person who has a password can no longer use an old PIN
  return m ? staffShape(m) : null;
}

// Wrong-guess bookkeeping shared by PIN checks and the sign-in form: { blocked, fail(), clear() }
export async function guardIp(store) {
  const now = Date.now(), ip = visitorIp();
  let lock = null; try { lock = await store.get(LOCK_KEY, { type: "json" }); } catch {}
  lock = lock && lock.ips ? lock : { ips: {}, g: [], gUntil: 0 };
  for (const k of Object.keys(lock.ips)) if (now - (lock.ips[k].at || 0) > 86400000) delete lock.ips[k];
  const rec = lock.ips[ip] || { fails: 0, until: 0, strikes: 0, at: now };
  const wait = u => `Too many wrong tries. Try again in ${Math.ceil((u - now) / 60000)} min.`;
  let blocked = null;
  if (rec.until && now < rec.until) blocked = { error: wait(rec.until), status: 429 };
  else if (lock.gUntil && now < lock.gUntil) blocked = { error: wait(lock.gUntil), status: 429 };
  return {
    blocked,
    async fail() {
      rec.fails++; rec.at = now;
      if (rec.fails >= MAX_FAILS) { rec.until = now + LOCK_STEPS[Math.min(rec.strikes, LOCK_STEPS.length - 1)] * 60000; rec.strikes++; rec.fails = 0; }
      lock.ips[ip] = rec;
      lock.g = (lock.g || []).filter(t => now - t < GLOBAL_WINDOW).concat(now);
      if (lock.g.length >= GLOBAL_FAILS) { lock.gUntil = now + GLOBAL_WINDOW; lock.g = []; }
      if (Object.keys(lock.ips).length > 2000) lock.ips = { [ip]: rec };
      await store.setJSON(LOCK_KEY, lock);
    },
    async clear() { if (rec.fails || rec.until) { rec.fails = 0; rec.until = 0; lock.ips[ip] = rec; await store.setJSON(LOCK_KEY, lock); } },
  };
}

// Returns null when the PIN is good (and may use `area`), or { error, status } when it isn't.
// area: one of AREAS, "owner" (owner only), an array (any of them), or empty (any good PIN).
// body (optional): the request, so changes can be written to the activity log shown in the Staff tab.
export async function checkPin(store, pin, area, body, logArea) {
  if (!process.env.FOOD_PIN) return { error: "The PIN isn't set up yet in Netlify (FOOD_PIN).", status: 503 };
  const g = await guardIp(store);
  if (g.blocked) return g.blocked;
  const who = await pinUser(store, pin);
  if (!who) {
    if (isToken(pin)) return { error: "Please sign in again.", status: 401 };   // an old or ended sign-in: not a guess, so it never counts toward a lockout
    await g.fail();
    return { error: "Wrong PIN.", status: 401 };
  }
  await g.clear();
  if (area && !who.owner) {
    const need = Array.isArray(area) ? area : [area];
    const bossOk = need.includes("boss") && who.boss;
    if (!bossOk && (need.includes("owner") || !need.some(a => who.tabs.includes(a)))) return { error: "Your sign-in doesn't have access to that. Ask the owner.", status: 403 };
  }
  if (body) await logChange(store, who, describe(logArea || (Array.isArray(area) ? "insights" : area), body));
  return null;
}

export const json = (body, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

// The Back Office wants the phone code: an owner sign-in made without the code (Store Tools, Stock Check) is not allowed in there.
export const needsCode = who => !!(who && who.owner && who.login && !who.full);
export const CODE_MSG = "Sign in again on the Back Office with your phone code.";

// STOCK CHECK PIN (2026-12-19): every staff member can have their OWN Stock Check PIN (6-12 numbers, scSalt/scHash/scPin on the staff record).
// It opens ONLY Stock Check and To Stock; it is never accepted anywhere else. Anything that is not a Stock Check PIN goes through the normal
// checkPin, so wrong guesses still count toward the lockout. A person who is turned off or removed loses it at once.
export async function checkStockPin(store, pin) {
  pin = String(pin || "");
  if (pin && !isToken(pin)) {
    const list = ((await store.get("staff", { type: "json" })) || { members: [] }).members || [];
    const mem = list.filter(x => x.on !== false && x.scHash && x.scSalt);
    if (mem.length) {
      const g = await guardIp(store);
      if (g.blocked) return g.blocked;
      if (mem.some(x => samePin(hashPin(pin, x.scSalt), x.scHash))) { await g.clear(); return null; }
    }
  }
  return await checkPin(store, pin);
}
