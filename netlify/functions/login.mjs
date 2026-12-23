// Sign-in with a username and password (replaces typing a PIN on the web pages).
// POST /api/login { action, ... }
//   status                                   -> { ownerSet, pinOk }   (public; pinOk = the old PIN box may still be shown)
//   login { username, password, code? }      -> { token, name, owner, boss, tabs, days } | { needCode:true } | { error }
//   logout { token }
//   ownerSet { pin, username, password, name? }      owner only: make or change the owner's own sign-in
//   totpStart { pin } / totpConfirm { pin, code } / totpOff { pin, code }    owner only: the phone code
//   account { pin }                          owner only -> { username, totp }
// The owner has a phone code (authenticator app) once turned on. Managers and staff use just a username and password.
import { getStore } from "@netlify/blobs";
import { randomBytes, createHash } from "node:crypto";
import { visitorIp } from "../lib/throttle.mjs";
import { sendPush } from "../lib/push.mjs";
import { deviceLabel, checkPin, json, guardIp, hashPw, pwOk, okUsername, cleanUsername, newSession, endSession, pinUser, needsCode, CODE_MSG } from "../lib/pin.mjs";
import { newSecret, checkCode, otpUri } from "../lib/totp.mjs";

const DAYS_OWNER = 14, DAYS_STAFF = 30;

export default async (req) => {
  if (req.method !== "POST") return json({ error: "Not allowed." }, 405);
  const store = getStore({ name: "beer-depot", consistency: "strong" });
  let b; try { b = await req.json(); } catch { return json({ error: "Bad request." }, 400); }
  const a = b.action;
  const acc = (await store.get("owner-account", { type: "json" })) || null;
  const staff = ((await store.get("staff", { type: "json" })) || { members: [] }).members || [];

  if (a === "status") return json({ ownerSet: !!(acc && acc.pwHash), pinOk: !(acc && acc.pwHash) || staff.some(m => m.on !== false && !m.pwHash && m.hash) });

  if (a === "login") {
    const g = await guardIp(store);
    if (g.blocked) return json({ error: g.blocked.error }, g.blocked.status);
    const u = cleanUsername(b.username), pw = String(b.password || "").slice(0, 200);
    let kind = "", rec = null;
    if (acc && acc.pwHash && acc.username === u && acc.on !== false) { kind = "owner"; rec = acc; }
    else { const m = staff.find(x => x.username === u && x.pwHash && x.on !== false); if (m) { kind = "staff"; rec = m; } }
    const good = rec ? pwOk(pw, rec.pwSalt, rec.pwHash) : (hashPw(pw, "x".repeat(16)), false);   // same work whether or not the name exists
    if (!good) { await g.fail(); return json({ error: "Wrong username or password." }, 401); }
    const site = String(b.site || ""), codeFree = site === "tools" || site === "stock";   // the phone code is only asked on the Back Office
    let full = true;
    if (kind === "owner" && rec.totp && rec.totp.secret && codeFree && !b.code) full = false;
    else if (kind === "owner" && rec.totp && rec.totp.secret) {
      if (!b.code) return json({ needCode: true });
      const st = checkCode(rec.totp.secret, b.code, rec.totp.last);
      if (!st) { await g.fail(); return json({ error: "That code didn't work. Open your authenticator app and type the newest 6 numbers.", needCode: true }, 401); }
      rec.totp.last = st; await store.setJSON("owner-account", rec);
    }
    await g.clear();
    const days = kind === "owner" ? DAYS_OWNER : DAYS_STAFF;
    const ua = req.headers.get("user-agent") || "", ip = visitorIp();
    const s = await newSession(kind === "owner" ? "owner" : rec.id, rec.pwAt || 0, days, full, { ua, ip, site });
    const who = await pinUser(store, s.token);
    try {   // a person signing in on a device they have not used before: phone alert to the owner
      const uid = kind === "owner" ? "owner" : rec.id, fp = createHash("sha256").update(uid + "|" + deviceLabel(ua) + "|" + ua.slice(0, 120)).digest("hex").slice(0, 16);
      const kd = (await store.get("known-devices", { type: "json" })) || {}; const mine = Array.isArray(kd[uid]) ? kd[uid] : [];
      if (!mine.includes(fp)) { kd[uid] = [...mine, fp].slice(-30); await store.setJSON("known-devices", kd); await sendPush(["owner"], "New sign-in", (who.name || "Someone") + " signed in on a new device: " + deviceLabel(ua) + (site === "office" ? " (Back Office)" : site === "stock" ? " (Stock Check)" : " (Store Tools)") + ". Open Staff Logins to sign it out."); }
    } catch (e) { /* never block a sign-in */ }
    return json({ ok: true, token: s.token, days, name: who.name, owner: !!who.owner, full, boss: !!who.boss, tabs: who.tabs });
  }
  if (a === "logout") { if (b.token) await endSession(String(b.token)); return json({ ok: true }); }

  // everything below is owner only
  const bad = await checkPin(store, b.pin, "owner");
  if (bad) return json({ error: bad.error }, bad.status);
  if (needsCode(await pinUser(store, b.pin))) return json({ error: CODE_MSG }, 403);   // sign-in settings need the phone code
  const cur = acc || {};
  if (a === "account") return json({ ok: true, username: cur.username || "", set: !!cur.pwHash, totp: !!(cur.totp && cur.totp.secret) });
  if (a === "ownerSet") {
    const u = cleanUsername(b.username), pw = String(b.password || "");
    if (!okUsername(u)) return json({ error: "Username: 3 to 30 letters or numbers (no spaces)." }, 400);
    if (staff.some(m => m.username === u)) return json({ error: "Someone on your staff already uses that username." }, 400);
    if (pw.length < 12 || pw.length > 100) return json({ error: "Your password needs at least 12 characters. A few words in a row works well." }, 400);
    const salt = randomBytes(16).toString("hex");
    const n = Object.assign({}, cur, { username: u, name: String(b.name || cur.name || "Tyler").slice(0, 40), pwSalt: salt, pwHash: hashPw(pw, salt), pwAt: Date.now(), on: true });
    await store.setJSON("owner-account", n);
    const s = await newSession("owner", n.pwAt, DAYS_OWNER, true);   // changing the password ends every other sign-in; this one stays
    return json({ ok: true, token: s.token });
  }
  if (!cur.pwHash) return json({ error: "Set your username and password first." }, 400);
  if (a === "totpStart") {
    const secret = newSecret(); cur.totpPending = secret; await store.setJSON("owner-account", cur);
    return json({ ok: true, secret, uri: otpUri(secret, cur.username) });
  }
  if (a === "totpConfirm") {
    const st = checkCode(cur.totpPending, b.code, 0);
    if (!st) return json({ error: "That code didn't match. Type the newest 6 numbers from the app." }, 400);
    cur.totp = { secret: cur.totpPending, last: st }; delete cur.totpPending; await store.setJSON("owner-account", cur);
    return json({ ok: true });
  }
  if (a === "totpOff") {
    const st = checkCode(cur.totp && cur.totp.secret, b.code, cur.totp && cur.totp.last);
    if (!st) return json({ error: "Type the newest 6 numbers from your authenticator app to turn this off." }, 400);
    delete cur.totp; delete cur.totpPending; await store.setJSON("owner-account", cur);
    return json({ ok: true });
  }
  return json({ error: "Unknown." }, 400);
};

export const config = { path: "/api/login" };
