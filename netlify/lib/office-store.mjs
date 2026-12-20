// Back Office storage helpers (shared by office.mjs and office-job-background.mjs).
// POS data keys are saved as text in Blobs "beer-depot-office", cut into 3 MB pieces so big lists fit in one request.
import { getStore } from "@netlify/blobs";

export const CHUNK = 3 * 1024 * 1024;
// Store 1 keeps its original blob names; any other store ("2".."9") gets its own set, so nothing is ever mixed.
export const okStore = s => /^[1-9]$/.test(String(s || "1")) ? String(s || "1") : "1";
export const sfx = s => (okStore(s) === "1" ? "" : "-s" + okStore(s));
export const officeStore = (store) => getStore({ name: "beer-depot-office" + sfx(store), consistency: "strong" });
export const pinStore = () => getStore({ name: "beer-depot", consistency: "strong" });
// Key names are kept exactly as the POS uses them (they contain ":"); only the blob path is escaped.
export const keyName = k => String(k || "").slice(0, 120);
const safe = k => keyName(k).replace(/[^A-Za-z0-9_.\-]/g, c => "~" + c.charCodeAt(0).toString(16).padStart(2, "0"));

export async function readIdx(st) { return (await st.get("_idx", { type: "json" })) || {}; }

export async function putChunk(st, key, i, n, text, len) {
  key = keyName(key); i = Number(i) || 0; n = Math.max(1, Number(n) || 1);
  await st.set(`d/${safe(key)}/${i}`, String(text));
  if (i === n - 1) {
    const idx = await readIdx(st), old = idx[key] ? idx[key].n : 0;
    idx[key] = { n, len: Number(len) || 0, at: Date.now() };
    await st.setJSON("_idx", idx);
    for (let j = n; j < old; j++) await st.delete(`d/${safe(key)}/${j}`);
    return idx[key].at;
  }
  return 0;
}
// ---- Version history: before a key is overwritten, its current pieces are copied aside (at most one copy per 20 minutes), so a bad save can be rolled back.
const hsafe = k => safe(k);
export async function readHist(st) { return (await st.get("_hist", { type: "json" })) || {}; }
export async function snapshotKey(st, key, force) {
  key = keyName(key); const idx = await readIdx(st), m = idx[key]; if (!m || !m.n || !m.at) return false;
  const hist = await readHist(st), list = hist[key] || [];
  if (!force && list.length && Date.now() - list[0].at < 20 * 60 * 1000) return false; // newest copy is recent enough
  if (list.some(h => h.at === m.at)) return false;
  for (let j = 0; j < m.n; j++) await st.set(`h/${hsafe(key)}/${m.at}/${j}`, (await st.get(`d/${safe(key)}/${j}`)) || "");
  list.unshift({ at: m.at, n: m.n, len: m.len });
  const keep = (m.len || 0) > 1024 * 1024 ? 4 : 24;
  const gone = list.splice(keep);
  for (const g of gone) for (let j = 0; j < g.n; j++) await st.delete(`h/${hsafe(key)}/${g.at}/${j}`);
  hist[key] = list; await st.setJSON("_hist", hist); return true;
}
export async function restoreVersion(st, key, at) {
  key = keyName(key); const hist = await readHist(st), h = (hist[key] || []).find(x => x.at === Number(at)); if (!h) return 0;
  await snapshotKey(st, key, true).catch(() => {});
  const idx = await readIdx(st), old = idx[key] ? idx[key].n : 0;
  for (let j = 0; j < h.n; j++) await st.set(`d/${safe(key)}/${j}`, (await st.get(`h/${hsafe(key)}/${h.at}/${j}`)) || "");
  const now = Date.now(); idx[key] = { n: h.n, len: h.len, at: now }; await st.setJSON("_idx", idx);
  for (let j = h.n; j < old; j++) await st.delete(`d/${safe(key)}/${j}`);
  return now;
}
export async function getChunk(st, key, i) { return (await st.get(`d/${safe(key)}/${Number(i) || 0}`)) || ""; }
export async function delKey(st, key) {
  key = keyName(key); const idx = await readIdx(st), n = idx[key] ? idx[key].n : 0;
  for (let j = 0; j < n; j++) await st.delete(`d/${safe(key)}/${j}`);
  delete idx[key]; await st.setJSON("_idx", idx);
}

// Jobs: long work (reading a photo, syncing KORONA) runs in a background function. Input and result are cut into pieces too.
export async function putJobPiece(st, id, part, i, text) { await st.set(`job/${safe(id)}/${part}/${Number(i) || 0}`, String(text)); }
export async function getJobPiece(st, id, part, i) { return (await st.get(`job/${safe(id)}/${part}/${Number(i) || 0}`)) || ""; }
export async function setJobMeta(st, id, meta) { await st.setJSON(`job/${safe(id)}/meta`, Object.assign({ at: Date.now() }, meta)); }
export async function getJobMeta(st, id) { return await st.get(`job/${safe(id)}/meta`, { type: "json" }); }
export async function putJobResult(st, id, text) {
  const n = Math.max(1, Math.ceil(text.length / CHUNK));
  for (let i = 0; i < n; i++) await putJobPiece(st, id, "out", i, text.slice(i * CHUNK, (i + 1) * CHUNK));
  return n;
}
export async function dropJob(st, id) {
  const meta = await getJobMeta(st, id); id = safe(id);
  for (let i = 0; i < ((meta && meta.n) || 0); i++) await st.delete(`job/${id}/out/${i}`);
  for (let i = 0; i < ((meta && meta.inN) || 0); i++) await st.delete(`job/${id}/in/${i}`);
  await st.delete(`job/${id}/meta`);
}
export const okId = id => /^[A-Za-z0-9_-]{8,60}$/.test(String(id || ""));
