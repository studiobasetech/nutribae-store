/* ==========================================================================
   GET /api/order?session_id=cs_...   (My profile → My orders)
   Everything about one order: items (with photos), price breakdown, where it
   ships, how it was paid, the receipt, and the shipping progress from Shopify
   (tracking link and delivery status once Supliful ships it).
   Only someone who has the order's checkout id (saved on their device or in
   their account by the thank-you page) can look it up.
   ========================================================================== */
require("../lib/env-fix");
const Stripe = require("stripe");
const shopify = require("../lib/shopify");

const json = (statusCode, body) => ({ statusCode, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }, body: JSON.stringify(body) });
const cents = (n) => Math.round(n || 0) / 100;

exports.handler = async (event) => {
  const sid = String((event.queryStringParameters || {}).session_id || "").replace(/[^A-Za-z0-9_]/g, "").slice(0, 100);
  if (!sid.startsWith("cs_")) return json(400, { error: "Missing order." });
  if (!process.env.STRIPE_SECRET_KEY) return json(503, { error: "Orders aren’t connected yet." });
  try {
    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, { apiVersion: "2026-10-28.endive" });
    const session = await stripe.checkout.sessions.retrieve(sid, {
      expand: ["line_items.data.price.product", "payment_intent.latest_charge", "invoice"],
    });
    if (session.status !== "complete") return json(404, { error: "Order not found." });

    let guarantee = 0;
    const items = [];
    for (const li of session.line_items?.data || []) {
      const prod = li.price && typeof li.price.product === "object" ? li.price.product : null;
      const md = (prod && prod.metadata) || {};
      if (md.kind === "shipping_guarantee" || /^Shipping Guarantee$/.test(li.description || "")) { guarantee += li.amount_total; continue; }
      items.push({
        name: li.description || (prod && prod.name) || "Item",
        qty: li.quantity,
        total: cents(li.amount_total),
        image: prod && prod.images && prod.images[0] ? prod.images[0] : null,
        productId: md.product_id || null,
        plan: md.plan || "once",
        gift: md.kind === "bakery_gift",
      });
    }

    const td = session.total_details || {};
    const ship = (session.collected_information && session.collected_information.shipping_details) || session.shipping_details || null;
    const charge = session.payment_intent && typeof session.payment_intent === "object" ? session.payment_intent.latest_charge : null;
    const card = charge && typeof charge === "object" && charge.payment_method_details ? charge.payment_method_details.card || null : null;
    const invoice = session.invoice && typeof session.invoice === "object" ? session.invoice : null;
    const refunded = charge && typeof charge === "object" ? cents(charge.amount_refunded) : 0;

    const out = {
      id: sid,
      createdAt: session.created * 1000,
      currency: (session.currency || "usd").toUpperCase(),
      subscription: !!session.subscription,
      items,
      subtotal: cents(session.amount_subtotal) - cents(guarantee),
      discount: cents(td.amount_discount),
      shipping: cents(td.amount_shipping),
      tax: cents(td.amount_tax),
      guarantee: cents(guarantee),
      total: cents(session.amount_total),
      refunded,
      shipTo: ship && ship.address ? { name: ship.name || "", line1: ship.address.line1 || "", line2: ship.address.line2 || "", city: ship.address.city || "", state: ship.address.state || "", zip: ship.address.postal_code || "" } : null,
      payment: card ? { brand: card.brand || "card", last4: card.last4 || "" } : null,
      receiptUrl: (charge && typeof charge === "object" && charge.receipt_url) || (invoice && invoice.hosted_invoice_url) || null,
      status: refunded && charge && charge.refunded ? "Refunded" : session.payment_status === "paid" ? "Paid" : "Processing",
      stage: 0, // 0 placed · 1 being prepared · 2 shipped · 3 delivered
      orderName: null, tracking: [], shippedAt: null, deliveredAt: null, estimatedDelivery: null, cancelled: false,
      test: !session.livemode,
    };

    if (shopify.isConfigured()) {
      try {
        const found = await shopify.findOrderByTag(`stripe-${sid}`);
        if (found) {
          out.stage = 1;
          const d = await shopify.gql(
            `query($id: ID!) { order(id: $id) { name cancelledAt displayFulfillmentStatus
               fulfillments(first: 5) { createdAt deliveredAt estimatedDeliveryAt displayStatus trackingInfo { number url company } } } }`,
            { id: found.id }
          );
          const o = d.order;
          out.orderName = o.name;
          out.cancelled = !!o.cancelledAt;
          const f = String(o.displayFulfillmentStatus || "");
          out.status = { FULFILLED: "Shipped", PARTIALLY_FULFILLED: "Partly shipped", IN_PROGRESS: "Being prepared", UNFULFILLED: "Being prepared", ON_HOLD: "On hold", SCHEDULED: "Scheduled" }[f] || out.status;
          const fl = o.fulfillments || [];
          if (fl.length) {
            out.stage = 2;
            out.shippedAt = Date.parse(fl[0].createdAt) || null;
            out.estimatedDelivery = Date.parse(fl[0].estimatedDeliveryAt) || null;
            const delivered = fl.every((x) => x.displayStatus === "DELIVERED" || x.deliveredAt);
            if (delivered) { out.stage = 3; out.status = "Delivered"; out.deliveredAt = Date.parse(fl[0].deliveredAt) || null; }
            else if (fl.some((x) => x.displayStatus === "OUT_FOR_DELIVERY")) out.status = "Out for delivery";
            else if (fl.some((x) => x.displayStatus === "IN_TRANSIT")) out.status = "On its way";
          }
          out.tracking = fl.flatMap((x) => x.trackingInfo || []).filter((t) => t.url || t.number).map((t) => ({ url: t.url || null, number: t.number || null, company: t.company || null }));
          if (out.cancelled) out.status = "Cancelled";
        }
      } catch (err) { console.error("order status:", err.message); }
    }
    if (out.status === "Refunded") out.stage = Math.max(out.stage, 0);
    return json(200, out);
  } catch (err) {
    console.error("order lookup:", err.message);
    return json(502, { error: "We couldn’t load this order right now." });
  }
};
