/* Forma — geometric artworks for the product portfolio (decorative, aria-hidden).
   Same line language as the Human V2 hero. Generated from formulas so pages stay light.
   Output is byte-identical to scripts/art.py (checked by scripts/test_art.mjs). */
(() => {
  const GRAD = (gid, attrs) => `<linearGradient id="${gid}"${attrs}><stop stop-color="#77736c" stop-opacity=".08"/><stop offset=".5" stop-color="#77736c"/><stop offset="1" stop-color="#161616" stop-opacity=".2"/></linearGradient>`;
  const svg = (kind, body, gid, attrs = "") =>
    `<svg viewBox="0 0 800 600" xmlns="http://www.w3.org/2000/svg" focusable="false" aria-hidden="true"><defs>${GRAD(gid, attrs)}</defs><g class="fart fart-${kind}">${body}</g></svg>`;
  // Python's f"{n:.1f}".rstrip("0").rstrip(".")
  const f = (n) => {
    let s = (Math.round(n * 10) / 10).toFixed(1);
    if (s === "-0.0") s = "0.0";
    return s.replace(/0+$/, "").replace(/\.$/, "");
  };
  const fx1 = (n) => (Math.round(n * 10) / 10).toFixed(1); // Python f"{n:.1f}"
  const rad = (d) => (d * Math.PI) / 180;

  const revenue = (sx = "") => {
    const gid = `gr${sx}`;
    let p = "";
    for (let i = 0; i < 24; i++) {
      const y0 = 400 + i * 6.5, y3 = 150 + i * 14, c1 = 470 + i * 7, c2 = 150 + i * 13;
      p += `<path d="M 30 ${f(y0)} C 250 ${f(c1)}, 470 ${f(c2)}, 770 ${f(y3 - 60)}" fill="none" stroke="url(#${gid})" stroke-width="1.7"/>`;
    }
    return svg("revenue", p, gid);
  };

  const support = (sx = "") => {
    const gid = `gs${sx}`;
    let p = "";
    for (let i = 0; i < 14; i++) {
      p += `<ellipse cx="400" cy="300" rx="${300 - i * 9}" ry="${82 + i * 7}" transform="rotate(${i * 13} 400 300)" fill="none" stroke="url(#${gid})" stroke-width="1.5"/>`;
    }
    for (const [rx, ry, a, t] of [[300, 82, 0, 0.6], [237, 131, 91, 2.2], [183, 173, 169, 4.1]]) {
      const x = 400 + rx * Math.cos(t) * Math.cos(rad(a)) - ry * Math.sin(t) * Math.sin(rad(a));
      const y = 300 + rx * Math.cos(t) * Math.sin(rad(a)) + ry * Math.sin(t) * Math.cos(rad(a));
      p += `<circle cx="${f(x)}" cy="${f(y)}" r="3.5" fill="#77736c" opacity=".7"/>`;
    }
    p += '<circle cx="400" cy="300" r="5" fill="none" stroke="#77736c" stroke-width="1.5"/>';
    return svg("support", p, gid, ' x2="0" y2="1"');
  };

  const sales = (sx = "") => {
    const gid = `gl${sx}`, fx = 600, fy = 300, n = 28;
    let p = "";
    for (let i = 0; i < n; i++) {
      const y = 40 + i * (520 / (n - 1)), cy = y + (fy - y) * 0.55;
      p += `<path d="M 30 ${f(y)} Q 320 ${f(cy)} ${fx} ${fy}" fill="none" stroke="url(#${gid})" stroke-width="1.4"/>`;
    }
    p += `<path d="M ${fx} ${fy} L 775 ${fy}" stroke="#161616" stroke-opacity=".55" stroke-width="1.6"/>`;
    for (const [r, o] of [[7, ".8"], [20, ".35"], [38, ".18"]]) p += `<circle cx="${fx}" cy="${fy}" r="${r}" fill="none" stroke="#77736c" stroke-opacity="${o}" stroke-width="1.4"/>`;
    return svg("sales", p, gid);
  };

  const knowledge = (sx = "") => {
    const gid = `gk${sx}`, layers = 8, w = 270, h = 92;
    let p = "";
    for (let i = 0; i < layers; i++) {
      const y = 430 - i * 38;
      p += `<polygon class="layer" style="animation-delay:${fx1(-i * 0.6)}s" points="400,${y - h} ${400 + w},${y} 400,${y + h} ${400 - w},${y}" fill="none" stroke="url(#${gid})" stroke-width="1.5"/>`;
    }
    const top = 430 - (layers - 1) * 38;
    const L = [130, top], T = [400, top - 92], R = [670, top], Bm = [400, top + 92];
    let g = "";
    for (let k = 1; k < 6; k++) {
      const t = k / 6;
      const a = [L[0] + (T[0] - L[0]) * t, L[1] + (T[1] - L[1]) * t];
      const b = [Bm[0] + (R[0] - Bm[0]) * t, Bm[1] + (R[1] - Bm[1]) * t];
      const c = [L[0] + (Bm[0] - L[0]) * t, L[1] + (Bm[1] - L[1]) * t];
      const d = [T[0] + (R[0] - T[0]) * t, T[1] + (R[1] - T[1]) * t];
      g += `<path d="M ${f(a[0])} ${f(a[1])} L ${f(b[0])} ${f(b[1])} M ${f(c[0])} ${f(c[1])} L ${f(d[0])} ${f(d[1])}"/>`;
    }
    p += `<g class="layer" style="animation-delay:${fx1(-(layers - 1) * 0.6)}s" fill="none" stroke="#77736c" stroke-opacity=".35" stroke-width="1">${g}</g>`;
    return svg("knowledge", p, gid, ' x2="0" y2="1"');
  };

  const operations = (sx = "") => {
    const gid = `go${sx}`, nodes = [];
    for (let c = 0; c < 7; c++) for (let r = 0; r < 4; r++) nodes.push([110 + c * 97, 150 + r * 100 + (c % 2 ? 50 : 0)]);
    const gt = (p, q) => p[0] > q[0] || (p[0] === q[0] && p[1] > q[1]); // Python tuple comparison
    let lines = "", hexes = "", dots = "";
    for (const [x, y] of nodes)
      for (const [x2, y2] of nodes) {
        const d = Math.hypot(x2 - x, y2 - y);
        if (gt([x2, y2], [x, y]) && d > 95 && d < 115) lines += `<path class="flow" d="M ${x} ${y} L ${x2} ${y2}"/>`;
      }
    for (const [x, y] of nodes) {
      const pts = [0, 1, 2, 3, 4, 5].map((k) => `${f(x + 20 * Math.cos(rad(60 * k + 30)))},${f(y + 20 * Math.sin(rad(60 * k + 30)))}`).join(" ");
      hexes += `<polygon points="${pts}"/>`;
    }
    nodes.forEach(([x, y], i) => { if (i % 3 === 0) dots += `<circle cx="${x}" cy="${y}" r="2.5" fill="#77736c" opacity=".6"/>`; });
    return svg("operations", `<g fill="none" stroke="url(#${gid})" stroke-width="1.5">${lines}</g><g fill="none" stroke="#77736c" stroke-opacity=".55" stroke-width="1.3">${hexes}</g>${dots}`, gid);
  };

  const ARTS = { revenue, support, sales, knowledge, operations };
  if (typeof module !== "undefined") module.exports = ARTS;
  if (typeof document !== "undefined")
    document.querySelectorAll("[data-art]").forEach((el) => {
      const fn = ARTS[el.dataset.art];
      if (fn) el.innerHTML = fn(el.dataset.suffix || "");
    });
})();
