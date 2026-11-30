// Mobile menu for the site header: a fixed button opens the header nav as a full-screen panel.
(function () {
  var mq = window.matchMedia("(max-width: 860px)");
  var html = document.documentElement;
  var b = document.createElement("button");
  b.type = "button"; b.className = "mnav-btn"; b.setAttribute("aria-expanded", "false");
  var lab = function () { return (html.lang || "pt").slice(0, 2) === "en" ? ["Open menu", "Close menu"] : (html.lang || "").slice(0, 2) === "es" ? ["Abrir menú", "Cerrar menú"] : ["Abrir menu", "Fechar menu"]; };
  var icon = function (open) { return open
    ? '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>'
    : '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>'; };
  var set = function (open) {
    html.classList.toggle("nav-open", open);
    b.setAttribute("aria-expanded", String(open)); b.setAttribute("aria-label", lab()[open ? 1 : 0]); b.innerHTML = icon(open);
  };
  set(false);
  b.addEventListener("click", function () { set(!html.classList.contains("nav-open")); });
  document.addEventListener("click", function (e) {
    var a = e.target && e.target.closest ? e.target.closest("nav a") : null;
    if (a && html.classList.contains("nav-open")) set(false);
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") set(false); });
  mq.addEventListener("change", function () { if (!mq.matches) set(false); });
  document.body.appendChild(b);
})();
