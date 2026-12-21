// Stock Check (beerdepotpewaukee.com/stock): scan a UPC or type a name, see stock, cost, retail and item info.
// POST /api/stockcheck { pin, upc? , q? }. Any good PIN works (owner, manager or any staff login).
// Own product list: stockcheck-refresh pulls KORONA by itself every 10 minutes (no Mac needed). Until that first list exists it falls back to the Mac's copy. Read only.
import { checkStockPin, json, pinUser } from "../lib/pin.mjs";
import { sendUpdate, view as cmdView } from "../lib/remote-cmd.mjs";
import { officeStore, pinStore, readIdx, getChunk } from "../lib/office-store.mjs";
import { scStore } from "../lib/stockcheck-sync.mjs";

let cache = { at: -1, list: [], src: "" };
const digits = s => String(s || "").replace(/\D/g, "");
// A UPC-A (12) and the same code as EAN-13 (leading 0) are the same product; a check digit may or may not be typed.
const forms = c => { c = digits(c).replace(/^0+/, ""); const o = new Set(); if (!c) return o; o.add(c); if (c.length >= 12) o.add(c.slice(0, -1)); if (c.length <= 11) { /* typed without check digit */ } return o; };

const slim = (id, p, codes, upcs, extra) => ({ id, name: String(p.name || ""), up: String(p.name || "").toUpperCase(), codes, keys: codes.map(c => [...forms(c)]).flat(), upcs,
  retail: Number(p.retail) || 0, cost: Number(p.cost) || 0, per: Number(p.per) || 1, stock: Number(p.stock) || 0, dist: String(p.dist || ""), group: String(p.group || ""),
  supNo: String(p.supNo || ""), info: String(extra.info || "").slice(0, 300), active: p.active !== false, last: String(extra.last || "").slice(0, 80) });

async function load() {
  const sc = scStore(), meta = await sc.get("meta", { type: "json" }).catch(() => null);
  const now = Date.now();
  if (!meta || !meta.at || now - meta.at > 25 * 60000) kick(meta, now);       // list missing or old: ask for a refresh (does not wait)
  if (meta && meta.at) {
    if (cache.src === "kor" && cache.at === meta.at) return cache.list;
    const L = await sc.get("list", { type: "json" });
    if (L && L.items) {
      const list = Object.keys(L.items).map(id => { const p = L.items[id]; const codes = (p.codes || []).map(digits).filter(Boolean);
        return slim(id, p, codes, codes.slice(0, 8).map((c, i) => ({ code: c, label: i ? "UPC" : "Main", price: i ? 0 : Number(p.retail) || 0, units: 1 })), {}); });
      cache = { at: meta.at, list, src: "kor" }; return list;
    }
  }
  return loadMac(officeStore());
}
function kick(meta, now) {
  if (meta && meta.running && now - meta.running < 10 * 60000) return;
  if (meta && meta.errorAt && now - meta.errorAt < 5 * 60000) return;
  const base = process.env.URL || "https://beerdepotpewaukee.com";
  fetch(base + "/.netlify/functions/stockcheck-refresh-background", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pin: process.env.FOOD_PIN }) }).catch(() => {});
}
async function loadMac(st) {
  const idx = await readIdx(st), e = idx.products;
  if (!e) return [];
  if (cache.src === "mac" && cache.at === e.at) return cache.list;
  let text = ""; for (let i = 0; i < e.n; i++) text += await getChunk(st, "products", i);
  let P = {}; try { P = JSON.parse(text) || {}; } catch {}
  const list = [];
  for (const id of Object.keys(P)) {
    const p = P[id]; if (!p || typeof p !== "object" || p.pending && !p.name) continue;
    const codes = []; const add = c => { c = digits(c); if (c && !codes.includes(c)) codes.push(c); };
    add(p.upc); (Array.isArray(p.upcs) ? p.upcs : []).forEach(u => add(u && u.code));
    list.push(slim(id, p, codes, (Array.isArray(p.upcs) ? p.upcs : []).map(u => ({ code: digits(u.code), label: String(u.label || ""), price: Number(u.price) || 0, units: Number(u.units) || 1 })).filter(u => u.code).slice(0, 8), p));
  }
  cache = { at: e.at, list, src: "mac" };
  return list;
}
// How fast it sells: units sold in the last 28 days (register sales that reached the website), per week. Simple estimate for the phone page.
let salesCache = { at: 0, byPid: null, byKid: null };
async function salesRate() {
  if (salesCache.byPid && Date.now() - salesCache.at < 300000) return salesCache;
  const st = officeStore(), idx = await readIdx(st);
  const rd = async (key, fb) => { const e = idx[key]; if (!e) return fb; let s = ""; for (let i = 0; i < e.n; i++) s += await getChunk(st, key, i); try { return JSON.parse(s); } catch { return fb; } };
  const now = Date.now(), cut = now - 28 * 86400000, mk = d => "sales:" + d.getUTCFullYear() + "-" + String(d.getUTCMonth() + 1).padStart(2, "0");
  const months = [mk(new Date(now)), mk(new Date(cut))].filter((m, i, a) => a.indexOf(m) === i);
  const byPid = {}; let any = false;
  for (const m of months) for (const e of (await rd(m, [])) || []) {
    if (!e || e.voided || e.live === false) continue; const tt = Date.parse(e.at); if (!tt || tt < cut) continue;
    for (const l of e.lines || []) { if (!l || !l.pid || l.lotto) continue; const u = l.u != null ? Number(l.u) : (Number(l.qty) || 1) * (Number(l.units) || 1); if (u) { byPid[l.pid] = (byPid[l.pid] || 0) + u; any = true; } }
  }
  const RC = (await rd("orderRec", null)) || null, rec = RC && RC.r && typeof RC.r === "object" ? RC.r : null;
  const P = (await rd("products", {})) || {}, byKid = {};
  for (const k of Object.keys(P)) if (P[k] && P[k].kid) byKid[P[k].kid] = k;
  salesCache = { at: now, byPid, byKid, any, rec };
  return salesCache;
}
// Weeks of stock left and a recommended order (enough for about 4 weeks of selling, rounded up to whole cases).
async function withForecast(items) {
  let S = null; try { S = await salesRate(); } catch { S = null; }
  return items.map(p => {
    const o = out(p); if (!S || !S.any) return o;
    const pid = S.byKid[p.id] || p.id, sold = S.byPid[pid] || 0, weekly = sold / 4;
    o.weekly = Math.round(weekly * 10) / 10;
    o.weeks = weekly > 0 ? Math.max(0, Math.round((p.stock || 0) / weekly * 10) / 10) : null;
    o.orderCases = S.rec && S.rec[pid] != null ? Number(S.rec[pid]) || 0 : null;   // same number as the Ordering screen
    return o;
  });
}
const out = p => ({ id: p.id, name: p.name, stock: p.stock, per: p.per, retail: p.retail, cost: p.cost, dist: p.dist, group: p.group, supNo: p.supNo, info: p.info, active: p.active, last: p.last, upcs: p.upcs });

export default async (req) => {
  if (req.method !== "POST") return json({ error: "Not allowed." }, 405);
  let b; try { b = await req.json(); } catch { return json({ error: "Bad request." }, 400); }
  const bad = await checkStockPin(pinStore(), b.pin);
  if (bad) return json({ error: bad.error }, bad.status);
  if (b.who || b.update) {   // owner and managers only: "Update the Back Office apps"
    const u = await pinUser(pinStore(), b.pin), ok = !!(u && (u.owner || u.boss));
    if (b.who) return json({ ok: true, canUpdate: ok });
    if (!ok) return json({ error: "Only the owner or a manager can do this." }, 403);
    if (b.update === "send") await sendUpdate(u.name);
    return json(Object.assign({ ok: true }, await cmdView()));
  }
  try {
    const list = await load();
    if (!list.length) return json({ ok: true, items: [], note: "The product list is being loaded from KORONA for the first time. Try again in a minute or two." });
    if (b.ping) return json({ ok: true, at: cache.at, items: [] });
    if (b.upc != null && digits(b.upc)) {
      const want = forms(b.upc); let hit = list.filter(p => p.keys.some(k => want.has(k)));
      if (!hit.length) { const w = [...want][0]; hit = list.filter(p => p.codes.some(c => c.endsWith(w) || w.endsWith(c.replace(/^0+/, "")) && c.length > 6)); }
      return json({ ok: true, at: cache.at, items: await withForecast(hit.slice(0, 5)) });
    }
    const q = String(b.q || "").toUpperCase().replace(/[^A-Z0-9 ]/g, " ").split(/\s+/).filter(Boolean).slice(0, 6);
    if (!q.length) return json({ ok: true, items: [] });
    if (q.length === 1 && /^\d{4,}$/.test(q[0])) { const w = q[0]; const hit = list.filter(p => p.codes.some(c => c.includes(w))).slice(0, 20); return json({ ok: true, at: cache.at, items: await withForecast(hit) }); }
    const hit = list.filter(p => q.every(w => p.up.includes(w)));
    hit.sort((a, c) => (c.active - a.active) || (a.up.startsWith(q[0]) ? 0 : 1) - (c.up.startsWith(q[0]) ? 0 : 1) || a.up.length - c.up.length);
    return json({ ok: true, at: cache.at, items: await withForecast(hit.slice(0, 25)), more: hit.length > 25 });
  } catch (e) { return json({ error: "Something went wrong. Try again." }, 500); }
};
export const config = { path: "/api/stockcheck" };
