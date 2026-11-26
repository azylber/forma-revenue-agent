/* Forma — navigation, contact dialog and the demo sequencer. No dependencies. */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ── Products dropdown
  $$(".has-dd").forEach((li) => {
    const btn = $("[data-dd]", li);
    const set = (open) => { li.classList.toggle("open", open); btn.setAttribute("aria-expanded", String(open)); };
    let hoverAt = 0;
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const open = li.classList.contains("open");
      set(open && Date.now() - hoverAt < 500 ? true : !open); // a click right after hover-open keeps it open
    });
    if (matchMedia("(hover: hover) and (pointer: fine)").matches) {
      let t;
      li.addEventListener("mouseenter", () => { clearTimeout(t); if (!li.classList.contains("open")) hoverAt = Date.now(); set(true); });
      li.addEventListener("mouseleave", () => { t = setTimeout(() => set(false), 160); });
    }
    document.addEventListener("click", (e) => { if (!li.contains(e.target)) set(false); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && li.classList.contains("open")) { set(false); btn.focus(); } });
  });

  // ── Contact dialog (one dialog per page; every CTA opens it with the product preselected)
  const dlg = $("#contact");
  if (dlg) {
    const form = $("#contact-form", dlg), note = $("#contact-note", dlg), title = $("#contact-title", dlg), sub = $("#contact-sub", dlg);
    $$("[data-contact]").forEach((b) => b.addEventListener("click", () => {
      const product = b.dataset.product || "";
      form.elements.product.value = product;
      const early = /early access/i.test(b.textContent);
      title.textContent = early ? `Early access${product ? ` — ${product}` : ""}` : "Let’s talk.";
      sub.textContent = early ? "Tell us about your business. We’ll be in touch about onboarding." : "Tell us what you’d like to automate.";
      note.textContent = "";
      if (typeof dlg.showModal === "function") dlg.showModal(); else dlg.setAttribute("open", "");
      setTimeout(() => form.elements.name.focus(), 30);
    }));
    $("[data-close]", dlg).addEventListener("click", () => dlg.close());
    dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (form.hasAttribute("data-demo-form")) { note.textContent = "Demo only — no message was sent."; return; }
      const btn = $("button[type=submit]", form);
      btn.disabled = true; note.textContent = "Sending…";
      try {
        const r = await fetch(form.action, { method: "POST", body: new FormData(form), headers: { Accept: "application/json" } });
        if (!r.ok) throw 0;
        form.reset(); note.textContent = "Thank you. We’ll be in touch shortly.";
      } catch { note.textContent = "Something went wrong. Please try again."; }
      btn.disabled = false;
    });
  }

  // ── Demo sequencer. The HTML is the finished state; playing hides and reveals it over time.
  const timers = new WeakMap();
  const count = (el) => {
    const n = Number(el.dataset.count), t0 = performance.now();
    const step = (t) => { const k = Math.min(1, (t - t0) / 900); el.textContent = Math.round(n * (1 - Math.pow(1 - k, 3))).toLocaleString("en-US"); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  };
  function play(root) {
    (timers.get(root) || []).forEach(clearTimeout);
    const ts = [];
    const at = (ms, fn) => ts.push(setTimeout(fn, reduce ? 0 : ms));
    root.classList.add("is-ready", "is-playing");
    $$("[data-at],[data-active],[data-done]", root).forEach((el) => el.classList.remove("is-on", "is-active", "is-done", "is-gone"));
    $$("[data-action]", root).forEach((b) => { if (b.dataset.orig) { b.innerHTML = b.dataset.orig; b.classList.remove("is-done"); b.disabled = false; } });
    $$("[data-count]", root).forEach((el) => (el.textContent = "0"));
    $$("[data-at]", root).forEach((el) => at(+el.dataset.at, () => { el.classList.add("is-on"); $$("[data-count]", el).forEach(count); if (el.matches("[data-count]")) count(el); }));
    $$("[data-count]", root).filter((el) => !el.closest("[data-at]")).forEach((el) => at(200, () => count(el)));
    $$("[data-until]", root).forEach((el) => at(+el.dataset.until, () => el.classList.add("is-gone")));
    $$("[data-active]", root).forEach((el) => at(+el.dataset.active, () => el.classList.add("is-active")));
    $$("[data-done]", root).forEach((el) => at(+el.dataset.done, () => el.classList.add("is-done")));
    at(+(root.dataset.duration || 8000) + 400, () => root.classList.remove("is-playing"));
    timers.set(root, ts);
  }
  const demos = $$("[data-demo]");
  if (reduce || !("IntersectionObserver" in window)) demos.forEach((d) => d.classList.add("is-ready"));
  else {
    const io = new IntersectionObserver((es) => es.forEach((en) => { if (en.isIntersecting) { io.unobserve(en.target); play(en.target); } }), { threshold: 0.35 });
    demos.forEach((d) => io.observe(d));
  }
  $$("[data-replay]").forEach((b) => b.addEventListener("click", () => play(b.closest("[data-demo]"))));
  $$("[data-action]").forEach((b) => b.addEventListener("click", (e) => {
    e.preventDefault(); e.stopPropagation();
    if (b.classList.contains("is-done")) return;
    b.dataset.orig = b.innerHTML;
    b.innerHTML = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>${b.dataset.doneLabel}`;
    b.classList.add("is-done");
  }));
  // "See it in action": bring the demo into view and play it from the start.
  $$("[data-play]").forEach((a) => a.addEventListener("click", (e) => {
    const d = $(a.getAttribute("href"));
    if (!d) return;
    e.preventDefault();
    d.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
    play(d);
    d.classList.remove("is-flash"); void d.offsetWidth; d.classList.add("is-flash");
    $("[data-replay]", d)?.focus({ preventScroll: true });
  }));

  // ── Pause the hero artwork while it is off-screen
  const art = $(".hero-art .art");
  if (art && "IntersectionObserver" in window) new IntersectionObserver((es) => (art.style.animationPlayState = es[0].isIntersecting ? "running" : "paused")).observe($(".hero-art"));
})();
