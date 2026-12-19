// Keeps the website's sales history in step with KORONA on its own (no Mac needed).
// Reads KORONA receipts with the read-only website login (needs "Show Sales Data" + "Show Point of Sale" on that KORONA API user),
// turns them into the same sales entries the Mac makes (same code as support.js applyReceipts) and saves them into the shared
// Back Office store as sales:YYYY-MM, so Analytics, Reports, Ordering and To Stock on the website have today's sales.
// Blob "receipts-sync" key "meta" {rev, at, made, error, running, first}. First run reads everything once (to learn the
// newest revision) but keeps only the last 4 days; the Mac's own upload still owns the older history. After that only new/changed receipts.
import { getStore } from "@netlify/blobs";
import { makeKorona } from "./office-kor.mjs";
import { officeStore, readIdx, getChunk, putChunk, CHUNK } from "./office-store.mjs";

export const rcStore = () => getStore({ name: "receipts-sync", consistency: "strong" });
const TZ = "America/Chicago";
const toCents = v => Math.round(Number(v) * 100);

async function readKey(st, idx, key, dflt) {
  const e = idx[key]; if (!e) return dflt;
  let text = ""; for (let i = 0; i < e.n; i++) text += await getChunk(st, key, i);
  try { const v = JSON.parse(text); return v == null ? dflt : v; } catch { return dflt; }
}
async function writeKey(st, key, value) {
  const text = JSON.stringify(value), n = Math.max(1, Math.ceil(text.length / CHUNK));
  for (let i = 0; i < n; i++) await putChunk(st, key, i, n, text.slice(i * CHUNK, (i + 1) * CHUNK), text.length);
}
// Parts of a time as the store sees it (Central time)
function central(d) {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(d), o = {};
  f.forEach(p => { o[p.type] = p.value; });
  return { y: o.year, m: o.month, d: o.day };
}

export function makeEntries(receipts, P, opts) {
  opts = opts || {};
  const kid = new Map(); Object.keys(P).forEach(q => { if (P[q] && P[q].kid) kid.set(P[q].kid, q); });
  const months = {}; let made = 0;
  for (const r of receipts) {
    if (!r.at) continue; const d = new Date(r.at); if (isNaN(d.getTime())) continue;
    if (opts.since && d.getTime() < opts.since) continue;
    const c = central(d), no = /^\d+$/.test(r.no) ? parseInt(r.no, 10) : r.no, mk = "sales:" + c.y + "-" + c.m;
    const ls = []; let S = 0, D = 0, cnt = 0;
    (r.items || []).forEach(i => {
      const pid = kid.get(i.pid), p = pid ? P[pid] : null; let cc = toCents(i.total); const lot = !!(p && p.lottery);
      if (!cc && p && !lot && i.qty > 0 && p.retail > 0) cc = Math.max(0, Math.round(p.retail * i.qty) - toCents(i.disc));
      S += cc; D += toCents(i.disc); if (!lot) cnt += i.qty > 0 ? i.qty : 0;
      ls.push({ qty: i.qty, name: i.name || (p && p.name) || "", detail: "", cents: cc, pid: pid || undefined, units: 1, tx: i.tax > 0, lotto: lot, txbl: i.tax > 0 || (!toCents(i.total) && !!(p && p.taxable !== false)), cashEx: cc, u: i.qty, grp: (p && p.group) || "Other", cost: p ? Math.round((p.cost || 0) * i.qty) : 0 });
    });
    let cashP = 0, cardP = 0, giftP = 0;
    (r.pays || []).forEach(y => { const amt = toCents(y.amount) - toCents(y.change || 0); if (/CASH/.test(y.kind)) cashP += amt; else if (/GIFT|VOUCHER|CARD_GIFT/.test(y.kind)) giftP += amt; else cardP += amt; });
    const total = toCents(r.total) || (cashP + cardP + giftP), tender = giftP && !cashP && !cardP ? "Gift card" : cashP && cardP ? "Split" : cashP ? "Cash" : "Credit";
    if (r.voided) continue;
    const e = { no, kor: true, korId: r.id, src: "KORONA", cashier: r.employee || "", cust: "", custName: "", taxEx: false, voided: false, at: d.toISOString(),
      time: d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: TZ }),
      date: d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: TZ }),
      tender, split: tender === "Split", cashPart: cashP, cardPart: cardP, lines: ls, itemCount: Math.round(cnt), sub: S, lotIn: 0, lotOut: 0, disc: D, tax: Math.max(0, total - (S - D)), adj: 0, round: 0, total, gift: giftP, gcNo: "", gcLeft: null, given: 0, change: 0 };
    (months[mk] = months[mk] || []).push(e); made++;
  }
  return { months, made };
}

export async function runReceiptsSync(fetchFn) {
  const rs = rcStore(), meta = (await rs.get("meta", { type: "json" })) || {};
  const first = !meta.rev;
  const k = makeKorona({ fetch: fetchFn });
  const data = await k.pullReceipts(first ? {} : { sinceRevision: meta.rev });
  const st = officeStore(); let idx = await readIdx(st);
  const P = (await readKey(st, idx, "products", null)) || {};
  const { months, made } = makeEntries(data.receipts || [], P, first ? { since: Date.now() - 4 * 86400000 } : {});
  let replaced = 0;
  for (const mk of Object.keys(months)) {
    idx = await readIdx(st);
    const cur = await readKey(st, idx, mk, []), nos = {}; months[mk].forEach(e => { nos[String(e.no)] = 1; });
    const keep = cur.filter(e => { if (e && e.kor && nos[String(e.no)]) { replaced++; return false; } return true; });
    await writeKey(st, mk, keep.concat(months[mk]));
  }
  const out = { rev: data.maxRevision || meta.rev || 0, at: Date.now(), made, replaced, got: (data.receipts || []).length, running: 0, error: "", firstAt: meta.firstAt || (first ? Date.now() : 0) };
  await rs.setJSON("meta", out);
  return out;
}
