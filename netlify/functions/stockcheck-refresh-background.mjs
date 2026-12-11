// Background job (up to 15 min): refresh the Stock Check list from KORONA. Started by stockcheck-refresh.mjs (schedule) or stockcheck.mjs.
import { checkPin } from "../lib/pin.mjs";
import { pinStore } from "../lib/office-store.mjs";
import { runSync, scStore } from "../lib/stockcheck-sync.mjs";

export default async (req) => {
  let b = {}; try { b = await req.json(); } catch {}
  const bad = await checkPin(pinStore(), b.pin, "owner");
  if (bad) return;
  const st = scStore();
  try {
    const m = (await st.get("meta", { type: "json" })) || {};
    if (m.running && Date.now() - m.running < 10 * 60000) return;     // another run is going
    await st.setJSON("meta", Object.assign(m, { running: Date.now() }));
    const r = await runSync(fetch, !!b.force);
    console.log("stockcheck refresh", JSON.stringify(r));
  } catch (e) {
    const m = (await st.get("meta", { type: "json" })) || {};
    await st.setJSON("meta", Object.assign(m, { running: 0, error: String((e && e.message) || e).slice(0, 200), errorAt: Date.now() }));
    console.error("stockcheck refresh failed", e);
  }
};
