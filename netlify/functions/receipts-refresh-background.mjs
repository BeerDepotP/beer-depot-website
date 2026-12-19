// Background job (up to 15 min): bring new KORONA receipts into the website's sales history. Started by receipts-refresh.mjs (schedule).
import { checkPin } from "../lib/pin.mjs";
import { pinStore } from "../lib/office-store.mjs";
import { runReceiptsSync, rcStore } from "../lib/receipts-sync.mjs";

export default async (req) => {
  let b = {}; try { b = await req.json(); } catch {}
  const bad = await checkPin(pinStore(), b.pin, "owner");
  if (bad) return;
  const st = rcStore();
  try {
    const m = (await st.get("meta", { type: "json" })) || {};
    if (m.running && Date.now() - m.running < 14 * 60000) return;     // another run is going
    await st.setJSON("meta", Object.assign(m, { running: Date.now() }));
    const r = await runReceiptsSync(fetch);
    console.log("receipts refresh", JSON.stringify(r));
  } catch (e) {
    const m = (await st.get("meta", { type: "json" })) || {};
    await st.setJSON("meta", Object.assign(m, { running: 0, error: String((e && e.message) || e).slice(0, 300), errorAt: Date.now() }));
    console.error("receipts refresh failed", e);
  }
};
