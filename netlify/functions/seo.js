/* ==========================================================================
   /sitemap.xml and /robots.txt for Google (built from the live address, so
   they keep working when the domain changes). Product pages come from
   Shopify, or the backup list if Shopify can't be reached.
   ========================================================================== */
require("../lib/env-fix");
const shopify = require("../lib/shopify");
const local = require("../../public/js/products.js");

const PAGES = ["", "shop.html", "about.html", "faq.html", "recipes.html", "bakery.html", "my-day.html", "plan.html", "swap.html", "login.html"];

exports.handler = async (event) => {
  const host = event.headers["x-forwarded-host"] || event.headers.host || "";
  const origin = `https://${host}`;
  const wantsRobots = (event.queryStringParameters || {}).f === "robots" || /robots\.txt/.test(event.rawUrl || event.path || "");
  if (wantsRobots) {
    return {
      statusCode: 200,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" },
      body: `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /.netlify/\nDisallow: /notify.html\nDisallow: /stats.html\nDisallow: /success.html\nDisallow: /profile.html\n\nSitemap: ${origin}/sitemap.xml\n`,
    };
  }
  let products = local.PRODUCTS;
  if (shopify.isConfigured()) { try { products = await shopify.fetchProducts(); } catch { /* backup list */ } }
  const urls = [
    ...PAGES.map((p) => `${origin}/${p}`),
    ...products.map((p) => `${origin}/product.html?handle=${encodeURIComponent(p.id)}`),
  ];
  const today = new Date().toISOString().slice(0, 10);
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${u.replace(/&/g, "&amp;")}</loc><lastmod>${today}</lastmod></url>`).join("\n")}\n</urlset>\n`;
  return { statusCode: 200, headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" }, body: xml };
};
