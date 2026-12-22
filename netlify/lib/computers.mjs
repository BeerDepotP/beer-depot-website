// Approved computers (Mac / Windows POS apps). The website is the only place that decides.
// A computer asks to be approved ("dev-request"); the owner approves it on the Back Office Computers page; it then holds its own key
// and sends it with every request instead of the shared PIN. The owner can turn a computer Off (it stops syncing and cannot open the Back Office)
// or Remove it. The REGISTER never checks any of this: it runs on the computer itself, with or without internet.
// Every record is its own blob key so a computer checking in can never overwrite the owner's approve / off switch:
//   c-<id>    the owner's record {id,name,device,code,state:"pending"|"approved",on,keyHash,pendingKey,createdAt,approvedAt}
//   s-<id>    what the computer reports {at, rep:{...}}
//   k-<hash>  key hash -> id          q-<hash>  claim hash -> id
import { getStore } from "@netlify/blobs";
import { createHash, randomBytes } from "node:crypto";

const cs = () => getStore({ name: "beer-depot-computers", consistency: "strong" });
const sha = (s) => createHash("sha256").update("dev:" + String(s)).digest("hex");
const okId = (s) => /^[A-Za-z0-9_-]{16,80}$/.test(String(s || ""));
const DEV = (d) => (String(d || "") === "Windows" ? "Windows" : String(d || "") === "Mac" ? "Mac" : "");
export const OFF_MSG = "This computer is turned off. Ask the owner to turn it on.";
const cleanName = (n, d) => String(n || "").replace(/[<>"'&]/g, "").trim().slice(0, 40) || (d ? d + " computer" : "New computer");

const BASE = 10000000; // receipt numbers = computer number x 10,000,000 + a count (computer 1 = 10000001, computer 2 = 20000001)
const okNo = (n) => Number.isInteger(n) && n >= 1 && n <= 9;
async function allRecs() { const s = cs(), l = await s.list({ prefix: "c-" }).catch(() => ({ blobs: [] })), out = []; for (const b of l.blobs || []) { const r = await s.get(b.key, { type: "json" }).catch(() => null); if (r) out.push(r); } return out; }
// Lowest free register number (1-9); a number can be reused by a new computer, it then continues after the highest receipt ever seen on that number.
async function ensureNo(rec) {
  if (rec.state !== "approved" || okNo(rec.no)) return rec;
  const used = new Set((await allRecs()).filter((r) => r.id !== rec.id && okNo(r.no)).map((r) => r.no));
  for (let n = 1; n <= 9; n++) if (!used.has(n)) { rec.no = n; break; }
  if (okNo(rec.no)) await cs().setJSON("c-" + rec.id, rec);
  return rec;
}
export async function floorOf(no) { if (!okNo(no)) return 0; const h = await cs().get("hw-" + no, { type: "json" }).catch(() => null); return (h && h.rc) || 0; }
// A computer reports the newest receipt number it used; the highest per register number is kept even if the computer is later removed.
export async function noteRc(id, rc) {
  rc = Number(rc) || 0; const r = await getRec(id); if (!r || !okNo(r.no) || rc < r.no * BASE + 1 || rc > r.no * BASE + BASE - 1) return;
  if (rc > (await floorOf(r.no))) await cs().setJSON("hw-" + r.no, { rc, at: Date.now() });
}
export async function setNo(id, no) {
  no = Number(no); if (!okNo(no)) return { ok: false, error: "Pick a number from 1 to 9." };
  const s = cs(), r = await getRec(id); if (!r || r.state !== "approved") return { ok: false, error: "Approve this computer first." };
  if (r.no === no) return { ok: true };
  const other = (await allRecs()).find((x) => x.id !== id && x.no === no);
  if (other) { other.no = r.no; await s.setJSON("c-" + other.id, other); }
  r.no = no; await s.setJSON("c-" + id, r); return { ok: true, swapped: other ? other.name : "" };
}
export async function infoOf(id) { const r = await getRec(id); if (!r) return {}; await ensureNo(r); return { no: r.no || 0, floor: await floorOf(r.no) }; }

async function getRec(id) { return (await cs().get("c-" + id, { type: "json" }).catch(() => null)) || null; }

// A computer asks where it stands. `owner` = true when the owner PIN/session was shown (a computer that already holds the PIN is trusted: approve it at once).
export async function request({ deviceId, name, device, owner }) {
  if (!okId(deviceId)) return { ok: false, error: "Bad request." };
  const s = cs(), claim = sha(deviceId), q = await s.get("q-" + claim, { type: "json" }).catch(() => null);
  let rec = q && q.id ? await getRec(q.id) : null;
  if (!rec) {
    const list = await s.list({ prefix: "c-" }).catch(() => ({ blobs: [] }));
    let pending = 0, total = 0;
    for (const b of list.blobs || []) { total++; const r = await s.get(b.key, { type: "json" }).catch(() => null); if (r && r.state === "pending") pending++; }
    if (!owner && (pending >= 12 || total >= 60)) return { ok: false, error: "Too many waiting requests. Ask the owner to clear them." };
    const id = randomBytes(8).toString("hex");
    rec = { id, name: cleanName(name, DEV(device)), device: DEV(device), code: claim.slice(0, 4).toUpperCase(), state: "pending", on: true, createdAt: Date.now() };
    await s.setJSON("q-" + claim, { id }); await s.setJSON("c-" + id, rec);
  }
  if (owner && rec.state !== "approved") rec = await approve(rec.id, rec.name) || rec;
  if (rec.state === "approved") {
    let key = "";
    if (rec.pendingKey) { key = rec.pendingKey; delete rec.pendingKey; await s.setJSON("c-" + rec.id, rec); }
    return { ok: true, state: rec.on ? "approved" : "off", key, name: rec.name, code: rec.code, id: rec.id };
  }
  return { ok: true, state: "pending", name: rec.name, code: rec.code, id: rec.id };
}

// Owner approves: a key is made now and handed to the computer the next time it asks.
export async function approve(id, name) {
  const s = cs(), rec = await getRec(id); if (!rec) return null;
  if (rec.state === "approved") return rec;
  const key = "bdk." + randomBytes(24).toString("hex"), h = sha(key);
  rec.state = "approved"; rec.on = true; await ensureNo(rec); rec.keyHash = h; rec.pendingKey = key; rec.approvedAt = Date.now();
  if (name) rec.name = cleanName(name, rec.device);
  await s.setJSON("k-" + h, { id }); await s.setJSON("c-" + id, rec);
  return rec;
}

// Every request from an approved computer: who is it and is it on? Remembers when it was last seen (at most one write a minute).
export async function auth(dkey) {
  const k = String(dkey || ""); if (!/^bdk\.[0-9a-f]{48}$/.test(k)) return { ok: false, error: "This computer is not approved.", state: "none" };
  const s = cs(), m = await s.get("k-" + sha(k), { type: "json" }).catch(() => null);
  if (!m || !m.id) return { ok: false, error: "This computer is not approved.", state: "none" };
  const rec = await getRec(m.id); if (!rec || rec.state !== "approved") return { ok: false, error: "This computer is not approved.", state: "none" };
  if (!rec.on) return { ok: false, off: true, error: OFF_MSG, state: "off", id: rec.id };
  const now = Date.now();
  try { const sn = (await s.get("s-" + rec.id, { type: "json" }).catch(() => null)) || {}; if (now - (sn.at || 0) > 60000) { sn.at = now; await s.setJSON("s-" + rec.id, sn); } } catch { /* ignore */ }
  return { ok: true, id: rec.id, name: rec.name, device: rec.device };
}

// A computer reports its own backups (local copy, second folder, website copy) so every computer shows in one list.
export async function report(id, rep) {
  const s = cs(), sn = (await s.get("s-" + id, { type: "json" }).catch(() => null)) || {};
  sn.at = Date.now(); sn.rep = Object.assign({}, sn.rep); Object.keys(rep || {}).forEach((k) => { if (rep[k] !== undefined) sn.rep[k] = rep[k]; }); // a report that leaves a part out keeps the old part
  await s.setJSON("s-" + id, sn);
}

export async function list() {
  const s = cs(), out = [], l = await s.list({ prefix: "c-" }).catch(() => ({ blobs: [] }));
  for (const b of l.blobs || []) {
    const r = await s.get(b.key, { type: "json" }).catch(() => null); if (!r) continue;
    const sn = (await s.get("s-" + r.id, { type: "json" }).catch(() => null)) || {};
    out.push({ id: r.id, no: r.no || 0, name: r.name, device: r.device, code: r.code, state: r.state, on: !!r.on, createdAt: r.createdAt || 0, approvedAt: r.approvedAt || 0, seen: sn.at || 0, rep: sn.rep || null });
  }
  out.sort((a, b) => (a.state === b.state ? (a.createdAt - b.createdAt) : a.state === "pending" ? -1 : 1));
  return out;
}
export async function setOn(id, on) { const s = cs(), r = await getRec(id); if (!r) return false; r.on = !!on; await s.setJSON("c-" + id, r); return true; }
export async function rename(id, name) { const s = cs(), r = await getRec(id); if (!r) return false; r.name = cleanName(name, r.device); await s.setJSON("c-" + id, r); return true; }
export async function remove(id) {
  const s = cs(), r = await getRec(id); if (!r) return false;
  try { if (r.keyHash) await s.delete("k-" + r.keyHash); } catch { /* ignore */ }
  try { const l = await s.list({ prefix: "q-" }); for (const b of l.blobs || []) { const m = await s.get(b.key, { type: "json" }).catch(() => null); if (m && m.id === id) await s.delete(b.key); } } catch { /* ignore */ }
  try { await s.delete("s-" + id); } catch { /* ignore */ }
  await s.delete("c-" + id); return true;
}
// For the sync box: every approved computer with when it last checked in and its backup report.
export async function view() {
  const now = Date.now(); const l = await list();
  return { now, computers: l.filter((c) => c.state === "approved").map((c) => ({ id: c.id, no: c.no, name: c.name, device: c.device, on: c.on, at: c.seen, rep: c.rep })) };
}
