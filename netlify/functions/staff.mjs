// Staff PINs (Store Tools → Staff, owner only).
// The PIN itself is also kept (m.pin) so the owner can see it; this endpoint is owner-only (real owner, never managers).
// POST /api/staff { pin, action:"list" }                                  -> { members:[{id,name,tabs,on,added}] }
// POST /api/staff { pin, action:"add", name, username, password, tabs, manager?, color? }  (color = "#RRGGBB", used on the Schedule)
// POST /api/staff { pin, action:"update", id, name?, tabs?, on?, username?, newPassword? }   (old newPin still accepted for people who only have a PIN)
// Roles: Manager = the manager switch (every tab, can send receipts and stock changes to KORONA); Staff = only the ticked tabs, and the Back Office is view-only.
// A new password or turning the person off signs them out everywhere (their saved sign-ins stop working).
// scPin = the person's own Stock Check PIN (6-12 numbers; opens only Stock Check). add: scPin optional; update: scPin "" removes it.
// POST /api/staff { pin, action:"remove", id }
// POST /api/staff { pin, action:"whoami" }   (anyone signed in)             -> { owner, name, tabs }
import { getStore } from "@netlify/blobs";
import { randomBytes } from "node:crypto";
import { officeStore, readIdx, getChunk, putChunk } from "../lib/office-store.mjs";
import { listSessions, killSession, killAllSessions, sessionIdOf, deviceLabel, checkPin, pinUser, hashPin, hashPw, okUsername, cleanUsername, json, AREAS, needsCode, CODE_MSG } from "../lib/pin.mjs";

const one = (v, n) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const okColor = c => /^#[0-9A-Fa-f]{6}$/.test(String(c || ""));
const okPin = p => /^\d{6,12}$/.test(String(p || ""));
const okPw = p => { p = String(p || ""); return p.length >= 8 && p.length <= 100; };

export default async (req) => {
  if (req.method !== "POST") return json({ error: "Not allowed." }, 405);
  const store = getStore({ name: "beer-depot", consistency: "strong" });
  let b; try { b = await req.json(); } catch { return json({ error: "Bad request." }, 400); }

  if (b.action === "whoami") {
    const bad = await checkPin(store, b.pin);
    if (bad) return json({ error: bad.error }, bad.status);
    const who = await pinUser(store, b.pin);
    return json({ owner: !!who.owner, name: who.name, tabs: who.tabs });
  }

  const bad = await checkPin(store, b.pin, "owner", b, "staff");
  if (bad) return json({ error: bad.error }, bad.status);
  if (needsCode(await pinUser(store, b.pin))) return json({ error: CODE_MSG }, 403);   // managing logins needs the phone code (Back Office only)
  const d = (await store.get("staff", { type: "json" })) || { members: [] };
  const tabs = t => [...new Set((Array.isArray(t) ? t : []).filter(x => AREAS.includes(x) && x !== "schedule"))];
  const pinTaken = (p, exceptId) => p === process.env.FOOD_PIN || d.members.some(m => m.id !== exceptId && ((m.hash && hashPin(p, m.salt) === m.hash) || (m.scHash && hashPin(p, m.scSalt) === m.scHash)));

  if (b.action === "sessions" || b.action === "kick" || b.action === "kickAll") {
    const mine = /^bd\./.test(String(b.pin || "")) ? sessionIdOf(b.pin) : "";
    if (b.action === "kick") await killSession(b.id);
    if (b.action === "kickAll") await killAllSessions(mine);
    const acct = (await store.get("owner-account", { type: "json" })) || {}, names = { owner: (acct.name || "Owner") };
    d.members.forEach(m => { names[m.id] = m.name; });
    const list = (await listSessions()).map(x => ({ id: x.id, name: names[x.uid] || "Removed person", owner: x.uid === "owner", device: deviceLabel(x.ua), ip: x.ip, site: x.site, at: x.at, seen: x.seen, you: x.id === mine }));
    return json({ ok: true, sessions: list });
  }

  if (b.action === "update" && b.newPin) {
    if (!okPin(b.newPin)) return json({ error: "PINs are 6 to 12 numbers." }, 400);
    if (pinTaken(String(b.newPin), b.id)) return json({ error: "That PIN is already used. Pick another." }, 400);
  }
  if ((b.action === "add" || b.action === "update") && b.scPin) {
    if (!okPin(b.scPin)) return json({ error: "The Stock Check PIN is 6 to 12 numbers." }, 400);
    if (pinTaken(String(b.scPin), b.id)) return json({ error: "That PIN is already used. Pick another." }, 400);
  }
  const acct = (await store.get("owner-account", { type: "json" })) || {};
  const nameTaken = (u, exceptId) => (acct.username === u) || d.members.some(m => m.id !== exceptId && m.username === u);
  if (b.action === "add") {
    const u = cleanUsername(b.username);
    if (!okUsername(u)) return json({ error: "Username: 3 to 30 letters or numbers (no spaces). Example: jake" }, 400);
    if (nameTaken(u, "")) return json({ error: "That username is taken. Pick another." }, 400);
    if (!okPw(b.password)) return json({ error: "Starting password: at least 8 characters." }, 400);
  }
  if (b.action === "update" && b.username !== undefined) {
    const u = cleanUsername(b.username);
    if (!okUsername(u)) return json({ error: "Username: 3 to 30 letters or numbers (no spaces)." }, 400);
    if (nameTaken(u, b.id)) return json({ error: "That username is taken. Pick another." }, 400);
  }
  if (b.action === "update" && b.newPassword !== undefined && !okPw(b.newPassword)) return json({ error: "Password: at least 8 characters." }, 400);
  if ((b.action === "add" || b.action === "update") && okColor(b.color)) {
    const c = String(b.color).toLowerCase(), sch = await store.get("schedule", { type: "json" }), sset = (sch && sch.settings) || {};
    const mine = new Set([b.id, ...(sset.people || []).filter(p => p.staffId === b.id).map(p => p.id)]);
    const used = d.members.some(m => m.id !== b.id && String(m.color || "").toLowerCase() === c)
      || Object.entries(sset.colors || {}).some(([k, x]) => !mine.has(k) && String(x).toLowerCase() === c);
    if (used) return json({ error: "Someone else already has that color. Pick another." }, 400);
  }
  if (b.action === "add") {
    const name = one(b.name, 40);
    if (!name) return json({ error: "Type the person's name." }, 400);
    if (d.members.length >= 30) return json({ error: "That's the limit of staff PINs." }, 400);
    const pwSalt = randomBytes(16).toString("hex");
    d.members.push({ id: randomBytes(6).toString("hex"), name, username: cleanUsername(b.username), pwSalt, pwHash: hashPw(String(b.password), pwSalt), pwAt: Date.now(), tabs: tabs(b.tabs), on: true, ...(b.scPin ? (() => { const scSalt = randomBytes(8).toString("hex"); return { scSalt, scHash: hashPin(String(b.scPin), scSalt), scPin: String(b.scPin) }; })() : {}), ...(b.manager === true ? { manager: true } : {}), added: new Date().toISOString(), ...(okColor(b.color) ? { color: String(b.color) } : {}) });
  } else if (b.action === "update") {
    const m = d.members.find(x => x.id === b.id);
    if (!m) return json({ error: "Not found." }, 404);
    if (b.name !== undefined) { const n = one(b.name, 40); if (n) m.name = n; }
    if (b.tabs !== undefined) m.tabs = tabs(b.tabs);
    if (b.on !== undefined) m.on = !!b.on;
    if (b.manager !== undefined) { if (b.manager) m.manager = true; else delete m.manager; }
    if (b.color !== undefined) { if (okColor(b.color)) m.color = String(b.color); else if (!b.color) delete m.color; }
    if (b.username !== undefined) m.username = cleanUsername(b.username);
    if (b.newPassword !== undefined) { m.pwSalt = randomBytes(16).toString("hex"); m.pwHash = hashPw(String(b.newPassword), m.pwSalt); m.pwAt = Date.now(); delete m.pin; delete m.hash; delete m.salt; }
    if (b.scPin !== undefined) { if (b.scPin) { m.scSalt = randomBytes(8).toString("hex"); m.scHash = hashPin(String(b.scPin), m.scSalt); m.scPin = String(b.scPin); } else { delete m.scSalt; delete m.scHash; delete m.scPin; } }
    if (b.newPin) { m.salt = randomBytes(8).toString("hex"); m.hash = hashPin(String(b.newPin), m.salt); m.pin = String(b.newPin); }
  } else if (b.action === "remove") {
    d.members = d.members.filter(x => x.id !== b.id);
  }
  if (b.action !== "list") { await store.setJSON("staff", d); try { await syncRegisterManagers(d.members); } catch (e) { console.error("register managers sync", e); } }
  const activity = ((await store.get("activity", { type: "json" })) || []).slice(0, 300);
  return json({ ok: true, areas: AREAS, members: d.members.map(({ salt, hash, pwSalt, pwHash, scSalt, scHash, ...m }) => ({ ...m, hasPassword: !!pwHash })), activity });
};

export const config = { path: "/api/staff" };

// A staff member with the Manager box ticked AND a Stock Check PIN becomes a register manager (same PIN).
// They are written into the POS "managers" list (entries with fromStaff:true); hand-made register managers are left alone.
async function syncRegisterManagers(members) {
  const st = officeStore("1"), idx = await readIdx(st), e = idx.managers;
  let list = [];
  if (e && e.n) { let t = ""; for (let i = 0; i < e.n; i++) t += await getChunk(st, "managers", i); try { list = JSON.parse(t); } catch { list = null; } }
  if (!Array.isArray(list)) return; // unreadable: do not touch it
  const keep = list.filter(x => !x.fromStaff);
  const used = new Set(keep.map(x => String(x.pin)));
  const add = [];
  for (const m of members) {
    if (!m.manager || !m.scPin || used.has(String(m.scPin))) continue;
    used.add(String(m.scPin));
    add.push({ id: "staff-" + m.id, name: m.name, pin: String(m.scPin), on: m.on !== false, role: "manager", fromStaff: true });
  }
  const next = keep.concat(add);
  if (JSON.stringify(next) === JSON.stringify(list)) return;
  const text = JSON.stringify(next);
  await putChunk(st, "managers", 0, 1, text, text.length);
}
