// Every 10 minutes from about 6 AM to 10 PM Central: ask the background job to refresh the Stock Check list from KORONA.
export default async () => {
  const base = process.env.URL || process.env.DEPLOY_PRIME_URL || "https://beerdepotpewaukee.com";
  try { await fetch(base + "/.netlify/functions/stockcheck-refresh-background", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pin: process.env.FOOD_PIN }) }); }
  catch (e) { console.error("stockcheck schedule", e); }
};
export const config = { schedule: "*/10 11-23,0-3 * * *" };
