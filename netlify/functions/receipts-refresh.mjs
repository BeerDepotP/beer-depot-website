// Every 5 minutes from about 6 AM to 10 PM Central: ask the background job to bring KORONA sales into the website's sales history.
export default async () => {
  const base = process.env.URL || process.env.DEPLOY_PRIME_URL || "https://beerdepotpewaukee.com";
  try { await fetch(base + "/.netlify/functions/receipts-refresh-background", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pin: process.env.FOOD_PIN }) }); }
  catch (e) { console.error("receipts schedule", e); }
};
export const config = { schedule: "*/5 11-23,0-3 * * *" };
