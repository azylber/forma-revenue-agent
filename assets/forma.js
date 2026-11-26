/* Forma — shared site behaviour and product demonstrations.
   Every demo runs entirely in the browser on fictional data. Nothing is sent, stored or requested over the network. */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const norm = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const wait = (ms) => new Promise((r) => setTimeout(r, reduce ? 0 : ms));

  // ── "Request a demo" buttons open the existing contact dialog
  $$("[data-open-dialog]").forEach((b) =>
    b.addEventListener("click", () => {
      const d = $("dialog");
      if (!d) return;
      const field = $("input[name=product]", d);
      if (field) field.value = b.dataset.product || "";
      d.showModal();
    }),
  );

  // ── keep the current product visible in the horizontal product switcher (mobile)
  const sw = $(".pp-switch"), cur = $(".pp-switch [aria-current]");
  if (sw && cur) sw.scrollLeft = cur.offsetLeft - (sw.clientWidth - cur.offsetWidth) / 2;

  // ── pause artwork animation while off-screen
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver((es) => es.forEach((e) => e.target.classList.toggle("is-offscreen", !e.isIntersecting)));
    $$(".pf-art,.pp-art").forEach((el) => io.observe(el));
  }

  const demos = {};

  // ───────────── Revenue: find inactive customers → prepare a WhatsApp campaign
  demos.revenue = (root) => {
    const customers = [
      ["Lina Costa", 47, "Ginger chicken bowl", 6, true],
      ["Marco Alves", 38, "Salmon & quinoa", 11, true],
      ["Júlia Prado", 64, "Lentil curry", 4, true],
      ["Rafael Nunes", 52, "Beef stroganoff", 9, false],
      ["Ana Ribeiro", 33, "Ginger chicken bowl", 3, true],
      ["Bruno Lima", 81, "Mushroom risotto", 7, true],
      ["Clara Souza", 41, "Salmon & quinoa", 15, true],
      ["Diego Rocha", 29, "Lentil curry", 2, true],
    ];
    let threshold = 30;
    const main = $(".demo-main", root), side = $(".demo-side", root);
    const render = () => {
      const rows = customers.filter((c) => c[1] >= threshold);
      main.innerHTML = `<h4>Step 1 · Find inactive customers</h4>
        <p class="muted" style="max-width:none;margin:0 0 12px">Fictional business: <b>Verde Kitchen</b>, a meal delivery service.</p>
        <div>${[30, 45, 60].map((d) => `<button class="opt" data-d="${d}" aria-pressed="${d === threshold}" style="${d === threshold ? "background:#161616;color:#f8f7f4" : ""}">No order in ${d}+ days</button>`).join("")}</div>
        <table><thead><tr><th>Customer</th><th>Last order</th><th>Favourite</th><th>Consent</th></tr></thead><tbody>
        ${rows.map((c) => `<tr><td>${c[0]}<div class="muted">${c[3]} orders</div></td><td>${c[1]} days ago</td><td>${c[2]}</td><td>${c[4] ? "Yes" : "<span class=muted>No · excluded</span>"}</td></tr>`).join("")}
        </tbody></table>
        <p class="muted" style="max-width:none;margin:12px 0 14px">${rows.filter((c) => c[4]).length} of ${rows.length} customers can be contacted. Customers without marketing consent are always excluded.</p>
        <button class="btn" data-prepare ${rows.some((c) => c[4]) ? "" : "disabled"}>Prepare WhatsApp campaign</button>`;
      $$("[data-d]", main).forEach((b) => b.addEventListener("click", () => { threshold = +b.dataset.d; side.innerHTML = idle; render(); }));
      $("[data-prepare]", main).addEventListener("click", prepare);
    };
    const idle = `<h4>Step 2 · Campaign</h4><p class="muted" style="max-width:none">Choose a segment and prepare the campaign to see the personalized message.</p>`;
    const prepare = async () => {
      const list = customers.filter((c) => c[1] >= threshold && c[4]);
      side.innerHTML = `<h4>Step 2 · Campaign</h4><p class="muted" style="max-width:none">Preparing…</p>`;
      await wait(500);
      let i = 0;
      const show = () => {
        const c = list[i % list.length];
        side.innerHTML = `<div class="step-in"><h4>Step 2 · Campaign ready for approval</h4>
          <div class="profile">
            <div><span>Audience</span><b>${list.length} customers</b></div>
            <div><span>Template</span><span>reactivation_menu · approved</span></div>
            <div><span>Send</span><span>Tomorrow, 11:00 (outside quiet hours)</span></div>
          </div>
          <p class="muted" style="max-width:none;margin:16px 0 8px">Preview for ${c[0].split(" ")[0]} (${i % list.length + 1} of ${list.length})</p>
          <div class="wa"><p>Hi ${c[0].split(" ")[0]}! It’s been a little while since your last order at Verde Kitchen. This week’s menu is in, and your favourite ${c[2].toLowerCase()} is back. Reply here and we’ll set up your order.<small>Reply STOP to unsubscribe · 11:00</small></p></div>
          <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap"><button class="opt" data-next>Next customer →</button><button class="btn" data-approve>Approve (simulated)</button></div></div>`;
        $("[data-next]", side).addEventListener("click", () => { i++; show(); });
        $("[data-approve]", side).addEventListener("click", () => {
          side.innerHTML = `<div class="step-in"><h4>Approved · simulation</h4><p style="max-width:none;font-size:15px">The campaign would now be scheduled. <b>Nothing was sent</b>: this demo has no connection to WhatsApp.</p><p class="muted" style="max-width:none">In the product, results show deliveries, replies, opt-outs and attributed orders, kept separate from estimates.</p><button class="opt" data-reset>Start again</button></div>`;
          $("[data-reset]", side).addEventListener("click", () => { side.innerHTML = idle; });
        });
      };
      show();
    };
    side.innerHTML = idle;
    render();
  };

  // ───────────── Support: grounded answers from a fictional knowledge base
  demos.support = (root) => {
    const kb = [
      { doc: "Shipping policy", sec: "§2", keys: ["ship", "deliver", "arrive", "how long", "shipping"], a: "Orders ship within 2 business days. Delivery inside the country usually takes 3 to 5 business days, and you’ll get a tracking link by email." },
      { doc: "Returns policy", sec: "§1", keys: ["return", "refund", "damaged", "broken", "exchange"], a: "If a piece arrives damaged, send us a photo within 7 days and we’ll replace it or refund you in full. Other returns are accepted within 30 days if unused." },
      { doc: "Care guide", sec: "Mugs", keys: ["dishwasher", "microwave", "wash", "clean", "care"], a: "Our mugs and bowls are dishwasher and microwave safe. Hand-painted pieces last longer if washed by hand." },
      { doc: "Studio information", sec: "Hours", keys: ["hours", "open", "visit", "address", "studio"], a: "The studio is open Tuesday to Saturday, 10:00 to 18:00. Visits are welcome without appointment." },
    ];
    const chat = $(".chat", root), side = $(".demo-side", root);
    const add = (html, cls) => { chat.insertAdjacentHTML("beforeend", `<div class="ui-bubble ${cls} step-in">${html}</div>`); chat.scrollTop = chat.scrollHeight; };
    const ask = async (q) => {
      if (!q.trim()) return;
      add(esc(q), "out");
      await wait(450);
      const t = norm(q);
      const scored = kb.map((k) => ({ k, s: k.keys.filter((w) => t.includes(w)).length })).sort((a, b) => b.s - a.s);
      if (!scored[0].s) {
        add(`I couldn’t find this in Atelier Lume’s documents, so I won’t guess. I’ve passed your question to the team, and someone will reply shortly.<cite>No source found · escalated to a human</cite>`, "in");
        side.innerHTML = `<h4>What happened</h4><div class="profile step-in"><div><span>Confidence</span><b>Low</b></div><div><span>Action</span><span>Escalated to human</span></div><div><span>Reason</span><span>No matching source</span></div></div><p class="muted" style="max-width:none;margin-top:12px">The agent only answers from approved content. When it can’t find a source, it hands over instead of inventing an answer.</p>`;
        return;
      }
      const k = scored[0].k;
      add(`${k.a}<cite>Source: ${k.doc} ${k.sec}</cite>`, "in");
      side.innerHTML = `<h4>Answer grounded in</h4><div class="step-in"><div class="src"><b>${k.doc}</b> · ${k.sec}<div class="muted" style="margin-top:4px">“${k.a}”</div></div><div class="profile"><div><span>Confidence</span><b>High</b></div><div><span>Channel</span><span>Website chat (simulated)</span></div></div></div>`;
    };
    $$("[data-q]", root).forEach((b) => b.addEventListener("click", () => ask(b.dataset.q)));
    $("form", root).addEventListener("submit", (e) => { e.preventDefault(); const i = $("input", root); ask(i.value); i.value = ""; });
    add("Hi! I’m the assistant for Atelier Lume, a ceramics studio. Ask me about shipping, returns, care or visits.", "in");
  };

  // ───────────── Sales: scripted qualification → lead profile
  demos.sales = (root) => {
    const qs = [
      { k: "need", q: "Hi, thanks for reaching out to Brightline Solar. What are you looking for?", o: ["Solar for my home", "Solar for my business", "Battery storage", "Just researching"] },
      { k: "size", q: "Got it. How big is the property?", o: ["Small (up to 100 m²)", "Medium (100–300 m²)", "Large (300 m²+)"] },
      { k: "timeline", q: "When would you like to install?", o: ["Within 1 month", "In 1–3 months", "Later this year", "Not sure yet"] },
      { k: "budget", q: "Do you have a budget range in mind?", o: ["Under $5k", "$5k–$15k", "Above $15k", "I’d like a quote first"] },
    ];
    const ans = {};
    let step = 0;
    const chat = $(".chat", root), opts = $(".opts", root), side = $(".demo-side", root);
    const add = (t, cls) => { chat.insertAdjacentHTML("beforeend", `<div class="ui-bubble ${cls} step-in">${esc(t)}</div>`); chat.scrollTop = chat.scrollHeight; };
    const next = async () => {
      if (step < qs.length) {
        await wait(400);
        add(qs[step].q, "in");
        opts.innerHTML = qs[step].o.map((o) => `<button class="opt">${esc(o)}</button>`).join("");
        $$("button", opts).forEach((b) => b.addEventListener("click", () => { ans[qs[step].k] = b.textContent; add(b.textContent, "out"); opts.innerHTML = ""; step++; next(); }));
      } else finish();
    };
    const finish = async () => {
      await wait(400);
      let score = 40;
      if (/business|Battery/.test(ans.need)) score += 15;
      if (/researching/.test(ans.need)) score -= 20;
      if (/1 month/.test(ans.timeline)) score += 25; else if (/1–3/.test(ans.timeline)) score += 15; else if (/Not sure/.test(ans.timeline)) score -= 10;
      if (/Above|5k–15k/.test(ans.budget)) score += 15; else if (/Under/.test(ans.budget)) score += 0; else score += 5;
      if (/Large/.test(ans.size)) score += 5;
      score = Math.max(5, Math.min(98, score));
      const tier = score >= 75 ? "Hot" : score >= 50 ? "Warm" : "Nurture";
      const rec = /Battery/.test(ans.need) ? "Home battery + backup package" : /business/.test(ans.need) ? "Commercial rooftop assessment" : "Residential solar starter kit";
      add(tier === "Nurture" ? "Thanks! I’ll send you our buying guide, and we can talk whenever you’re ready." : "Thanks! A specialist can walk you through options. Would you like a call this week?", "in");
      side.innerHTML = `<div class="step-in"><h4>Lead profile · generated</h4><div class="score">${score}<span class="muted" style="font-size:14px"> / 100 · ${tier}</span></div>
        <div class="profile"><div><span>Need</span><span>${esc(ans.need)}</span></div><div><span>Property</span><span>${esc(ans.size)}</span></div><div><span>Timeline</span><span>${esc(ans.timeline)}</span></div><div><span>Budget</span><span>${esc(ans.budget)}</span></div>
        <div><span>Recommended</span><span>${rec}</span></div><div><span>Next step</span><b>${tier === "Nurture" ? "Follow up in 30 days" : "Hand off to sales · book call"}</b></div></div>
        <p class="muted" style="max-width:none;margin-top:12px">Scoring rules are transparent and set by your team. Booking requires a calendar integration.</p>
        <button class="opt" data-restart style="margin-top:6px">Start a new conversation</button></div>`;
      $("[data-restart]", side).addEventListener("click", () => { step = 0; chat.innerHTML = ""; side.innerHTML = idle; next(); });
    };
    const idle = `<h4>Lead profile</h4><p class="muted" style="max-width:none">Answer the questions to watch the profile build up.</p>`;
    side.innerHTML = idle;
    next();
  };

  // ───────────── Knowledge: answers with document citations and role-based access
  demos.knowledge = (root) => {
    const docs = {
      hb: { t: "Employee Handbook", p: "p. 14" },
      tr: { t: "Travel & Expenses Policy", p: "§3.2" },
      it: { t: "IT Security Guide", p: "§1" },
      ob: { t: "Onboarding Checklist", p: "Week 1" },
      hr: { t: "Compensation Bands 2026", p: "restricted" },
    };
    const qa = [
      { keys: ["vacation", "holiday", "days off", "pto", "leave"], a: "Full-time employees have 25 days of paid leave per year [1]. Requests should be submitted at least two weeks in advance through the HR portal [1].", c: [["hb", "Employees accrue 25 days of paid leave per calendar year…"]] },
      { keys: ["travel", "hotel", "expense", "flight", "per diem"], a: "Hotels are reimbursed up to $180 per night in most cities [1]. Flights over 6 hours may be booked in premium economy [1], and receipts must be submitted within 30 days [2].", c: [["tr", "Accommodation is reimbursed up to $180 per night…"], ["hb", "All expense claims require receipts within 30 days…"]] },
      { keys: ["password", "laptop", "security", "vpn", "2fa", "lost"], a: "Report a lost laptop to IT immediately [1]. All accounts require two-factor authentication, and the VPN must be on when using public Wi-Fi [1].", c: [["it", "Lost or stolen devices must be reported to IT within one hour…"]] },
      { keys: ["first week", "onboarding", "new hire", "start", "day one"], a: "In your first week you’ll get your equipment, complete security training and meet your onboarding buddy [1]. Benefits enrolment closes after 30 days [2].", c: [["ob", "Day 1: equipment pickup · Day 2: security training…"], ["hb", "Benefits enrolment must be completed within 30 days…"]] },
      { keys: ["salary", "compensation", "pay band", "bonus", "ceo"], restricted: true },
    ];
    const chat = $(".chat", root), side = $(".demo-side", root);
    const add = (html, cls) => { chat.insertAdjacentHTML("beforeend", `<div class="ui-bubble ${cls} step-in">${html}</div>`); chat.scrollTop = chat.scrollHeight; };
    const ask = async (q) => {
      if (!q.trim()) return;
      add(esc(q), "out");
      await wait(450);
      const t = norm(q);
      const hit = qa.find((x) => x.keys.some((k) => t.includes(k)));
      if (!hit) {
        add("I couldn’t find this in the documents you have access to. Try rephrasing, or ask the people team.<cite>No matching source</cite>", "in");
        side.innerHTML = `<h4>Sources</h4><p class="muted" style="max-width:none">No passage matched. The assistant does not answer without a source.</p>`;
        return;
      }
      if (hit.restricted) {
        add("That information is in a document your role can’t access, so I can’t answer it. You can request access from HR.<cite>Access restricted · Compensation Bands 2026</cite>", "in");
        side.innerHTML = `<h4>Access control</h4><div class="profile step-in"><div><span>Your role</span><span>Employee (demo)</span></div><div><span>Document</span><span>${docs.hr.t}</span></div><div><span>Visible to</span><span>HR, Leadership</span></div></div><p class="muted" style="max-width:none;margin-top:12px">Permissions are applied before searching, so restricted content never reaches the answer.</p>`;
        return;
      }
      add(hit.a.replace(/\[(\d)\]/g, "<sup>$1</sup>"), "in");
      side.innerHTML = `<h4>Sources</h4><div class="step-in">${hit.c.map(([d, ex], i) => `<div class="src"><sup>${i + 1}</sup> <b>${docs[d].t}</b> · ${docs[d].p}<div class="muted" style="margin-top:4px">“<mark>${esc(ex)}</mark>”</div></div>`).join("")}</div>`;
    };
    $$("[data-q]", root).forEach((b) => b.addEventListener("click", () => ask(b.dataset.q)));
    $("form", root).addEventListener("submit", (e) => { e.preventDefault(); const i = $("input", root); ask(i.value); i.value = ""; });
    add("Hi! I’m Halden & Co.’s internal assistant. I answer from company documents and show my sources.", "in");
    side.innerHTML = `<h4>Sources</h4><p class="muted" style="max-width:none">Ask a question to see the cited passages.</p>`;
  };

  // ───────────── Operations: extract fields from a document → report → approval
  demos.operations = (root) => {
    const doc = `NORTHFIELD PAPER SUPPLY LTD.
INVOICE  No. NP-20418
Date: 12 Nov 2026        Due: 12 Dec 2026

Bill to: Halden & Co. (fictional)

  Recycled copy paper A4 (box)   x12   $  38.00   $  456.00
  Kraft shipping boxes (pack)     x8   $  64.50   $  516.00
  Thermal labels (roll)          x20   $  12.70   $  254.00

                         Subtotal       $ 1,226.00
                         Tax (4.8%)     $    58.85
                         TOTAL          $ 1,284.85

Payment: bank transfer · Ref NP-20418`;
    const fields = [
      ["Supplier", "Northfield Paper Supply Ltd.", "99%", "NORTHFIELD PAPER SUPPLY LTD."],
      ["Invoice no.", "NP-20418", "99%", "NP-20418"],
      ["Issue date", "2026-11-12", "98%", "12 Nov 2026"],
      ["Due date", "2026-12-12", "98%", "12 Dec 2026"],
      ["Line items", "3 items", "96%", "Recycled copy paper"],
      ["Subtotal", "$1,226.00", "99%", "$ 1,226.00"],
      ["Tax", "$58.85", "97%", "$    58.85"],
      ["Total", "$1,284.85", "99%", "$ 1,284.85"],
    ];
    const main = $(".demo-main", root), side = $(".demo-side", root);
    main.innerHTML = `<h4>Example document · fictional invoice</h4><pre class="doc">${esc(doc)}</pre><div style="margin-top:14px"><button class="btn" data-extract>Extract data</button></div>`;
    side.innerHTML = `<h4>Structured record</h4><p class="muted" style="max-width:none">Run the extraction to turn the document into fields.</p>`;
    $("[data-extract]", main).addEventListener("click", async (e) => {
      e.target.disabled = true;
      side.innerHTML = `<h4>Structured record</h4><div class="rec"></div>`;
      const rec = $(".rec", side), pre = $(".doc", main);
      for (const [k, v, c, needle] of fields) {
        pre.innerHTML = esc(doc).replace(esc(needle), `<mark>${esc(needle)}</mark>`);
        rec.insertAdjacentHTML("beforeend", `<div class="field step-in"><span>${k}</span><b>${v}</b><span class="conf">${c}</span></div>`);
        await wait(260);
      }
      pre.innerHTML = esc(doc);
      rec.insertAdjacentHTML("beforeend", `<div style="margin-top:14px" class="step-in"><button class="btn" data-report>Prepare report</button></div>`);
      $("[data-report]", side).addEventListener("click", report);
    });
    const report = async () => {
      side.innerHTML = `<h4>Weekly supplier report · draft</h4><div class="step-in"><table><thead><tr><th>Supplier</th><th>Invoices</th><th>Total</th></tr></thead><tbody>
        <tr><td>Northfield Paper Supply</td><td>1</td><td>$1,284.85</td></tr><tr><td>Coastline Logistics</td><td>3</td><td>$2,140.00</td></tr><tr><td>Brightway Cleaning</td><td>1</td><td>$620.00</td></tr>
        <tr><td><b>Total</b></td><td><b>5</b></td><td><b>$4,044.85</b></td></tr></tbody></table>
        <p class="muted" style="max-width:none;margin:10px 0 0">Other rows are example data. Spreadsheet updated (simulated).</p>
        <div class="profile" style="margin-top:14px"><div><span>Sensitive action</span><span>Schedule payment of $1,284.85</span></div><div><span>Status</span><b data-status>Waiting for human approval</b></div></div>
        <div style="display:flex;gap:8px;margin-top:12px"><button class="btn" data-approve>Approve (simulated)</button><button class="opt" data-reject>Reject</button></div></div>`;
      const done = (t) => { $("[data-status]", side).textContent = t; $$("button", side).forEach((b) => (b.disabled = true)); };
      $("[data-approve]", side).addEventListener("click", () => done("Approved by you · no payment made (demo)"));
      $("[data-reject]", side).addEventListener("click", () => done("Rejected · nothing scheduled"));
    };
  };

  $$("[data-demo]").forEach((el) => demos[el.dataset.demo] && demos[el.dataset.demo](el));
})();
