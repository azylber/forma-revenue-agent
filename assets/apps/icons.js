// Forma product icon set: same 24px line style as the website sprite (assets/icons.svg), shared by Rights
// and Contract Intelligence. Decorative by default (aria-hidden); pass a label for standalone icons.
const P = {
  grid: "M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z",
  cases: "M4 5.5h16v13H4zM4 9.5h16M8 13h3M8 15.5h6",
  search: "M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5 20 20",
  layers: "M12 3.5 21 8l-9 4.5L3 8zM3 12l9 4.5 9-4.5M3 16l9 4.5 9-4.5",
  store: "M4 9.5 5.5 4.5h13L20 9.5M4 9.5h16M4 9.5c0 1.4 1.1 2.5 2.7 2.5S9.3 10.9 9.3 9.5c0 1.4 1.1 2.5 2.7 2.5s2.7-1.1 2.7-2.5c0 1.4 1.1 2.5 2.6 2.5S20 10.9 20 9.5M5.5 12v7.5h13V12M10 19.5v-4h4v4",
  shield: "M12 3.5 19 6v5.5c0 4.5-3 7.7-7 9-4-1.3-7-4.5-7-9V6z",
  shieldCheck: "M12 3.5 19 6v5.5c0 4.5-3 7.7-7 9-4-1.3-7-4.5-7-9V6zM9 12l2.2 2.2L15.5 10",
  settings: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 13.5a7.6 7.6 0 0 0 0-3l2-1.5-2-3.4-2.4.9a7.5 7.5 0 0 0-2.6-1.5L14 2.5h-4l-.4 2.5A7.5 7.5 0 0 0 7 6.5l-2.4-.9-2 3.4 2 1.5a7.6 7.6 0 0 0 0 3l-2 1.5 2 3.4 2.4-.9a7.5 7.5 0 0 0 2.6 1.5l.4 2.5h4l.4-2.5a7.5 7.5 0 0 0 2.6-1.5l2.4.9 2-3.4z",
  plus: "M12 5v14M5 12h14",
  arrow: "M5 12h14M13 6l6 6-6 6",
  arrowLeft: "M19 12H5M11 6l-6 6 6 6",
  chevron: "M6 9.5l6 6 6-6",
  chevronRight: "M9.5 6l6 6-6 6",
  dots: "M6 12h.01M12 12h.01M18 12h.01",
  tag: "M3.5 12.3V4.5h7.8l9 9-7.8 7.8zM8 9h.01",
  price: "M12 3.5v17M16 7.5c-.6-1.4-2.1-2.3-4-2.3-2.4 0-4 1.3-4 3.1 0 4.4 8.3 2.3 8.3 6.6 0 1.9-1.8 3.3-4.3 3.3-2 0-3.7-1-4.3-2.6",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  external: "M14 4.5h5.5V10M19.5 4.5 11 13M18 14v5.5H4.5V6H10",
  sparkle: "M12 3.5l1.7 4.6 4.6 1.7-4.6 1.7L12 16.1l-1.7-4.6-4.6-1.7 4.6-1.7zM18.5 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z",
  compare: "M8.5 4.5h-4v15h4M15.5 4.5h4v15h-4M12 3v18",
  overlay: "M4.5 8.5h11v11h-11zM8.5 4.5h11v11",
  zoomIn: "M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5 20 20M10.5 8v5M8 10.5h5",
  zoomOut: "M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5 20 20M8 10.5h5",
  expand: "M4.5 9.5v-5h5M19.5 9.5v-5h-5M4.5 14.5v5h5M19.5 14.5v5h-5",
  collapse: "M9.5 4.5v5h-5M14.5 4.5v5h5M9.5 19.5v-5h-5M14.5 19.5v-5h5",
  reset: "M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4v3.5H8",
  sync: "M5 9.5h11.5L13 6M19 14.5H7.5L11 18",
  x: "M6 6l12 12M18 6 6 18",
  check: "M5 12.5l4.5 4.5L19 7.5",
  checkCircle: "M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM8.5 12.2l2.4 2.4 4.6-4.8",
  clock: "M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM12 7.5V12l3 2",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5c.8-3.8 3.7-6 7.5-6s6.7 2.2 7.5 6",
  note: "M5.5 4.5h13v15h-13zM8.5 9h7M8.5 12.5h7M8.5 16h4",
  flag: "M5.5 21V4.5M5.5 4.5h11l-2 4 2 4h-11",
  download: "M12 4v11M7 10.5l5 5 5-5M4.5 19.5h15",
  upload: "M12 15.5V4.5M7 9l5-5 5 5M4.5 19.5h15",
  share: "M12 15V4.5M7.5 8.5 12 4l4.5 4.5M5 12v7.5h14V12",
  file: "M6 3.5h8l4 4v13H6zM14 3.5v4h4",
  folder: "M3.5 6.5h6l2 2h9v10h-17z",
  templates: "M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z",
  scale: "M12 4v16M8 20h8M5 7.5h14M7.5 7.5 4.5 14c0 1.4 1.3 2.5 3 2.5s3-1.1 3-2.5zM16.5 7.5l-3 6.5c0 1.4 1.3 2.5 3 2.5s3-1.1 3-2.5z",
  shieldOff: "M12 3.5 19 6v5.5c0 4.5-3 7.7-7 9-4-1.3-7-4.5-7-9V6zM8.5 8.5l7 7",
  percent: "M6 18 18 6M7.5 9.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM16.5 18.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
  list: "M9 7h11M9 12h11M9 17h11M4.5 7h.01M4.5 12h.01M4.5 17h.01",
  calendar: "M4.5 6.5h15v13h-15zM4.5 10.5h15M8.5 4v4M15.5 4v4",
  alert: "M12 4 21 19.5H3zM12 10v4M12 17h.01",
  info: "M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM12 11v5M12 8h.01",
  send: "M4 12 20 4l-4.5 16-3.8-6.7zM11.7 13.3 20 4",
  arrowUp: "M12 19V5M6 11l6-6 6 6",
  eye: "M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  history: "M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4v3.5H8M12 8v4l2.5 1.5",
  globe: "M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM3.5 12h17M12 3.5c2.3 2.3 3.3 5.2 3.3 8.5s-1 6.2-3.3 8.5c-2.3-2.3-3.3-5.2-3.3-8.5s1-6.2 3.3-8.5z",
  bell: "M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 20.5h4",
  image: "M4.5 5.5h15v13h-15zM4.5 15.5l4.5-4.5 4 4 2.5-2.5 4 4M15 9.5h.01",
  hash: "M9.5 4 8 20M16 4l-1.5 16M4.5 9h16M3.5 15h16",
  obligation: "M8 6.5h11M8 12h11M8 17.5h11M4.5 6.5l.8.8 1.4-1.6M4.5 12l.8.8 1.4-1.6M4.5 17.5l.8.8 1.4-1.6",
  minusCircle: "M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM8 12h8",
  plusCircle: "M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM8 12h8M12 8v8",
  move: "M12 3.5v17M8.5 7 12 3.5 15.5 7M8.5 17l3.5 3.5 3.5-3.5",
  handle: "M10 6h.01M14 6h.01M10 12h.01M14 12h.01M10 18h.01M14 18h.01",
  menu: "M4.5 7h15M4.5 12h15M4.5 17h15",
  chat: "M4.5 5.5h15v10h-8l-4.5 4v-4h-2.5z",
};

export function icon(name, size = 18, label = "") {
  const d = P[name] ?? P.dots;
  const a11y = label ? `role="img" aria-label="${label}"` : 'aria-hidden="true" focusable="false"';
  return `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" ${a11y}><path d="${d}"/></svg>`;
}

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** Forma signature wave (same formula as the website's scripts/art.py), as an SVG string. */
export function wave({ n = 26, w = 600, h = 260, cls = "", gradient = "" } = {}) {
  const f = (v) => String(Math.round(v * 10) / 10);
  const paths = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const d = `M0 ${f(h * (0.98 - 0.3 * t))}C${f(w * 0.34)} ${f(h * (1.1 - 0.05 * t))} ${f(w * 0.58)} ${f(h * (-0.05 + 0.75 * t))} ${w} ${f(h * (0.06 + 0.42 * (1 - t)))}`;
    paths.push(`<path d="${d}" stroke-opacity="${f(0.22 + 0.5 * Math.sin(Math.PI * t))}"/>`);
  }
  const stroke = gradient ? `url(#${gradient})` : "currentColor";
  const defs = gradient ? `<defs><linearGradient id="${gradient}" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="currentColor" stop-opacity=".1"/><stop offset=".55" stop-color="currentColor"/><stop offset="1" stop-color="currentColor" stop-opacity=".35"/></linearGradient></defs>` : "";
  return `<svg class="wave ${cls}" viewBox="0 0 ${w} ${h}" fill="none" stroke="${stroke}" stroke-width="1" aria-hidden="true" focusable="false" preserveAspectRatio="none">${defs}<g>${paths.join("")}</g></svg>`;
}
