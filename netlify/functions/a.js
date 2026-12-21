/* ==========================================================================
   /api/a  — private site analytics
   POST { t, p, r, d, s, id, first, new }  → saves one visit or event (from js/analytics.js)
   GET  ?days=7|30|90   header x-admin-key: <STATS_KEY>  → totals for stats.html
   ========================================================================== */
require("../lib/env-fix");
const crypto = require("crypto");
const A = require("../lib/analytics");

const json = (statusCode, body) => ({ statusCode, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }, body: JSON.stringify(body) });
const clean = (v, n = 80) => String(v || "").replace(/[^\w\-./:@ ?=&%+#]/g, "").slice(0, n);
const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|monitor|facebookexternalhit|whatsapp|telegram/i;
function sameText(a, b) { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); }

exports.handler = async (event) => {
  let s;
  try { s = A.db(event); } catch (err) { return json(500, { error: err.message }); }

  if (event.httpMethod === "POST") {
    if (BOT.test(event.headers["user-agent"] || "")) return { statusCode: 204, body: "" };
    let b = {};
    try { b = JSON.parse(event.body || "{}"); } catch { return { statusCode: 204, body: "" }; }
    if (!A.EVENTS.includes(b.t) || b.t === "purchase") return { statusCode: 204, body: "" }; // purchases come from Stripe only
    const hit = {
      t: b.t, at: Date.now(),
      p: clean(b.p, 60).split("?")[0] || "/",
      r: clean(b.r, 60), d: ["mobile", "tablet", "desktop", "app"].includes(b.d) ? b.d : "desktop",
      s: clean(b.s, 40), id: clean(b.id, 80), first: !!b.first, new: !!b.new,
    };
    try { await A.record(s, hit); } catch (err) { console.error("analytics:", err.message); }
    return { statusCode: 204, body: "" };
  }

  // Dashboard
  const key = process.env.STATS_KEY || process.env.PUSH_ADMIN_KEY;
  if (!key || key.length < 12) return json(500, { error: "Set STATS_KEY (12+ characters) in Netlify → Environment variables first." });
  if (!sameText(event.headers["x-admin-key"] || "", key)) return json(401, { error: "Wrong password." });
  const n = Math.min(90, Math.max(1, Number((event.queryStringParameters || {}).days) || 7));
  const today = A.dayOf();
  const days = [];
  for (let i = n - 1; i >= 0; i--) days.push(A.dayOf(Date.now() - i * 86400000));
  const out = [];
  for (const day of [...new Set(days)]) out.push({ day, ...(await A.readDay(s, day, today)) });
  return json(200, { today, days: out });
};
