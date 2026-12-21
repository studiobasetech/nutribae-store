/* ==========================================================================
   Private analytics: counts visits, pages, where people come from, device
   type and the shopping steps (product view → add to cart → checkout).
   No cookies, no names or emails, nothing sent to other companies.
   Respects "Do Not Track". Purchases are counted by the server from Stripe.
   window.NB_track(eventName, { id }) for extra events.
   ========================================================================== */
(function () {
  if (window.NB_track) return;
  const dnt = navigator.doNotTrack === "1" || window.doNotTrack === "1";
  const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && !/[?&]track=1/.test(location.search);
  const off = dnt || local || /stats\.html|notify\.html/.test(location.pathname);

  const device = () => {
    if (window.matchMedia && matchMedia("(display-mode: standalone)").matches) return "app";
    const touch = "ontouchstart" in window || navigator.maxTouchPoints > 0;
    const w = Math.min(screen.width, screen.height);
    if (touch && w < 600) return "mobile";
    if (touch && w < 1100) return "tablet";
    return "desktop";
  };
  const send = (data) => {
    if (off) return;
    const body = JSON.stringify(data);
    try {
      if (navigator.sendBeacon && navigator.sendBeacon("/api/a", new Blob([body], { type: "application/json" }))) return;
    } catch { /* fall back */ }
    try { fetch("/api/a", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }); } catch { /* ignore */ }
  };

  // Page view
  let first = false, isNew = false;
  try { first = !sessionStorage.getItem("nb_vis"); sessionStorage.setItem("nb_vis", "1"); } catch { /* ignore */ }
  try { isNew = first && !localStorage.getItem("nb_seen"); localStorage.setItem("nb_seen", "1"); } catch { /* ignore */ }
  let ref = "";
  try { const r = document.referrer && new URL(document.referrer); if (r && r.host !== location.host) ref = r.host.replace(/^www\./, ""); } catch { /* ignore */ }
  const qs = new URLSearchParams(location.search);
  const source = qs.get("utm_source") || (qs.get("ref") ? "invite link" : "") || qs.get("fbclid") && "facebook" || qs.get("ttclid") && "tiktok" || qs.get("gclid") && "google ads" || "";
  const path = location.pathname.replace(/\/index\.html$/, "/") || "/";
  send({ t: "view", p: path, r: ref, d: device(), s: source, first, new: isNew });

  window.NB_track = (t, extra = {}) => send({ t, p: path, d: device(), id: extra.id || "" });

  // Product page view
  if (/product\.html$/.test(location.pathname) && qs.get("handle")) window.NB_track("product_view", { id: qs.get("handle") });

  // Add to cart (every button that uses the cart)
  const hookCart = (tries = 0) => {
    const c = window.NB_cart;
    if (!c) { if (tries < 40) setTimeout(() => hookCart(tries + 1), 150); return; }
    if (c.__tracked) return;
    const add = c.add;
    c.add = function (id, qty, plan) {
      const r = add.apply(this, arguments);
      window.NB_track("add_to_cart", { id });
      if (plan === "sub") window.NB_track("subscribe_click", { id });
      return r;
    };
    c.__tracked = true;
  };
  hookCart();

  // Checkout, sign up / sign in, spin and game: counted when the request succeeds.
  const raw = window.fetch && window.fetch.bind(window);
  if (raw) {
    const watch = [
      [/\/api\/checkout(\?|$)/, "begin_checkout"],
      [/\/api\/auth\?a=signup/, "signup"],
      [/\/api\/auth\?a=(login|google|apple)/, "login"],
      [/\/api\/spin(\?|$)/, "spin"],
      [/\/api\/bakery\?a=join/, "game_join"],
    ];
    const tracked = function (input, init) {
      const url = typeof input === "string" ? input : (input && input.url) || "";
      const method = (init && init.method) || (input && input.method) || "GET";
      const hit = method.toUpperCase() === "POST" && watch.find(([re]) => re.test(url));
      const p = raw(input, init);
      if (hit) p.then((res) => { if (res && res.ok) window.NB_track(hit[1]); }).catch(() => {});
      return p;
    };
    Object.assign(tracked, window.fetch);
    window.fetch = tracked;
  }
})();
