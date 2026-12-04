// Allocated Bourbon Club sign-ups.
// POST { email, of_age } adds a member to the "bourbon-club" list in Blobs.
// GET ?unsub=<token> removes a member (link in every email).
// POST { pin, action:"list" | "test" | "remove" | "sending" (on:true/false) } is for Store Tools.
// The weekly email itself is bourbon-club-weekly.mjs (Thursdays 5 PM Central).
import { getStore } from "@netlify/blobs";
import { randomBytes } from "node:crypto";
import { tooMany } from "../lib/throttle.mjs";
import { checkPin } from "../lib/pin.mjs";
import { storeInfo } from "../lib/info.mjs";
import { sendTest, sendClub, clubEmail, cleanContent, DEFAULTS, LIMITS } from "../lib/club-email.mjs";

const KEY = "bourbon-club";
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

const page = (msg) => new Response(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Bourbon Club</title>
<body style="font-family:Arial,sans-serif;background:#F3EBE2;color:#2B1B12;text-align:center;padding:60px 20px"><h1 style="color:#F26B1D">Bourbon Club</h1><p style="font-size:18px">${msg}</p>
<p><a href="/" style="color:#2B1B12;font-weight:bold">Back to The Beer Depot</a></p></body>`, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });

async function unsubscribe(token) {
  const store = getStore({ name: "beer-depot", consistency: "strong" });
  const list = (await store.get(KEY, { type: "json" })) || {};
  const hit = Object.keys(list).find(e => list[e].token === token);
  if (hit) { delete list[hit]; await store.setJSON(KEY, list); }
  return hit;
}

export default async (req) => {
  const unsub = new URL(req.url).searchParams.get("unsub");
  if (unsub) {
    await unsubscribe(unsub);
    return req.method === "POST" ? json({ ok: true }) : page("You're unsubscribed. You won't get any more Bourbon Club emails.");
  }
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  let b = {}; try { b = await req.json(); } catch {}
  if (b.action) return storeTools(b);
  if (b.website) return json({ ok: true });                       // bot trap field
  const email = String(b.email || "").trim().toLowerCase().slice(0, 200);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return json({ error: "Please enter a valid email address." }, 400);
  if (!b.of_age) return json({ error: "You must be 21 or older to join." }, 400);
  const store = getStore({ name: "beer-depot", consistency: "strong" });
  if (await tooMany(store, "club", 6, 3600000)) return json({ error: "Too many tries. Please try again in a little while." }, 429);
  const list = (await store.get(KEY, { type: "json" })) || {};
  if (!list[email]) {
    list[email] = { joined: new Date().toISOString(), token: randomBytes(12).toString("hex"), source: String(b.source || "website").replace(/[^a-z]/g, "").slice(0, 12) };
    await store.setJSON(KEY, list);
  }
  return json({ ok: true });
};

async function storeTools(b) {
  const store = getStore({ name: "beer-depot", consistency: "strong" });
  const bad = await checkPin(store, b.pin, "club", b);
  if (bad) return json({ error: bad.error }, bad.status);
  const list = (await store.get(KEY, { type: "json" })) || {};
  if (b.action === "remove") {
    const e = String(b.email || "").trim().toLowerCase();
    if (list[e]) { delete list[e]; await store.setJSON(KEY, list); }
  }
  if (b.action === "sending") {
    const cur = (await store.get("bourbon-club-settings", { type: "json" })) || {};
    await store.setJSON("bourbon-club-settings", { ...cur, sending: !!b.on, changed: new Date().toISOString() });
  }
  if (b.action === "schedule") {       // which day and time the weekly email goes out
    const day = Number(b.day), time = String(b.time || "");
    if (!(day >= 0 && day <= 6) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return json({ error: "Pick a day and a time." }, 400);
    const cur = (await store.get("bourbon-club-settings", { type: "json" })) || {};
    await store.setJSON("bourbon-club-settings", { ...cur, day, time });
  }
  if (b.action === "saveEmail") {      // the words in the weekly email (blank = standard wording)
    await store.setJSON("bourbon-club-email", cleanContent(b.content));
  }
  if (b.action === "previewEmail") {   // what the email would look like with these words
    const bottles = ["(Sample) Blanton's Single Barrel 750ml", "(Sample) Weller Special Reserve 750ml", "(Sample) Eagle Rare 10 Year 750ml"];
    return json({ html: clubEmail(bottles, "preview", b.content, await storeInfo(store)).html, subject: cleanContent(b.content).subject });
  }
  if (b.action === "extraList") {      // bottles in stock right now that can go in a one-time email
    const stock = await store.get("stock-latest", { type: "json" });
    const bottles = [...new Set((stock?.items || []).filter(it => it.allocated && it.inStock).map(it => it.name))].sort((x, y) => x.localeCompare(y));
    const log = (await store.get("bourbon-club-extra-sent", { type: "json" })) || [];
    return json({ bottles, count: Object.keys(list).length, log: log.slice(0, 5), email: cleanContent(await store.get("bourbon-club-email", { type: "json" })) });
  }
  if (b.action === "extraFind") {      // search every in-stock bottle on the site by name
    const stock = await store.get("stock-latest", { type: "json" });
    const words = String(b.q || "").toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return json({ names: [] });
    const names = [...new Set((stock?.items || []).filter(it => it.inStock && words.every(w => String(it.name || "").toLowerCase().includes(w))).map(it => it.name))].sort((x, y) => x.localeCompare(y)).slice(0, 12);
    return json({ names });
  }
  if (b.action === "extraSend") {      // one-time email with only the bottles picked (same look as the weekly one)
    const bottles = [...new Set((Array.isArray(b.bottles) ? b.bottles : []).map(x => String(x).replace(/[<>]/g, "").trim().slice(0, 120)).filter(Boolean))].slice(0, 40);
    if (!bottles.length) return json({ error: "Pick at least one bottle." }, 400);
    if (b.to) {                        // send only to one address as a test
      const to = String(b.to).trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(to)) return json({ error: "Enter the email to send the test to." }, 400);
      const saved = (await store.get("bourbon-club-email", { type: "json" })) || {}, ov = b.content && typeof b.content === "object" ? b.content : {};
      try { await sendTest(to, bottles, { ...saved, subject: ov.subject, heading: ov.heading, tagline: ov.tagline, top: ov.top }, await storeInfo(store)); } catch (e) { return json({ error: e.message }, 502); }
      return json({ ok: true, test: true });
    }
    const members = Object.entries(list);
    if (!members.length) return json({ error: "No members yet." }, 400);
    let sent = 0;
    const saved = (await store.get("bourbon-club-email", { type: "json" })) || {}, ov = b.content && typeof b.content === "object" ? b.content : {};
    const content = { ...saved, subject: ov.subject, heading: ov.heading, tagline: ov.tagline, top: ov.top };
    try { sent = await sendClub(members, bottles, content, await storeInfo(store)); } catch (e) { return json({ error: e.message }, 502); }
    const log = (await store.get("bourbon-club-extra-sent", { type: "json" })) || [];
    log.unshift({ at: new Date().toISOString(), sent, bottles });
    await store.setJSON("bourbon-club-extra-sent", log.slice(0, 20));
    return json({ ok: true, sent, bottles: bottles.length });
  }
  if (b.action === "test") {
    const to = String(b.to || "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(to)) return json({ error: "Enter the email to send the test to." }, 400);
    const stock = await store.get("stock-latest", { type: "json" });
    let bottles = [...new Set((stock?.items || []).filter(it => it.allocated && it.inStock).map(it => it.name))].sort((x, y) => x.localeCompare(y));
    if (!bottles.length) bottles = ["(Sample) Blanton's Single Barrel 750ml", "(Sample) Weller Special Reserve 750ml"];
    try { await sendTest(to, bottles, b.content ? cleanContent(b.content) : await store.get("bourbon-club-email", { type: "json" }), await storeInfo(store)); } catch (e) { return json({ error: e.message }, 502); }
    return json({ ok: true, bottles: bottles.length });
  }
  const members = Object.entries(list).map(([email, m]) => ({ email, joined: m.joined, source: m.source || "website" })).sort((x, y) => y.joined.localeCompare(x.joined));
  const last = await store.get("bourbon-club-sent", { type: "json" });
  const settings = (await store.get("bourbon-club-settings", { type: "json" })) || {};
  const email = cleanContent(await store.get("bourbon-club-email", { type: "json" }));
  return json({ email, defaults: DEFAULTS, limits: LIMITS, sending: settings.sending !== false, day: Number.isInteger(settings.day) ? settings.day : 4, time: settings.time || "17:00", count: members.length, members, last: last ? { date: last.date, sent: last.sent, bottles: (last.bottles || []).length } : null, ready: !!process.env.BREVO_API_KEY });
}

export const config = { path: "/api/bourbon-club" };
