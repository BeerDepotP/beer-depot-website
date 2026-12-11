// Stock Check (beerdepotpewaukee.com/stock): scan a UPC or type a name, see stock, cost, retail and item info.
// POST /api/stockcheck { pin, upc? , q? }. Any good PIN works (owner, manager or any staff login).
// Reads the POS product list that the Mac saves to the website ("products" in the Back Office store). Read only.
import { checkPin, json } from "../lib/pin.mjs";
import { officeStore, pinStore, readIdx, getChunk } from "../lib/office-store.mjs";

let cache = { at: -1, list: [] };
const digits = s => String(s || "").replace(/\D/g, "");
// A UPC-A (12) and the same code as EAN-13 (leading 0) are the same product; a check digit may or may not be typed.
const forms = c => { c = digits(c).replace(/^0+/, ""); const o = new Set(); if (!c) return o; o.add(c); if (c.length >= 12) o.add(c.slice(0, -1)); if (c.length <= 11) { /* typed without check digit */ } return o; };

async function load(st) {
  const idx = await readIdx(st), e = idx.products;
  if (!e) return [];
  if (cache.at === e.at) return cache.list;
  let text = ""; for (let i = 0; i < e.n; i++) text += await getChunk(st, "products", i);
  let P = {}; try { P = JSON.parse(text) || {}; } catch {}
  const list = [];
  for (const id of Object.keys(P)) {
    const p = P[id]; if (!p || typeof p !== "object" || p.pending && !p.name) continue;
    const codes = []; const add = c => { c = digits(c); if (c && !codes.includes(c)) codes.push(c); };
    add(p.upc); (Array.isArray(p.upcs) ? p.upcs : []).forEach(u => add(u && u.code));
    list.push({ id, name: String(p.name || ""), up: String(p.name || "").toUpperCase(), codes, keys: codes.map(c => [...forms(c)]).flat(),
      upcs: (Array.isArray(p.upcs) ? p.upcs : []).map(u => ({ code: digits(u.code), label: String(u.label || ""), price: Number(u.price) || 0, units: Number(u.units) || 1 })).filter(u => u.code).slice(0, 8),
      retail: Number(p.retail) || 0, cost: Number(p.cost) || 0, per: Number(p.per) || 1, stock: Number(p.stock) || 0, dist: String(p.dist || ""), group: String(p.group || ""),
      supNo: String(p.supNo || ""), info: String(p.info || "").slice(0, 300), active: p.active !== false, last: String(p.last || "").slice(0, 80) });
  }
  cache = { at: e.at, list, upAt: e.at };
  return list;
}
const out = p => ({ id: p.id, name: p.name, stock: p.stock, per: p.per, retail: p.retail, cost: p.cost, dist: p.dist, group: p.group, supNo: p.supNo, info: p.info, active: p.active, last: p.last, upcs: p.upcs });

export default async (req) => {
  if (req.method !== "POST") return json({ error: "Not allowed." }, 405);
  let b; try { b = await req.json(); } catch { return json({ error: "Bad request." }, 400); }
  const bad = await checkPin(pinStore(), b.pin);
  if (bad) return json({ error: bad.error }, bad.status);
  try {
    const list = await load(officeStore());
    if (!list.length) return json({ ok: true, items: [], note: "The product list has not reached the website yet. Open the POS app on the Mac once so it can share it." });
    if (b.ping) return json({ ok: true, at: cache.at, items: [] });
    if (b.upc != null && digits(b.upc)) {
      const want = forms(b.upc); let hit = list.filter(p => p.keys.some(k => want.has(k)));
      if (!hit.length) { const w = [...want][0]; hit = list.filter(p => p.codes.some(c => c.endsWith(w) || w.endsWith(c.replace(/^0+/, "")) && c.length > 6)); }
      return json({ ok: true, at: cache.at, items: hit.slice(0, 5).map(out) });
    }
    const q = String(b.q || "").toUpperCase().replace(/[^A-Z0-9 ]/g, " ").split(/\s+/).filter(Boolean).slice(0, 6);
    if (!q.length) return json({ ok: true, items: [] });
    if (q.length === 1 && /^\d{4,}$/.test(q[0])) { const w = q[0]; const hit = list.filter(p => p.codes.some(c => c.includes(w))).slice(0, 20); return json({ ok: true, at: cache.at, items: hit.map(out) }); }
    const hit = list.filter(p => q.every(w => p.up.includes(w)));
    hit.sort((a, c) => (c.active - a.active) || (a.up.startsWith(q[0]) ? 0 : 1) - (c.up.startsWith(q[0]) ? 0 : 1) || a.up.length - c.up.length);
    return json({ ok: true, at: cache.at, items: hit.slice(0, 25).map(out), more: hit.length > 25 });
  } catch (e) { return json({ error: "Something went wrong. Try again." }, 500); }
};
export const config = { path: "/api/stockcheck" };
