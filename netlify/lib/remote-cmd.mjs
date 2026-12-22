// "Update the Back Office apps" button (Stock Check page + Back Office website).
// The website keeps ONE small command {id, at, by}. The Mac and Windows POS look at it every time they check in
// (office.mjs action "versions"); a new id makes the app fetch the newest back-office screens (never the register) and answer with update-ack.
import { getStore } from "@netlify/blobs";
import { scStore } from "./stockcheck-sync.mjs";
const st = () => getStore({ name: "beer-depot-cmd", consistency: "strong" });
const DEV = (d) => (String(d || "") === "Windows" ? "Windows" : String(d || "") === "Mac" ? "Mac" : "");

export async function readCmd() { return (await st().get("cmd", { type: "json" }).catch(() => null)) || null; }
export async function sendUpdate(by, target) {
  const c = { id: "u" + Date.now().toString(36), at: Date.now(), by: String(by || "").slice(0, 40) };
  if (target) c.target = String(target).slice(0, 40); // only that computer runs it
  await st().setJSON("cmd", c); return c;
}
// A computer checked in: remember when (at most one write every 30 s per computer).
export async function seen(device) {
  const n = DEV(device); if (!n) return;
  const s = st(), d = (await s.get("devices", { type: "json" }).catch(() => null)) || {}, now = Date.now();
  if (d[n] && now - (d[n].at || 0) < 30000) return;
  d[n] = Object.assign({}, d[n], { at: now }); await s.setJSON("devices", d);
}
// A computer answers the command it just ran.
export async function ack(device, id, ok, msg, ver) {
  const n = DEV(device); if (!n) return;
  const s = st(), d = (await s.get("devices", { type: "json" }).catch(() => null)) || {};
  d[n] = Object.assign({}, d[n], { at: Date.now(), ack: { id: String(id || "").slice(0, 30), ok: !!ok, msg: String(msg || "").slice(0, 160), ver: String(ver || "").slice(0, 20), at: Date.now() } });
  await s.setJSON("devices", d);
}
// The home computer answers each night's website copy (second backup folder): {at, ok, msg, keys}; okAt = last good one.
export async function backupReport(device, ok, msg, keys, places) {
  const n = DEV(device); if (!n) return;
  const s = st(), d = (await s.get("devices", { type: "json" }).catch(() => null)) || {}, now = Date.now(), old = (d[n] && d[n].bk) || {};
  // The copy is saved in two places on each computer: "here" (its own folder) and "second" (e.g. the My Cloud drive). Each keeps its own last good time.
  const pl = {}; for (const k of ["here", "second"]) { const p = places && places[k], o = (old.places && old.places[k]) || {}; if (p) pl[k] = { at: now, ok: !!p.ok, msg: String(p.error || "").slice(0, 120), okAt: p.ok ? now : o.okAt || 0 }; else if (o.at) pl[k] = o; }
  d[n] = Object.assign({}, d[n], { at: now, bk: { at: now, ok: !!ok, msg: String(msg || "").slice(0, 160), keys: Number(keys) || 0, okAt: ok ? now : old.okAt || 0, places: pl } });
  await s.setJSON("devices", d);
}
// Used by the missed-backup watcher: the newest good copy from any computer, and whether the last try failed.
export async function backupState() {
  const d = (await st().get("devices", { type: "json" }).catch(() => null)) || {}; let best = null;
  for (const n of Object.keys(d)) { const b = d[n] && d[n].bk; if (b && b.okAt && (!best || b.okAt > best.okAt)) best = { name: n, okAt: b.okAt, last: b }; }
  return best;
}
// Per computer and place: newest good copy. Used by the alert so a failing second place is noticed even when the first place still works.
export async function backupPlaces() {
  const d = (await st().get("devices", { type: "json" }).catch(() => null)) || {}, out = [];
  for (const n of Object.keys(d)) { const b = d[n] && d[n].bk; if (!b) continue;
    if (b.places) for (const k of Object.keys(b.places)) { const p = b.places[k]; out.push({ name: n, place: k, okAt: p.okAt || 0, msg: p.ok === false ? p.msg || "" : "" }); }
    else if (b.okAt) out.push({ name: n, place: "second", okAt: b.okAt, msg: b.ok === false ? b.msg || "" : "" }); }
  return out;
}
export async function alertMark(set, at) {
  const s = st(), a = (await s.get("backup-alert", { type: "json" }).catch(() => null)) || {};
  if (set) { const t = at || Date.now(); await s.setJSON("backup-alert", { at: t }); return t; } return a.at || 0;
}
// When the customer website's stock list (Blob "stock-latest") was last rebuilt. Cached a minute so the 3-second app check-ins stay light.
let siteCache = { at: 0, v: 0 };
async function siteAt() {
  if (Date.now() - siteCache.at < 60000) return siteCache.v;
  let v = 0; try { const d = await getStore({ name: "beer-depot", consistency: "strong" }).get("stock-latest", { type: "json" }); v = d && d.updated ? Date.parse(d.updated) || 0 : 0; } catch { v = siteCache.v; }
  siteCache = { at: Date.now(), v }; return v;
}
export async function view() {
  const s = st(), cmd = await readCmd(), d = (await s.get("devices", { type: "json" }).catch(() => null)) || {};
  let stock = null; try { const m = await scStore().get("meta", { type: "json" }); stock = { at: (m && m.at) || 0, error: (m && m.error) || "" }; } catch (e) { stock = null; }
  if (stock) stock.site = await siteAt();
  return { cmd, now: Date.now(), stock, devices: ["Mac", "Windows"].filter((n) => d[n]).map((n) => ({ name: n, at: d[n].at || 0, ack: d[n].ack || null, bk: d[n].bk || null })) };
}
