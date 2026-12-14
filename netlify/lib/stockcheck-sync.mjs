// Keeps the Stock Check list in step with KORONA on its own (no Mac needed).
// Blobs store "stockcheck": "meta" {at, rev, pg, fullAt}, "list" {at, items:{koronaId: slim product}}.
// Most runs only read products changed since the last revision plus every stock level; once a day (or when empty) it reads everything.
import { getStore } from "@netlify/blobs";
import { makeKorona } from "./office-kor.mjs";
import { officeStore, readIdx, getChunk } from "./office-store.mjs";

export const scStore = () => getStore({ name: "stockcheck", consistency: "strong" });
const cents = v => Math.round(Number(v) * 100);

// Which KORONA price group is the shop price? Learn it from the Mac's copy (prices that match), else the group used most often.
async function learnGroup(products) {
  const tally = {};
  try {
    const st = officeStore(), idx = await readIdx(st), e = idx.products;
    if (e) {
      let text = ""; for (let i = 0; i < e.n; i++) text += await getChunk(st, "products", i);
      const P = JSON.parse(text) || {}, byNo = new Map(), byCode = new Map();
      for (const id of Object.keys(P)) { const p = P[id]; if (!p) continue; if (p.kno) byNo.set(String(p.kno), p); if (p.upc) byCode.set(String(p.upc), p); }
      for (const k of products) { const p = byNo.get(String(k.no)) || (k.codes || []).map(c => byCode.get(c)).find(Boolean); if (!p || !p.retail) continue; for (const x of k.prices || []) if (cents(x.v) === p.retail) { const key = String(x.pg); tally[key] = (tally[key] || 0) + 1; } }
    }
  } catch {}
  let best = null, bn = 0; for (const q of Object.keys(tally)) if (tally[q] > bn) { bn = tally[q]; best = q; }
  if (best == null) { const t2 = {}; for (const k of products) for (const x of k.prices || []) { const key = String(x.pg); t2[key] = (t2[key] || 0) + 1; } for (const q of Object.keys(t2)) if (t2[q] > bn) { bn = t2[q]; best = q; } }
  return best;
}
const priceOf = (k, pg) => {
  let c = (k.prices || []).filter(x => pg == null || String(x.pg) === pg).filter(x => !x.vf || Date.parse(x.vf) <= Date.now()).sort((a, b) => String(b.vf) < String(a.vf) ? -1 : 1);
  return c.length ? cents(c[0].v) : 0;
};

export async function runSync(fetchFn, force) {
  const st = scStore(), meta = (await st.get("meta", { type: "json" })) || {};
  const full = force || meta.cv !== 2 || !meta.fullAt || Date.now() - meta.fullAt > 20 * 3600000 || !meta.rev || !meta.count;
  const k = makeKorona({ fetch: fetchFn });
  const data = await k.pull(full ? {} : { sinceRevision: meta.rev });
  const old = full ? null : await st.get("list", { type: "json" });
  const items = (old && old.items) || {};
  const pg = full || meta.pg === undefined ? await learnGroup(data.products) : meta.pg;
  if (full) for (const id of Object.keys(items)) delete items[id];
  for (const p of data.products) {
    const sp = (p.sup || []).filter(x => x.name)[0], codes = (p.codes || []).slice().sort((a, b) => b.length - a.length);
    items[p.id] = { id: p.id, name: p.name, codes, retail: priceOf(p, pg), cost: p.cost > 0 ? cents(p.cost) : (sp && sp.v > 0 ? cents(sp.v) : 0), per: sp && sp.box > 1 ? Math.round(sp.box) : 1,
      dist: sp ? sp.name : "", group: p.group || "", supNo: sp && sp.code && String(sp.code).toUpperCase() !== "UNKNOWN" ? sp.code : "", active: p.active !== false, track: p.track !== false, no: p.no };
  }
  for (const id of Object.keys(items)) items[id].stock = Number(data.stocks[id]) || 0;
  const at = Date.now();
  await st.setJSON("list", { at, items });
  await st.setJSON("meta", { at, rev: data.maxRevision || meta.rev || 0, pg, fullAt: full ? at : meta.fullAt, cv: 2, count: Object.keys(items).length, changed: data.products.length, full });
  return { count: Object.keys(items).length, changed: data.products.length, full };
}
