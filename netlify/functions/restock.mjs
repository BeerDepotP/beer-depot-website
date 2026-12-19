// "To Stock" list on the Stock Check page (beerdepotpewaukee.com/stock).
// POST /api/restock { pin, action: list | done {id} | doneGroup {group} }. Any good PIN works.
// Sales come from the Mac register (Blobs "beer-depot-office" keys sales:YYYY-MM, uploaded by the Mac within about 5 minutes).
// Every sold item (not beer, RTD, soda, mixers, energy) is listed with how many sold since someone last tapped Stocked.
// Tapping Stocked saves the time in Blob "restock" {done:{pid:iso}} (store "stockcheck"); only sales after that time count again.
import { checkStockPin, json } from "../lib/pin.mjs";
import { officeStore, pinStore, readIdx, getChunk } from "../lib/office-store.mjs";
import { scStore } from "../lib/stockcheck-sync.mjs";

// The list starts over every night at midnight store time (Central): only today's sales count.
const startOfToday = (now) => { const f = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", hour12: false, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }); const o = {}; f.formatToParts(new Date(now)).forEach(x => { o[x.type] = x.value; });
  const asUtc = Date.UTC(+o.year, +o.month - 1, +o.day, (+o.hour) % 24, +o.minute, +o.second); const offset = asUtc - Math.floor(now / 1000) * 1000; return Date.UTC(+o.year, +o.month - 1, +o.day) - offset; };
// Groups that never show here (matched anywhere in the group name, any capitals).
const SKIP = /beer|rtd|ready[- ]to[- ]drink|soda|tonic|mixer|energy|\bice\b|candy|candies|ice ?cream|chips?|frito|snacks?|\bfood|cig|tobacco|nicotine|pouch/i;
// Small and big bottle sizes that never show here (found in the product name).
// Products that never show, by name (any group): cigarettes and cigars, crullers, milk, peanuts and snacks, Pernat's and Northern Trails beef sticks, cheese, gyro, ham and pulled pork sandwiches.
const SKIP_NAME = /cigar|cigarette|\bcigs?\b|crullers?|\bmilk\b|peanuts?|snacks?|beef\s*sticks?|pernat|northern\s*trails?|cheese|cheddar|gyros?|\bham\b|pulled\s*pork/i;
const SKIP_SIZE = /(^|[^0-9.])(50|100|200|375)\s*-?\s*ml\b|(^|[^0-9.])10(\.0)?\s*-?\s*l(iter|itre)?\b/i;

async function readKey(st, idx, key, fallback) {
  const e = idx[key]; if (!e) return fallback;
  let t = ""; for (let i = 0; i < e.n; i++) t += await getChunk(st, key, i);
  try { return JSON.parse(t); } catch { return fallback; }
}
const monthKey = d => "sales:" + d.getUTCFullYear() + "-" + String(d.getUTCMonth() + 1).padStart(2, "0");

export default async (req) => {
  if (req.method !== "POST") return json({ error: "Not allowed." }, 405);
  let b; try { b = await req.json(); } catch { return json({ error: "Bad request." }, 400); }
  b = b || {};
  const bad = await checkStockPin(pinStore(), b.pin);
  if (bad) return json({ error: bad.error }, bad.status);
  try {
    const sc = scStore();
    let R = await sc.get("restock", { type: "json" }).catch(() => null); R = R || {}; R.done = R.done || {};
    const st = officeStore(), idx = await readIdx(st);
    const now = Date.now(); let R0 = Date.parse(R.clearedAt) || 0; const cut = Math.max(startOfToday(now), R0);
    const prods = (await readKey(st, idx, "products", {})) || {};
    const months = [monthKey(new Date(now)), monthKey(new Date(cut))].filter((m, i, a) => a.indexOf(m) === i);
    // pid -> sold times
    const sold = {};
    for (const m of months) {
      const L = (await readKey(st, idx, m, [])) || [];
      for (const e of Array.isArray(L) ? L : []) {
        if (!e || e.voided || e.live === false) continue;
        const t = Date.parse(e.at); if (!t || t < cut) continue;
        for (const l of e.lines || []) {
          if (!l || !l.pid || l.lotto) continue;
          const u = l.u != null ? Number(l.u) : (Number(l.qty) || 1) * (Number(l.units) || 1);
          if (!u) continue;
          (sold[l.pid] = sold[l.pid] || []).push({ t, u, grp: l.grp, name: l.name });
        }
      }
    }
    const idOf = x => String(x || "");
    const cleared = async (ids, now2) => { for (const i of ids) R.done[i] = new Date(now2).toISOString(); // keep the file small
      for (const k of Object.keys(R.done)) if (Date.parse(R.done[k]) < startOfToday(now2)) delete R.done[k]; await sc.setJSON("restock", R); };
    const rows = [];
    for (const pid of Object.keys(sold)) {
      const p = prods[pid] || {}, grp = String(p.group || sold[pid][0].grp || "Other"), name = String(p.name || sold[pid][0].name || "");
      if (SKIP.test(grp) || SKIP_NAME.test(name) || SKIP_SIZE.test(name) || p.active === false || !name) continue;
      rows.push({ id: pid, name, group: grp, stock: Number(p.stock) || 0, per: Number(p.per) || 1, sold: 0, last: 0 });
    }
    const byId = {}; rows.forEach(r => { byId[r.id] = r; });
    if (b.action === "done" && byId[idOf(b.id)]) { await cleared([idOf(b.id)], now); }
    else if (b.action === "clearAll") { R.clearedAt = new Date(now).toISOString(); R.done = {}; await sc.setJSON("restock", R); R0 = now; }
    else if (b.action === "doneGroup") { await cleared(rows.filter(r => r.group === String(b.group)).map(r => r.id), now); }
    const out = [];
    for (const r of rows) {
      const dn = Math.max(Date.parse(R.done[r.id]) || 0, R0); let n = 0, last = 0;
      for (const s of sold[r.id]) if (s.t > dn) { n += s.u; if (s.t > last) last = s.t; }
      if (n > 0) { r.sold = n; r.last = last; out.push(r); }
    }
    const groups = {};
    for (const r of out) (groups[r.group] = groups[r.group] || []).push(r);
    const list = Object.keys(groups).sort().map(g => ({ group: g, items: groups[g].sort((a, c) => c.last - a.last).map(r => ({ id: r.id, name: r.name, sold: r.sold, stock: r.stock, last: r.last })) }));
    return json({ ok: true, groups: list, at: idx["sales:" + new Date(now).toISOString().slice(0, 7)] ? idx["sales:" + new Date(now).toISOString().slice(0, 7)].at : 0, count: out.length });
  } catch (e) { return json({ error: "Something went wrong. Try again." }, 500); }
};
export const config = { path: "/api/restock" };
