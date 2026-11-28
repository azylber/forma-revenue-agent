/* Forma — navigation, contact dialog and the demo sequencer. No dependencies. */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ── Signature artwork (same formulas as scripts/art.py), drawn into [data-sig] placeholders
  const F = (n) => String(Math.round(n * 10) / 10);
  const svg = (kind, vb, body) => `<svg class="sig sig-${kind}" viewBox="${vb}" fill="none" stroke="currentColor" stroke-width="1" aria-hidden="true" focusable="false"><g>${body}</g></svg>`;
  const range = (n) => [...Array(n).keys()];
  const wave = (n, w, h, kind) => svg(kind, `0 0 ${w} ${h}`, range(n).map((i) => {
    const t = i / (n - 1);
    return `<path d="M0 ${F(h * (0.98 - 0.3 * t))}C${F(w * 0.34)} ${F(h * (1.1 - 0.05 * t))} ${F(w * 0.58)} ${F(h * (-0.05 + 0.75 * t))} ${w} ${F(h * (0.06 + 0.42 * (1 - t)))}" stroke-opacity="${F(0.22 + 0.5 * Math.sin(Math.PI * t))}"/>`;
  }).join(""));
  const SIG = {
    revenue: () => wave(22, 300, 180, "revenue"),
    support: () => svg("support", "0 0 300 180", range(22).map((i) => {
      const a = (2 * Math.PI * i) / 22, cx = 150 + 26 * Math.cos(a), cy = 90 + 12 * Math.sin(a);
      return `<ellipse cx="${F(cx)}" cy="${F(cy)}" rx="96" ry="44" transform="rotate(-14 ${F(cx)} ${F(cy)})" stroke-opacity="${F(0.35 + 0.45 * (0.5 + 0.5 * Math.sin(a)))}"/>`;
    }).join("")),
    sales: () => svg("sales", "0 0 300 180", range(16).map((i) => {
      const t = i / 15;
      return `<path d="M24 168Q${F(120 + 40 * t)} ${F(40 - 10 * t)} ${F(290 - 10 * t)} ${F(14 + 70 * t)}" stroke-opacity="${F(0.35 + 0.5 * (1 - t))}"/>`;
    }).join("")),
    knowledge: () => svg("knowledge", "0 0 300 180", range(9).map((i) => {
      const z = 104 - i * 3;
      return `<rect x="${F(150 - z / 2)}" y="${F(90 - z / 2)}" width="${z}" height="${z}" transform="rotate(${i * 10} 150 90)" stroke-opacity="${F(0.3 + 0.06 * i)}"/>`;
    }).join("")),
    operations: () => svg("operations", "0 0 300 180", range(12).map((i) => `<ellipse cx="150" cy="${58 + i * 7}" rx="92" ry="24" stroke-opacity="${F(0.3 + 0.04 * i)}"/>`).join("") + '<path d="M58 58V135M242 58V135" stroke-opacity=".6"/>'),
  };
  $$("[data-sig]").forEach((el) => {
    const [k, ...a] = el.dataset.sig.split(":");
    el.outerHTML = k === "wave" ? wave(+a[0], +a[1], +a[2], a[3]) : SIG[k]();
  });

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

  // ── Specialized product pages: live demo preview. Desktop shows the 1440px layout scaled to fit;
  //    small screens get the demo's own mobile layout.
  $$("[data-preview] .sp-frame").forEach((f) => {
    const fr = $("iframe", f);
    const fit = () => { fr.style.transform = innerWidth > 700 ? `scale(${f.clientWidth / 1440})` : "none"; };
    fit();
    if ("ResizeObserver" in window) new ResizeObserver(fit).observe(f); else addEventListener("resize", fit);
  });

  // ── Pause the hero artwork while it is off-screen
  const art = $(".hero-art .art");
  if (art && "IntersectionObserver" in window) new IntersectionObserver((es) => (art.style.animationPlayState = es[0].isIntersecting ? "running" : "paused")).observe($(".hero-art"));
})();
