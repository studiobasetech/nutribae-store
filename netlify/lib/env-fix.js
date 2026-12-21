/* Cleans pasted settings once per function start: removes stray spaces,
   quotes, and an accidental "NAME=" in front of the value
   (e.g. STRIPE_SECRET_KEY = "STRIPE_SECRET_KEY=sk_..."). */
for (const [k, v] of Object.entries(process.env)) {
  if (!/^[A-Z][A-Z0-9_]+$/.test(k) || typeof v !== "string") continue;
  let x = v.trim();
  if (x.startsWith(`${k}=`)) x = x.slice(k.length + 1).trim();
  if (/^(["']).*\1$/.test(x)) x = x.slice(1, -1).trim();
  if (x !== v) process.env[k] = x;
}
module.exports = {};
