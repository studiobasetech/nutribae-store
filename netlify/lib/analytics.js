/* ==========================================================================
   Simple, private analytics (no cookies, no personal data, no third party).
   Each visit/event is saved as one small record in Netlify Blobs
   ("analytics": h/<day>/<id>). Days that are over get summed up into one
   record (d/<day>) the first time the dashboard reads them.
   ========================================================================== */
const crypto = require("crypto");
const { getStore, connectLambda } = require("@netlify/blobs");

const EVENTS = ["view", "product_view", "add_to_cart", "begin_checkout", "purchase", "signup", "login", "spin", "game_join", "subscribe_click"];

function db(event) {
  if (event) { try { connectLambda(event); } catch { /* local dev */ } }
  return getStore("analytics");
}
// Day in the store's time zone (US Central), so "today" matches your day.
function dayOf(ts = Date.now()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date(ts));
}
async function record(s, hit) {
  const day = dayOf(hit.at);
  const id = `${hit.at}-${crypto.randomBytes(4).toString("hex")}`;
  await s.setJSON(`h/${day}/${id}`, hit);
}

function emptyDay() {
  return { views: 0, visitors: 0, newVisitors: 0, pages: {}, refs: {}, sources: {}, devices: {}, events: {}, products: {}, revenue: 0, orders: 0 };
}
const inc = (o, k, n = 1) => { if (!k) return; o[k] = (o[k] || 0) + n; };

function addHit(d, h) {
  if (h.t === "view") {
    d.views++;
    if (h.first) d.visitors++;
    if (h.new) d.newVisitors++;
    inc(d.pages, h.p);
    if (h.first) { inc(d.refs, h.r || "(direct)"); inc(d.devices, h.d); if (h.s) inc(d.sources, h.s); }
  } else {
    inc(d.events, h.t);
    if (h.id && (h.t === "product_view" || h.t === "add_to_cart")) {
      d.products[h.id] = d.products[h.id] || { views: 0, adds: 0 };
      d.products[h.id][h.t === "product_view" ? "views" : "adds"]++;
    }
    if (h.t === "purchase") { d.orders++; d.revenue += Number(h.v) || 0; }
  }
}

async function readDay(s, day, today) {
  const saved = await s.get(`d/${day}`, { type: "json" });
  if (saved) return saved;
  const { blobs } = await s.list({ prefix: `h/${day}/` });
  const d = emptyDay();
  for (let i = 0; i < blobs.length; i += 40) {
    const batch = await Promise.all(blobs.slice(i, i + 40).map((b) => s.get(b.key, { type: "json" }).catch(() => null)));
    batch.forEach((h) => h && addHit(d, h));
  }
  d.revenue = Math.round(d.revenue * 100) / 100;
  if (day < today) {
    // The day is over: keep the total and drop the single records.
    await s.setJSON(`d/${day}`, d);
    for (let i = 0; i < blobs.length; i += 40) await Promise.all(blobs.slice(i, i + 40).map((b) => s.delete(b.key).catch(() => {})));
  }
  return d;
}

module.exports = { EVENTS, db, dayOf, record, readDay, emptyDay };
