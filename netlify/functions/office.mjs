// Back Office (office.beerdepotpewaukee.com): the same Receive and Order screens as the Mac POS, running in a browser.
// Owner PIN only. POST /api/office { pin, action, ... }
//   load                      -> { keys:{name:text}, rest:[{key,n}] }       POS data (small keys inline, big ones fetched in pieces)
//   get {key,i} / put {key,i,n,len,text} / del {key}
//   kor {fn:"info"|"editInfo"|"editReq", arg}   KORONA calls that finish fast (editReq can only touch stock receipts and products, never book)
//   photo-put {id,b64} / photo-get {id}       invoice photos (own store, one small JPEG each)
//   print-add {tags,w,h} / print-status / print-poll {printer} / print-done {id,ok,error} / print-clear   price tags for the store printer (the Windows program tools/store-printer polls this)
//   inv-info                                    is the Anthropic key set up
//   job-in {id,i,text} / job-status {id} / job-get {id,i} / job-drop {id}   long jobs (run by office-job-background)
import { getStore } from "@netlify/blobs";
import { checkPin, pinUser, json, needsCode, CODE_MSG } from "../lib/pin.mjs";
import { makeKorona } from "../lib/office-kor.mjs";
import { makeInvoice } from "../lib/office-inv.mjs";
import { sendUpdate, readCmd, seen, ack, backupReport, view as cmdView } from "../lib/remote-cmd.mjs";
import * as comps from "../lib/computers.mjs";
import * as terms from "../lib/terminals.mjs";
import { tooMany } from "../lib/throttle.mjs";
import { refreshSaved } from "./stock.mjs";
import { okStore, sfx, officeStore, pinStore, keyName, readIdx, putChunk, getChunk, readHist, snapshotKey, restoreVersion, delKey, putJobPiece, getJobPiece, getJobMeta, dropJob, okId } from "../lib/office-store.mjs";

// A saved piece of data never changes under the same version number, so the browser may keep it: reading one piece with GET
// (version in the address, sign-in in a header) lets every back office screen after the first one skip the download.
let liteCache = { at: 0, text: "", total: 0 };
// In use = marked active, or has stock on hand (items that do not track inventory follow their own active setting), or still new on a receipt.
const isLive = (p) => !!p && (p.active !== false || (p.track !== false && Number(p.stock) > 0) || !!p.pend || !!p.pending);
export default async (req) => {
  const r = await handle(req);
  if (req.method === "GET" && r.status === 200) { const h = new Headers(r.headers); h.set("Cache-Control", "private, max-age=31536000, immutable"); return new Response(r.body, { status: 200, headers: h }); }
  return r;
};

async function handle(req) {
  if (req.method !== "POST" && req.method !== "GET") return json({ error: "Not allowed." }, 405);
  let b;
  if (req.method === "GET") {
    const q = new URL(req.url).searchParams;
    if (!q.get("key") || !q.get("v")) return json({ error: "Bad request." }, 400);
    b = { action: "get", key: q.get("key"), i: Number(q.get("i")) || 0, store: q.get("s") || "1", pin: req.headers.get("x-bd-pin") || "" };
  } else { try { b = await req.json(); } catch { return json({ error: "Bad request." }, 400); } }
  // Roles: Owner and Managers can change things (save data, send receipts and stock changes to KORONA); Staff with the
  // "Back Office (View Only)" tab can only look. Only the Owner can start the automatic sales pull by hand.
  // A computer asks to be approved (or asks where it stands). It has no key yet, so this is the one action that needs no sign-in.
  // A computer that shows the owner PIN is already trusted and is approved at once (this moves the Mac and Windows apps over without any step).
  if (b.action === "dev-request") {
    let owner = false;
    if (b.pin) { const pb = await checkPin(pinStore(), b.pin, "owner"); if (!pb) { const w = await pinUser(pinStore(), b.pin); owner = !!(w && w.owner && !needsCode(w)); } }
    if (!owner && await tooMany(getStore({ name: "beer-depot-computers", consistency: "strong" }), "devreq", 40, 3600000)) return json({ error: "Too many tries. Wait a while." }, 429);
    try { const r = await comps.request({ deviceId: b.deviceId, name: b.name, device: b.device, owner }); return json(r, r.ok ? 200 : 400); } catch (e) { return json({ error: "Could not reach the list. Try again." }, 500); }
  }
  // A computer with its own key is checked first: turned Off means no sync and no Back Office (the register on that computer is not affected).
  let who, devAuth = null;
  if (b.dkey) {
    devAuth = await comps.auth(b.dkey);
    if (!devAuth.ok) return json({ error: devAuth.error, off: !!devAuth.off, state: devAuth.state }, 403);
    who = { boss: true, device: devAuth.id };
  } else {
    const bad = await checkPin(pinStore(), b.pin, ["boss", "officeview"]);
    if (bad) return json({ error: bad.error }, bad.status);
    who = await pinUser(pinStore(), b.pin);
  }
  const canWrite = !!(who && (who.owner || who.boss));
  if (needsCode(who)) return json({ error: CODE_MSG }, 403);
  const store = okStore(b.store), st = officeStore(store), a = b.action;
  const VIEW = ["ping", "products-lite", "hist", "versions", "load", "get", "photo-get", "inv-info", "print-status", "update-status", "rc-status", "job-status", "job-get"];
  if (!canWrite && !VIEW.includes(a) && !(a === "kor" && (b.fn === "info" || b.fn === "editInfo"))) return json({ error: "This sign-in can only look. Ask the owner or a manager to make changes." }, 403);
  if (a === "rc-run" && !(who && who.owner)) return json({ error: "Only the owner can do that." }, 403);
  try {
    if (a === "ping") return json({ ok: true });
    if (typeof a === "string" && a.startsWith("print-")) {
      const ps = getStore({ name: "beer-depot-print" + sfx(store), consistency: "strong" });
      const q = (await ps.get("queue", { type: "json" })) || {}; q.jobs = Array.isArray(q.jobs) ? q.jobs : []; q.agent = q.agent || null;
      const now = Date.now(), save = () => ps.setJSON("queue", q);
      q.jobs = q.jobs.filter((j) => now - j.at < 3 * 86400000 || j.status === "waiting").slice(-40);
      const view = () => ({ ok: true, agent: q.agent ? { at: q.agent.at, printer: q.agent.printer || "", found: q.agent.found !== false, name: q.agent.name || "" } : null, jobs: q.jobs.map((j) => ({ id: j.id, at: j.at, n: j.tags.length, status: j.status, error: j.error || "" })).reverse().slice(0, 10) });
      if (a === "print-add") {
        const tags = Array.isArray(b.tags) ? b.tags.slice(0, 400) : []; if (!tags.length) return json({ error: "No tags to print." }, 400);
        const clean = tags.map((t) => ({ name: String(t.name || "").slice(0, 120), cash: String(t.cash || "").slice(0, 16), credit: String(t.credit || "").slice(0, 16), dist: String(t.dist || "").slice(0, 40), code: String(t.code || "").replace(/[^0-9A-Za-z \-\.]/g, "").slice(0, 40), label: String(t.label || "").slice(0, 40), bar: !!t.bar, style: t.style === "scan" ? "scan" : "price" }));
        q.jobs.push({ id: "j" + now.toString(36) + Math.random().toString(36).slice(2, 6), at: now, status: "waiting", tags: clean, w: Number(b.w) > 0.3 && Number(b.w) < 12 ? Number(b.w) : 2.25, h: Number(b.h) > 0.3 && Number(b.h) < 12 ? Number(b.h) : 1.25 });
        await save(); return json(view());
      }
      if (a === "print-status") return json(view());
      if (a === "print-clear") { q.jobs = q.jobs.filter((j) => j.status === "waiting" || j.status === "sent"); await save(); return json(view()); }
      if (a === "print-poll") {
        q.agent = { at: now, printer: String(b.printer || "").slice(0, 120), found: b.found !== false, name: String(b.name || "").slice(0, 60) };
        const out = []; if (b.found !== false) q.jobs.forEach((j) => { if (j.status === "waiting" || (j.status === "sent" && !j.done && now - (j.sentAt || 0) > 120000 && (j.tries || 0) < 3)) { j.status = "sent"; j.sentAt = now; j.tries = (j.tries || 0) + 1; out.push({ id: j.id, tags: j.tags, w: j.w, h: j.h }); } });
        await save(); return json({ ok: true, jobs: out });
      }
      if (a === "print-done") { const j = q.jobs.find((x) => x.id === b.id); if (j) { j.done = true; j.status = b.ok ? "printed" : "failed"; j.error = b.ok ? "" : String(b.error || "").slice(0, 200); await save(); } return json({ ok: true }); }
      return json({ error: "Unknown print action." }, 400);
    }
    if (a === "rc-status") { const m = (await getStore({ name: "receipts-sync", consistency: "strong" }).get("meta", { type: "json" })) || {}; return json({ ok: true, meta: m }); }
    if (a === "rc-run") { const base = process.env.URL || process.env.DEPLOY_PRIME_URL || "https://beerdepotpewaukee.com"; await fetch(base + "/.netlify/functions/receipts-refresh-background", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pin: b.pin }) }); return json({ ok: true }); }
    if (a === "update-send") { await sendUpdate("Back Office", b.target); return json(await cmdView()); }
    if (a === "update-status") { const cv = await cmdView(); cv.computers = (await comps.view().catch(() => ({ computers: [] }))).computers; return json(cv); }
    // Card terminals and per-computer status. A computer asks for its own terminal and reports how it is doing; the owner edits the list.
    if (a === "term-mine") { if (!devAuth) return json({ error: "Only an approved computer can ask." }, 403); return json({ ok: true, ...(await terms.mine(devAuth.id)) }); }
    if (a === "dev-status") {
      if (!devAuth) return json({ error: "Only an approved computer can report." }, 403);
      const r = b.rep && typeof b.rep === "object" ? b.rep : {}, n = (x) => Number(x) || 0, t = (x) => String(x || "").slice(0, 120);
      await comps.report(devAuth.id, { sync: r.sync ? { at: n(r.sync.at), ok: r.sync.ok !== false, err: t(r.sync.err) } : undefined, term: r.term ? { id: t(r.term.id), name: t(r.term.name), at: n(r.term.at), ok: r.term.ok !== false, err: t(r.term.err) } : undefined });
      return json({ ok: true });
    }
    if (typeof a === "string" && a.startsWith("term-")) {
      if (!(who && who.owner)) return json({ error: "Only the owner can do that." }, 403);
      const by = "Owner";
      if (a === "term-list") return json({ ok: true, ...(await terms.view()) });
      if (a === "term-save") { const r = await terms.save(b.t, by); return r.error ? json(r, 400) : json({ ok: true, ...(await terms.view()) }); }
      if (a === "term-del") { const r = await terms.del(String(b.id || ""), by); return r.error ? json(r, 400) : json({ ok: true, ...(await terms.view()) }); }
      if (a === "term-printer") { const r = await terms.setPrinter(b.computerId, b.name, by, b.computerName); return r.error ? json(r, 400) : json({ ok: true, ...(await terms.view()) }); }
      if (a === "term-drawer") { const r = await terms.setDrawer(b.computerId, b.on !== false, b.pin, by, b.computerName); return r.error ? json(r, 400) : json({ ok: true, ...(await terms.view()) }); }
      if (a === "term-assign") { const r = await terms.assign(b.computerId, b.terminalId, by, b.computerName); return r.error ? json(r, 400) : json({ ok: true, ...(await terms.view()) }); }
      return json({ error: "Unknown action." }, 400);
    }
    if (a === "backup-report") {
      await backupReport(b.device, b.ok, b.msg, b.keys, b.places);
      if (devAuth && b.rep && Array.isArray(b.rep.printers)) { try { await terms.reportPrinters(devAuth.id, b.rep.printers); } catch (e) { /* next time */ } }
      if (devAuth && b.rep && typeof b.rep === "object") { const r = b.rep, n = (x) => Number(x) || 0, t = (x) => String(x || "").slice(0, 120); await comps.report(devAuth.id, { loc: r.loc ? { at: n(r.loc.at), ok: r.loc.ok !== false, err: t(r.loc.err) } : undefined, xb: r.xb ? { at: n(r.xb.at), ok: r.xb.ok !== false, err: t(r.xb.err), set: !!r.xb.set } : undefined, web: r.web ? { at: n(r.web.at), ok: r.web.ok !== false, err: t(r.web.err), two: !!r.web.two } : undefined }); }
      return json({ ok: true });
    }
    if (typeof a === "string" && a.startsWith("dev-")) {
      if (!(who && who.owner)) return json({ error: "Only the owner can do that." }, 403);
      if (a === "dev-list") return json({ ok: true, computers: await comps.list() });
      if (a === "dev-approve") { const r = await comps.approve(String(b.id || ""), b.name); return json(r ? { ok: true, computers: await comps.list() } : { error: "Not found." }, r ? 200 : 404); }
      if (a === "dev-set") { await comps.setOn(String(b.id || ""), !!b.on); return json({ ok: true, computers: await comps.list() }); }
      if (a === "dev-no") { const r = await comps.setNo(String(b.id || ""), b.no); if (!r.ok) return json({ error: r.error }, 400); return json({ ok: true, swapped: r.swapped || "", computers: await comps.list() }); }
      if (a === "dev-rename") { await comps.rename(String(b.id || ""), b.name); return json({ ok: true, computers: await comps.list() }); }
      if (a === "dev-remove") { await comps.remove(String(b.id || "")); return json({ ok: true, computers: await comps.list() }); }
      return json({ error: "Unknown action." }, 400);
    }
    if (a === "update-ack") { await ack(b.device, b.id, b.ok, b.msg, b.ver); return json({ ok: true }); }
    if (a === "versions") { await seen(b.device).catch(() => {}); let cmd = await readCmd().catch(() => null); if (cmd && cmd.target && devAuth && devAuth.id !== cmd.target) cmd = null; const idx = await readIdx(st), v = {}; for (const k of Object.keys(idx)) v[k] = { at: idx[k].at || 0, n: idx[k].n, len: idx[k].len }; const out = { v, cmd }; if (b.devs) { out.devs = await cmdView().catch(() => null); if (out.devs) out.devs.computers = (await comps.view().catch(() => ({ computers: [] }))).computers; } if (devAuth) { if (b.rc) await comps.noteRc(devAuth.id, b.rc).catch(() => {}); const di = await comps.infoOf(devAuth.id).catch(() => ({})); out.dev = { id: devAuth.id, name: devAuth.name, on: true, no: di.no || 0, floor: di.floor || 0 }; } return json(out); }
    if (a === "load") {
      const idx = await readIdx(st), keys = {}, rest = []; let used = 0;
      for (const k of Object.keys(idx)) {
        const m = idx[k];
        if (b.lite) rest.push({ key: k, n: m.n }); /* lite: only the list; the screen reads each piece itself (kept by the browser) */
        else if (m.n === 1 && used + m.len <= 4 * 1024 * 1024) { keys[k] = await getChunk(st, k, 0); used += m.len; }
        else rest.push({ key: k, n: m.n });
      }
      const at = {}; for (const k of Object.keys(idx)) at[k] = idx[k].at || 0;
      return json({ keys, rest, at });
    }
    // Light copy of the product list for the web Back Office: only products that are in use (active, or tracked with stock on hand, or new on a receipt). Inactive ones stay on the server.
    if (a === "products-lite" || a === "products-patch") {
      const idx = await readIdx(st), m = idx.products;
      const readFull = async () => { if (!m || !m.n) return {}; let t = ""; for (let i = 0; i < m.n; i++) t += await getChunk(st, "products", i); try { return JSON.parse(t || "{}") || {}; } catch { return null; } };
      if (a === "products-lite") {
        if (liteCache.at === (m ? m.at : 0) && liteCache.text) return json({ text: liteCache.text, at: liteCache.at, total: liteCache.total });
        const full = await readFull(); if (full === null) return json({ error: "The product list could not be read." }, 500);
        const keep = {}; let total = 0; for (const k of Object.keys(full)) { total++; if (isLive(full[k])) keep[k] = full[k]; }
        liteCache = { at: m ? m.at : 0, text: JSON.stringify(keep), total };
        return json({ text: liteCache.text, at: liteCache.at, total });
      }
      // Patch: only the products this screen changed are sent. They are merged into the full list on the server, so inactive products are never lost.
      const full = await readFull(); if (full === null) return json({ error: "The product list could not be read, nothing was saved." }, 500);
      const set = b.set && typeof b.set === "object" ? b.set : {}, del = Array.isArray(b.del) ? b.del : [];
      let n1 = 0; for (const k of Object.keys(set)) { if (set[k] && typeof set[k] === "object") { full[k] = set[k]; n1++; } }
      for (const k of del) delete full[String(k)];
      const text = JSON.stringify(full), CH = 3 * 1024 * 1024, n = Math.max(1, Math.ceil(text.length / CH));
      if (m && m.len > 100000 && text.length < m.len * 0.5) return json({ error: "That would make the product list much smaller, so it was not saved." }, 422);
      await snapshotKey(st, "products").catch(() => {});
      let at = 0; for (let i = 0; i < n; i++) at = (await putChunk(st, "products", i, n, text.slice(i * CH, (i + 1) * CH), text.length)) || at;
      liteCache = { at: 0, text: "", total: 0 };
      return json({ ok: true, at, changed: n1 });
    }
    if (a === "get") return json({ text: await getChunk(st, b.key, b.i) });
    if (a === "put") {
      // b.base = the version this device last saw. If someone else saved since, refuse (unless b.force) so nothing is overwritten quietly.
      if ((Number(b.i) || 0) === 0 && b.base != null && !b.force) {
        const idx = await readIdx(st), cur = (idx[keyName(b.key)] || {}).at || 0;
        if (cur !== Number(b.base)) return json({ conflict: true, at: cur, error: "Changed on another device." }, 409);
      }
      if ((Number(b.i) || 0) === 0) {
        // Safety: a big record that suddenly shrinks to under half is refused (a wrong or empty copy); the computer is told and the good copy stays.
        const m = (await readIdx(st))[keyName(b.key)];
        if (m && m.len > 100000 && Number(b.len) < m.len * 0.5 && !b.okShrink) return json({ shrink: true, error: "That copy of " + keyName(b.key) + " is much smaller than the one on the website, so it was not saved." }, 422);
        await snapshotKey(st, b.key).catch(() => {});
      }
      const at = await putChunk(st, b.key, b.i, b.n, b.text, b.len);
      // "Sync now" on the Mac, Windows or website saves a small 'syncKick' note: refresh Stock Check, the customer website's stock and the register receipts too.
      if (keyName(b.key) === "syncKick" && Number(b.i) === Number(b.n) - 1) {
        const base = process.env.URL || process.env.DEPLOY_PRIME_URL || "https://beerdepotpewaukee.com", hd = { "Content-Type": "application/json" }, body = JSON.stringify({ pin: process.env.FOOD_PIN });
        await Promise.race([Promise.allSettled([
          fetch(base + "/.netlify/functions/stockcheck-refresh-background", { method: "POST", headers: hd, body }),
          fetch(base + "/.netlify/functions/receipts-refresh-background", { method: "POST", headers: hd, body }),
          refreshSaved(),
        ]), new Promise(r => setTimeout(r, 25000))]);
      }
      return json({ ok: true, at });
    }
    if (a === "hist") { const h = await readHist(st); const o = {}; Object.keys(h).forEach(k => { o[k] = h[k].map(x => ({ at: x.at, len: x.len })); }); return json({ hist: o }); }
    if (a === "hist-restore") { if (!(who && (who.owner || who.boss))) return json({ error: "Only the owner or a manager can do that." }, 403); const at = await restoreVersion(st, b.key, b.at); return at ? json({ ok: true, at }) : json({ error: "That version is gone." }, 404); }
    if (a === "del") { await delKey(st, b.key); return json({ ok: true }); }
    if (a === "kor" && store !== "1") return json({ error: "This store does not use KORONA." }, 400);
    if (a === "kor") {
      const k = makeKorona({ fetch });
      if (b.fn === "info") return json(k.info());
      if (b.fn === "editInfo") return json(k.editInfo());
      if (b.fn === "editReq") {
        try { return json(Object.assign({ error: "" }, await k.editRequest(b.arg))); }
        catch (e) { return json({ ok: false, status: 0, body: null, error: String(e.message || e) }); }
      }
      return json({ error: "Unknown." }, 400);
    }
    if (a === "gh") { // the apps' updates: the website holds the read-only GitHub token; the app only asks for these exact paths
      const tok = (typeof process !== "undefined" && process.env && (process.env.GITHUB_READ_TOKEN || process.env.GH_READ_TOKEN)) || "";
      const pth = String(b.path || ""), R = "/repos/BeerDepotP/beer-depot-pos/";
      if (!(pth === R + "commits/main" || /^\/repos\/BeerDepotP\/beer-depot-pos\/contents\/app\?ref=[0-9a-f]{40}$/.test(pth) || /^\/repos\/BeerDepotP\/beer-depot-pos\/contents\/app\/[A-Za-z0-9_.-]+\?ref=[0-9a-f]{40}$/.test(pth))) return json({ error: "Not allowed." }, 400);
      if (!tok) return json({ error: "The website has no GitHub token yet. Add GITHUB_READ_TOKEN in Netlify." }, 503);
      const r = await fetch("https://api.github.com" + pth, { headers: { Authorization: "Bearer " + tok, "User-Agent": "beer-depot-website", "X-GitHub-Api-Version": "2022-11-28", Accept: b.raw ? "application/vnd.github.raw+json" : "application/vnd.github+json" } });
      if (!r.ok) return json({ status: r.status, error: "GitHub said " + r.status }, 200);
      if (b.raw) { const buf = Buffer.from(await r.arrayBuffer()); if (buf.length > 4200000) return json({ status: 413, error: "That file is too big to send." }, 200); return json({ status: 200, b64: buf.toString("base64") }); }
      return json({ status: 200, json: await r.json() });
    }
    if (a === "photo-put") { // invoice photos: one small JPEG each, kept apart from the shared records
      if (!okId(b.id) || typeof b.b64 !== "string" || b.b64.length > 3 * 1024 * 1024 || !/^[A-Za-z0-9+/=]+$/.test(b.b64)) return json({ error: "Bad photo." }, 400);
      await getStore({ name: "beer-depot-photos" + sfx(store), consistency: "strong" }).set(b.id, b.b64); return json({ ok: true });
    }
    if (a === "photo-get") {
      if (!okId(b.id)) return json({ error: "Bad photo." }, 400);
      const t = await getStore({ name: "beer-depot-photos" + sfx(store), consistency: "strong" }).get(b.id); return t ? json({ b64: t }) : json({ error: "That photo is not on the website." }, 404);
    }
    if (a === "inv-info") return json(makeInvoice({ fetch }).info());
    if (a === "job-in") { if (!okId(b.id)) return json({ error: "Bad job." }, 400); await putJobPiece(st, b.id, "in", b.i, b.text); return json({ ok: true }); }
    if (a === "job-status") { if (!okId(b.id)) return json({ error: "Bad job." }, 400); return json((await getJobMeta(st, b.id)) || { state: "queued" }); }
    if (a === "job-get") { if (!okId(b.id)) return json({ error: "Bad job." }, 400); return json({ text: await getJobPiece(st, b.id, "out", b.i) }); }
    if (a === "job-drop") { if (okId(b.id)) await dropJob(st, b.id); return json({ ok: true }); }
    return json({ error: "Unknown." }, 400);
  } catch (e) {
    return json({ error: String((e && e.message) || e) }, 500);
  }
};
export const config = { path: "/api/office" };
