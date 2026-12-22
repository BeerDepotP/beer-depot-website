// Every hour: if the home computer has stopped saving its nightly website copy (second backup folder, e.g. the My Cloud drive),
// the owner gets ONE phone alert a day until a good copy lands again. Only watches once a copy has been reported at least once.
import { backupPlaces, alertMark } from "../lib/remote-cmd.mjs";
import { sendPush } from "../lib/push.mjs";

const hourCT = () => Number(new Intl.DateTimeFormat("en-GB", { timeZone: "America/Chicago", hour: "2-digit", hour12: false }).format(new Date()).replace(/^24$/, "0"));
const LATE = 30 * 3600 * 1000;   // a nightly copy is "missed" after 30 hours

const PLACE = { here: "its own folder", second: "the second folder" };
export async function watchBackup(now = Date.now(), hour = hourCT()) {
  const all = await backupPlaces(); if (!all.length) return "none";
  const late = all.filter((p) => !p.okAt || now - p.okAt >= LATE);       // each computer and place is watched on its own
  if (!late.length) return "ok";
  if (hour < 7 || hour >= 21) return "quiet";                       // never wake him up
  if (now - (await alertMark(false)) < 22 * 3600 * 1000) return "already";
  const w = late[0], days = Math.max(1, Math.round((now - (w.okAt || now - LATE)) / 86400000));
  const more = late.length > 1 ? " (and " + (late.length - 1) + " more place" + (late.length > 2 ? "s" : "") + ")" : "";
  const why = w.msg ? " It said: " + w.msg : "";
  const sent = await sendPush(["owner"], "Backup missed", "No website backup in " + PLACE[w.place] + " on the " + w.name + " computer for " + days + " day" + (days > 1 ? "s" : "") + more + ". Check it is on and the backup drive is connected." + why);
  if (sent) await alertMark(true, now);
  return sent ? "sent" : "nopush";
}
export default async () => { try { const r = await watchBackup(); if (r === "sent") console.log("Missed backup alert sent"); } catch (e) { console.error("backup watch", e); } };
export const config = { schedule: "20 * * * *" };
