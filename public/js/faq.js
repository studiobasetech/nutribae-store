/* FAQ: search the questions and answers, open a question from the link (#id). */
(function () {
  const input = document.querySelector("[data-faq-search]");
  const none = document.querySelector("[data-faq-none]");
  const items = [...document.querySelectorAll(".faq details")];
  const heads = [...document.querySelectorAll(".faq > h2[id]")];
  if (!input) return;
  const norm = (t) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  input.addEventListener("input", () => {
    const q = norm(input.value.trim());
    let shown = 0;
    items.forEach((d) => {
      const hit = !q || norm(d.textContent).includes(q);
      d.hidden = !hit;
      if (q) d.open = hit; else d.open = false;
      if (hit) shown++;
    });
    // hide a topic title when none of its questions match
    heads.forEach((h) => {
      let el = h.nextElementSibling, any = false;
      while (el && el.tagName === "DETAILS") { if (!el.hidden) any = true; el = el.nextElementSibling; }
      h.hidden = !!q && !any;
    });
    none.hidden = !(q && shown === 0);
  });
})();
