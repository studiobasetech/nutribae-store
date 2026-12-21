/* Store stats dashboard (stats.html) — reads /api/a with your STATS_KEY. */
(function () {
  const $ = (s) => document.querySelector(s);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = (n) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n || 0);
  const num = (n) => (n || 0).toLocaleString("en-US");
  const pct = (a, b) => (b ? `${Math.round((a / b) * 1000) / 10}%` : "—");
  const KEY = "nb_stats_key";
  let key = ""; try { key = localStorage.getItem(KEY) || ""; } catch { /* ignore */ }
  let days = 7;
  const names = {};
  (window.NB_PRODUCTS || []).forEach((p) => { names[p.id] = p.shortName || p.name; });
  (window.NB_BUNDLES || []).forEach((b) => { names[b.id] = b.name; });
  const PAGE = { "/": "Home", "/shop.html": "Shop", "/product.html": "Product pages", "/bakery.html": "Play To Win", "/recipes.html": "Recipes", "/my-day.html": "Wellness Tracker", "/plan.html": "Quiz Lab", "/swap.html": "Sweet Swap", "/profile.html": "My profile", "/login.html": "Sign in", "/success.html": "Thank-you page", "/faq.html": "FAQ", "/about.html": "About us", "/cookbook.html": "Cookbook" };

  async function load() {
    const msg = $("[data-msg]");
    msg.textContent = "Loading…";
    try {
      const r = await fetch(`/api/a?days=${days}`, { headers: { "x-admin-key": key } });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw Object.assign(new Error(d.error || "Couldn’t load the stats."), { status: r.status });
      try { localStorage.setItem(KEY, key); } catch { /* ignore */ }
      $("[data-login]").hidden = true;
      $("[data-range]").hidden = false;
      $("[data-board]").hidden = false;
      msg.textContent = "";
      draw(d.days);
    } catch (err) {
      $("[data-login]").hidden = false;
      $("[data-board]").hidden = true;
      msg.textContent = err.message;
      if (err.status === 401) { try { localStorage.removeItem(KEY); } catch { /* ignore */ } }
    }
  }

  function sum(list) {
    const t = { views: 0, visitors: 0, newVisitors: 0, pages: {}, refs: {}, sources: {}, devices: {}, events: {}, products: {}, revenue: 0, orders: 0 };
    const add = (o, src) => Object.entries(src || {}).forEach(([k, v]) => { o[k] = (o[k] || 0) + v; });
    list.forEach((d) => {
      t.views += d.views; t.visitors += d.visitors; t.newVisitors += d.newVisitors; t.revenue += d.revenue; t.orders += d.orders;
      add(t.pages, d.pages); add(t.refs, d.refs); add(t.sources, d.sources); add(t.devices, d.devices); add(t.events, d.events);
      Object.entries(d.products || {}).forEach(([id, v]) => { t.products[id] = t.products[id] || { views: 0, adds: 0 }; t.products[id].views += v.views; t.products[id].adds += v.adds; });
    });
    return t;
  }
  const top = (o, n = 8) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n);
  const list = (rows, label = (k) => k) => rows.length
    ? `<ul class="st-list">${rows.map(([k, v], i, a) => `<li><span>${esc(label(k))}</span><b>${num(v)}</b><i style="--w:${(v / a[0][1]) * 100}%"></i></li>`).join("")}</ul>`
    : `<p class="st-empty">No data yet.</p>`;

  function draw(dayList) {
    const t = sum(dayList);
    const ev = t.events;
    const pv = ev.product_view || 0, add = ev.add_to_cart || 0, co = ev.begin_checkout || 0;
    const max = Math.max(1, ...dayList.map((d) => d.visitors));
    const funnel = [["Visitors", t.visitors], ["Viewed a product", pv], ["Added to cart", add], ["Started checkout", co], ["Bought", t.orders]];
    const fmax = Math.max(1, funnel[0][1], ...funnel.map((f) => f[1]));
    $("[data-board]").innerHTML = `
      <section class="st-kpis">
        <div><span>Visitors</span><strong>${num(t.visitors)}</strong><small>${num(t.newVisitors)} new</small></div>
        <div><span>Page views</span><strong>${num(t.views)}</strong><small>${t.visitors ? (t.views / t.visitors).toFixed(1) : "0"} per visit</small></div>
        <div><span>Orders</span><strong>${num(t.orders)}</strong><small>${pct(t.orders, t.visitors)} of visitors</small></div>
        <div><span>Sales</span><strong>${money(t.revenue)}</strong><small>${t.orders ? money(t.revenue / t.orders) + " per order" : "—"}</small></div>
      </section>

      <section class="st-card">
        <h2>Visitors per day</h2>
        <div class="st-bars">${dayList.map((d) => `<div class="st-bar" title="${esc(d.day)}: ${d.visitors} visitors, ${d.orders} orders"><span style="height:${(d.visitors / max) * 100}%"></span><small>${dayList.length <= 14 ? esc(d.day.slice(5).replace("-", "/")) : ""}</small></div>`).join("")}</div>
      </section>

      <section class="st-card">
        <h2>From looking to buying</h2>
        <p class="st-hint">Where people drop off. The biggest drop is the first thing to improve.</p>
        <ol class="st-funnel">${funnel.map(([label, v], i) => `<li><span>${label}</span><div class="st-funnel__bar"><i style="--w:${(v / fmax) * 100}%"></i></div><b>${num(v)}</b><small>${i ? pct(v, funnel[i - 1][1]) + " of previous" : ""}</small></li>`).join("")}</ol>
      </section>

      <div class="st-grid">
        <section class="st-card"><h2>Where visitors come from</h2>${list(top(t.refs), (k) => (k === "(direct)" ? "Direct / typed / app" : k))}</section>
        <section class="st-card"><h2>Campaigns &amp; invite links</h2>${list(top(t.sources))}</section>
        <section class="st-card"><h2>Most visited pages</h2>${list(top(t.pages), (k) => PAGE[k] || k)}</section>
        <section class="st-card"><h2>Devices</h2>${list(top(t.devices), (k) => ({ mobile: "📱 Phone", tablet: "📲 Tablet", desktop: "💻 Computer", app: "💗 Installed app" }[k] || k))}</section>
        <section class="st-card st-card--wide"><h2>Products</h2>
          ${Object.keys(t.products).length ? `<table class="st-table"><thead><tr><th>Product</th><th>Views</th><th>Added to cart</th><th>Add rate</th></tr></thead><tbody>
          ${Object.entries(t.products).sort((a, b) => b[1].views - a[1].views).map(([id, v]) => `<tr><td>${esc(names[id] || id)}</td><td>${num(v.views)}</td><td>${num(v.adds)}</td><td>${pct(v.adds, v.views)}</td></tr>`).join("")}
          </tbody></table>` : `<p class="st-empty">No data yet.</p>`}
        </section>
        <section class="st-card st-card--wide"><h2>App activity</h2>
          <ul class="st-mini">
            <li><b>${num(ev.signup)}</b><span>New accounts</span></li>
            <li><b>${num(ev.login)}</b><span>Sign-ins</span></li>
            <li><b>${num(ev.spin)}</b><span>Wheel spins</span></li>
            <li><b>${num(ev.game_join)}</b><span>Joined Play To Win</span></li>
            <li><b>${num(ev.subscribe_click)}</b><span>Chose Subscribe &amp; Save</span></li>
          </ul>
        </section>
      </div>
      <p class="st-note">Orders and sales are counted from real Stripe payments. Visits from your own computer while testing aren’t counted.</p>`;
  }

  $("[data-login]").addEventListener("submit", (e) => { e.preventDefault(); key = e.target.key.value.trim(); load(); });
  document.querySelectorAll("[data-days]").forEach((b) => b.addEventListener("click", () => {
    days = Number(b.dataset.days);
    document.querySelectorAll("[data-days]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    load();
  }));
  if (key) load();
})();
