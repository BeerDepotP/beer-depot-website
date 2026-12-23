// Card terminals kept on the website: one list, and which terminal each computer (register) uses.
// Blob store "beer-depot-computers", key "terminals": { list:[{id,name,model,env,tpn,registerId,host,authKey}], assign:{computerId:terminalId}, ver:number, log:[{at,by,text}] }
// The Auth Key is only ever sent to the approved computer that uses that terminal; the owner's screen sees only the last 4 characters.
import { getStore } from "@netlify/blobs";
const cs = () => getStore({ name: "beer-depot-computers", consistency: "strong" });
const t = (x, n) => String(x == null ? "" : x).trim().slice(0, n);
const read = async () => { const d = (await cs().get("terminals", { type: "json" }).catch(() => null)) || {}; return { list: Array.isArray(d.list) ? d.list : [], assign: d.assign && typeof d.assign === "object" ? d.assign : {}, ver: Number(d.ver) || 0, prn: d.prn && typeof d.prn === "object" ? d.prn : {}, plist: d.plist && typeof d.plist === "object" ? d.plist : {}, drw: d.drw && typeof d.drw === "object" ? d.drw : {}, log: Array.isArray(d.log) ? d.log : [] }; };
const write = async (d, by, text) => { d.ver = (d.ver || 0) + 1; if (text) d.log = [{ at: Date.now(), by: t(by, 40), text: t(text, 160) }].concat(d.log).slice(0, 60); await cs().setJSON("terminals", d); return d; };
const mask = (x) => ({ id: x.id, name: x.name, model: x.model || "", env: x.env === "live" ? "live" : "practice", tpn: x.tpn || "", registerId: x.registerId || "", host: x.host || "", hasKey: !!x.authKey, keyEnd: x.authKey ? String(x.authKey).slice(-4) : "" });

export async function view() { const d = await read(); return { list: d.list.map(mask), assign: d.assign, prn: d.prn, plist: d.plist, drw: d.drw, log: d.log.slice(0, 20), ver: d.ver }; }

export async function save(v, by) {
  v = v || {}; const d = await read(); let x = d.list.find((q) => q.id === v.id);
  if (!x) { if (d.list.length >= 20) return { error: "That is plenty of terminals (20)." }; x = { id: "t" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5) }; d.list.push(x); }
  if (v.name != null) x.name = t(v.name, 40) || "Terminal";
  x.name = x.name || "Terminal";
  if (v.model != null) x.model = t(v.model, 30);
  if (v.env === "live" || v.env === "practice") x.env = v.env; x.env = x.env || "practice";
  if (v.tpn != null) x.tpn = t(v.tpn, 40).replace(/\s+/g, "");
  if (v.registerId != null) x.registerId = t(v.registerId, 40).replace(/\s+/g, "");
  if (v.host != null) { const h = t(v.host, 120); if (h && !/^https:\/\//i.test(h)) return { error: "The address must start with https://" }; x.host = h; }
  if (typeof v.authKey === "string" && v.authKey.trim()) x.authKey = t(v.authKey, 200); // blank = keep the saved key
  await write(d, by, "Saved terminal " + x.name);
  return { ok: true };
}
export async function del(id, by) { const d = await read(); const x = d.list.find((q) => q.id === id); if (!x) return { error: "Not found." }; d.list = d.list.filter((q) => q.id !== id); Object.keys(d.assign).forEach((k) => { if (d.assign[k] === id) delete d.assign[k]; }); await write(d, by, "Removed terminal " + x.name); return { ok: true }; }
export async function assign(computerId, terminalId, by, computerName) {
  const d = await read(); const cid = t(computerId, 80); if (!cid) return { error: "Pick a computer." };
  if (terminalId) { const x = d.list.find((q) => q.id === terminalId); if (!x) return { error: "Terminal not found." }; d.assign[cid] = terminalId; await write(d, by, (computerName || "A computer") + " now uses " + x.name); }
  else { delete d.assign[cid]; await write(d, by, (computerName || "A computer") + " no longer has a terminal"); }
  return { ok: true };
}
// For one approved computer: its terminal (with the key) and the version, so it only changes when something changed.
export async function mine(computerId) {
  const d = await read(), id = d.assign[computerId], x = id && d.list.find((q) => q.id === id);
  return { ver: d.ver, printer: String(d.prn[computerId] || ""), drawer: d.drw[computerId] || { on: true, pin: 0 }, terminal: x ? { id: x.id, name: x.name, model: x.model || "", env: x.env, tpn: x.tpn || "", registerId: x.registerId || "", host: x.host || "", authKey: x.authKey || "" } : null };
}

// Receipt printer per computer (the printer's Windows name). The computer reports which printers it can see; the owner picks one.
export async function setPrinter(computerId, name, by, computerName) {
  const d = await read(); const cid = t(computerId, 80); if (!cid) return { error: "Pick a computer." };
  const n = t(name, 120);
  if (n) { d.prn[cid] = n; await write(d, by, (computerName || "A computer") + " prints receipts on " + n); }
  else { delete d.prn[cid]; await write(d, by, (computerName || "A computer") + " no longer has a receipt printer"); }
  return { ok: true };
}
// A computer tells us which printers it sees (does not change the version, so nothing reloads).
export async function reportPrinters(computerId, names) {
  const d = await read(); const list = (Array.isArray(names) ? names : []).map((x) => t(x, 120)).filter(Boolean).slice(0, 30);
  const old = JSON.stringify(d.plist[computerId] || []); if (old === JSON.stringify(list)) return;
  d.plist[computerId] = list; await cs().setJSON("terminals", d);
}

// Cash drawer per computer: on or off, and which plug on the printer (0 = first, 1 = second).
export async function setDrawer(computerId, on, pin, by, computerName) {
  const d = await read(); const cid = t(computerId, 80); if (!cid) return { error: "Pick a computer." };
  d.drw[cid] = { on: !!on, pin: Number(pin) === 1 ? 1 : 0 };
  await write(d, by, (computerName || "A computer") + (on ? " has a cash drawer (plug " + (d.drw[cid].pin + 1) + ")" : " has no cash drawer"));
  return { ok: true };
}
