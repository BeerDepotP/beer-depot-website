// Phone codes (the 6-number code from an authenticator app such as Google Authenticator, Microsoft Authenticator, Authy or 1Password).
import { createHmac, randomBytes } from "node:crypto";
const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function newSecret() { const b = randomBytes(20); let bits = "", out = ""; for (const x of b) bits += x.toString(2).padStart(8, "0"); for (let i = 0; i + 5 <= bits.length; i += 5) out += A[parseInt(bits.slice(i, i + 5), 2)]; return out; }
function decode(s) { let bits = ""; for (const c of String(s).toUpperCase().replace(/[^A-Z2-7]/g, "")) bits += A.indexOf(c).toString(2).padStart(5, "0"); const out = []; for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2)); return Buffer.from(out); }
export function codeAt(secret, step) {
  const c = Buffer.alloc(8); c.writeBigUInt64BE(BigInt(step));
  const h = createHmac("sha1", decode(secret)).update(c).digest(), o = h[h.length - 1] & 15;
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1000000).padStart(6, "0");
}
// Returns the 30-second step number the code belongs to (so it can't be used twice), or 0 when wrong. Allows one step either side for clock drift.
export function checkCode(secret, code, lastStep) {
  code = String(code || "").replace(/\s+/g, ""); if (!/^\d{6}$/.test(code) || !secret) return 0;
  const now = Math.floor(Date.now() / 30000);
  for (const d of [0, -1, 1]) { const st = now + d; if (st > (lastStep || 0) && codeAt(secret, st) === code) return st; }
  return 0;
}
export const otpUri = (secret, who) => "otpauth://totp/" + encodeURIComponent("The Beer Depot:" + who) + "?secret=" + secret + "&issuer=" + encodeURIComponent("The Beer Depot") + "&digits=6&period=30";
