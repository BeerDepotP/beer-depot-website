// "Update the Back Office apps" button (Stock Check page + Back Office website).
// The website keeps ONE small command {id, at, by}. The Mac and Windows POS look at it every time they check in
// (office.mjs action "versions"); a new id makes the app fetch the newest back-office screens (never the register) and answer with update-ack.
import { getStore } from "@netlify/blobs";
const st = () => getStore({ name: "beer-depot-cmd", consistency: "strong" });
const DEV = (d) => (String(d || "") === "Windows" ? "Windows" : String(d || "") === "Mac" ? "Mac" : "");

export async function readCmd() { return (await st().get("cmd", { type: "json" }).catch(() => null)) || null; }
export async function sendUpdate(by) {
  const c = { id: "u" + Date.now().toString(36), at: Date.now(), by: String(by || "").slice(0, 40) };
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
export async function view() {
  const s = st(), cmd = await readCmd(), d = (await s.get("devices", { type: "json" }).catch(() => null)) || {};
  return { cmd, now: Date.now(), devices: ["Mac", "Windows"].filter((n) => d[n]).map((n) => ({ name: n, at: d[n].at || 0, ack: d[n].ack || null })) };
}
