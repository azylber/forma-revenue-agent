"""Signature line artwork for each Forma agent, plus the line icon set.
All artwork is inline SVG generated from formulas (light, crisp, no images), decorative and aria-hidden.
Motion lives in CSS (.sig-*) and stops under prefers-reduced-motion."""
import math


def f(n: float) -> str:
    s = f"{n:.1f}"
    return s[:-2] if s.endswith(".0") else s


def _svg(kind: str, vb: str, body: str, extra: str = "") -> str:
    return (f'<svg class="sig sig-{kind}{extra}" viewBox="{vb}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false" '
            f'fill="none" stroke="currentColor" stroke-width="1" vector-effect="non-scaling-stroke">{body}</svg>')


def wave(n: int = 26, vb_w: int = 600, vb_h: int = 260, kind: str = "wave", extra: str = "") -> str:
    """Flowing band of curves that fan out and cross (Revenue signature and page ornaments)."""
    p = []
    for i in range(n):
        t = i / (n - 1)
        y0 = vb_h * (0.98 - 0.30 * t)
        c1x, c1y = vb_w * 0.34, vb_h * (1.10 - 0.05 * t)
        c2x, c2y = vb_w * 0.58, vb_h * (-0.05 + 0.75 * t)
        y3 = vb_h * (0.06 + 0.42 * (1 - t))
        p.append(f'<path d="M0 {f(y0)}C{f(c1x)} {f(c1y)} {f(c2x)} {f(c2y)} {vb_w} {f(y3)}" stroke-opacity="{f(0.22 + 0.5 * math.sin(math.pi * t))}"/>')
    return _svg(kind, f"0 0 {vb_w} {vb_h}", "<g>" + "".join(p) + "</g>", extra)


def support() -> str:
    """Interconnected orbital ellipses (a torus seen at an angle)."""
    p = []
    for i in range(22):
        a = 2 * math.pi * i / 22
        cx, cy = 150 + 26 * math.cos(a), 90 + 12 * math.sin(a)
        p.append(f'<ellipse cx="{f(cx)}" cy="{f(cy)}" rx="96" ry="44" transform="rotate(-14 {f(cx)} {f(cy)})" stroke-opacity="{f(0.35 + 0.45 * (0.5 + 0.5 * math.sin(a)))}"/>')
    return _svg("support", "0 0 300 180", "<g>" + "".join(p) + "</g>")


def sales() -> str:
    """Expanding, directional curves fanning out from one point."""
    p = []
    for i in range(16):
        t = i / 15
        ex, ey = 290 - 10 * t, 14 + 70 * t
        p.append(f'<path d="M24 168Q{f(120 + 40 * t)} {f(40 - 10 * t)} {f(ex)} {f(ey)}" stroke-opacity="{f(0.35 + 0.5 * (1 - t))}"/>')
    return _svg("sales", "0 0 300 180", "<g>" + "".join(p) + "</g>")


def knowledge() -> str:
    """Layered, rotating squares."""
    p = []
    for i in range(9):
        s = 104 - i * 3
        p.append(f'<rect x="{f(150 - s / 2)}" y="{f(90 - s / 2)}" width="{f(s)}" height="{f(s)}" transform="rotate({i * 10} 150 90)" stroke-opacity="{f(0.3 + 0.06 * i)}"/>')
    return _svg("knowledge", "0 0 300 180", "<g>" + "".join(p) + "</g>")


def operations() -> str:
    """Stacked, interconnected circular layers."""
    p = [f'<ellipse cx="150" cy="{f(58 + i * 7)}" rx="92" ry="24" stroke-opacity="{f(0.3 + 0.04 * i)}"/>' for i in range(12)]
    p += ['<path d="M58 58V135M242 58V135" stroke-opacity=".6"/>']
    return _svg("operations", "0 0 300 180", "<g>" + "".join(p) + "</g>")


def rights() -> str:
    """Protective sweep: a band of curves rising and folding over (shield-like motion)."""
    p = []
    for i in range(22):
        t = i / 21
        d = (f"M10 {f(150 - 8 * t)}C90 {f(150 - 10 * t)} {f(130 + 20 * t)} {f(70 + 40 * t)} 200 {f(90 - 18 * t + 30 * t * t)}"
             f"S270 {f(40 + 30 * t)} 295 {f(30 + 24 * t)}")
        p.append(f'<path d="{d}" stroke-opacity="{f(0.2 + 0.55 * math.sin(math.pi * t))}"/>')
    return _svg("rights", "0 0 300 180", "<g>" + "".join(p) + "</g>")


def contract() -> str:
    """Stacked translucent pages (document versions)."""
    p = [f'<path d="M{120 + i * 26} {150 - i * 14}L{120 + i * 26} {70 - i * 14}L{210 + i * 26} {40 - i * 14}L{210 + i * 26} {120 - i * 14}Z" '
         f'fill="currentColor" fill-opacity="{f(0.12 + i * 0.06)}" stroke-opacity=".5"/>' for i in range(3)]
    return _svg("contract", "0 0 300 180", "<g>" + "".join(p) + "</g>")


# Pages carry placeholders; assets/site.js draws the same formulas client-side (keeps pages light).
def slot(spec: str) -> str:
    return f'<i class="sig-slot" data-sig="{spec}"></i>'


def wave_slot(n: int, w: int, h: int, kind: str) -> str:
    return slot(f"wave:{n}:{w}:{h}:{kind}")


SIGNATURE = {k: (lambda k=k: slot(k)) for k in ["revenue", "support", "sales", "knowledge", "operations"]}
SIGNATURE.update({"rights": rights, "contract-intelligence": contract})  # inline SVG (not drawn by site.js)
SVG_SIGNATURE = {"rights": rights, "contract-intelligence": contract, "revenue": lambda: wave(22, 300, 180, "revenue"), "support": support, "sales": sales, "knowledge": knowledge, "operations": operations}

# ───────────── icons (24px grid, 1.6 stroke) ─────────────
ICONS = {
    "users": "M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.8 20c.6-3.3 3.1-5.3 6.2-5.3s5.6 2 6.2 5.3M16 4.8a3.3 3.3 0 0 1 0 6.4M18 14.9c1.8.6 3 2.4 3.3 5.1",
    "team": "M7 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM17 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 19.5c.4-3 2.3-5 5-5s4.6 2 5 5M12 19.5c.4-3 2.3-5 5-5s4.6 2 5 5",
    "user": "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5c.8-3.8 3.7-6 7.5-6s6.7 2.2 7.5 6",
    "bolt": "M13 3 5.5 13.5H12L11 21l7.5-10.5H12z",
    "chart": "M5 19.5V13M10 19.5V9M15 19.5v-8M20 19.5V5",
    "chat": "M4.5 5.5h15v10h-8l-4.5 4v-4h-2.5z",
    "shield": "M12 3.5 19 6v5.5c0 4.5-3 7.7-7 9-4-1.3-7-4.5-7-9V6z",
    "layers": "M12 3.5 21 8l-9 4.5L3 8zM3 12l9 4.5 9-4.5M3 16l9 4.5 9-4.5",
    "megaphone": "M4 10v4l3 .5 9 4.5V5L7 9.5zM7 9.5v5M16 9a3 3 0 0 1 0 6M8 14.8l1 4.2h2.5l-.8-3.6",
    "calendar": "M4.5 6.5h15v13h-15zM4.5 10.5h15M8.5 4v4M15.5 4v4",
    "sparkle": "M12 3.5l1.7 4.6 4.6 1.7-4.6 1.7L12 16.1l-1.7-4.6-4.6-1.7 4.6-1.7zM18.5 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z",
    "send": "M4 12 20 4l-4.5 16-3.8-6.7zM11.7 13.3 20 4",
    "folder": "M3.5 6.5h6l2 2h9v10h-17z",
    "search": "M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5 20 20",
    "file": "M6 3.5h8l4 4v13H6zM14 3.5v4h4",
    "check": "M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM8.5 12.2l2.4 2.4 4.6-4.8",
    "tick": "M5 12.5l4.5 4.5L19 7.5",
    "tag": "M3.5 12.3V4.5h7.8l9 9-7.8 7.8zM8 9h.01",
    "coins": "M12 9.5c4.1 0 7.5-1.3 7.5-3S16.1 3.5 12 3.5 4.5 4.8 4.5 6.5s3.4 3 7.5 3zM4.5 6.5v5c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-5M4.5 11.5v5c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-5",
    "box": "M12 3.5 20 7.5v9L12 20.5 4 16.5v-9zM4 7.5l8 4 8-4M12 11.5v9",
    "sliders": "M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M10 15v4",
    "building": "M5 20.5V4.5h9v16M14 9.5h5v11M3.5 20.5h17M8 8h3M8 11.5h3M8 15h3",
    "arrow": "M5 12h14M13 6l6 6-6 6",
    "arrowUpRight": "M7 17 17 7M8.5 7H17v8.5",
    "chevron": "M6 9.5l6 6 6-6",
    "replay": "M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4v3.5H8",
    "dots": "M6 12h.01M12 12h.01M18 12h.01",
    "pin": "M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
}


def icon(name: str, size: int = 22, cls: str = "") -> str:
    assert name in ICONS, name
    return (f'<svg class="ic {cls}" width="{size}" height="{size}" fill="none" stroke="currentColor" stroke-width="1.6" '
            f'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><use href="/assets/icons.svg#{name}"/></svg>')


def sprite() -> str:
    return ('<svg xmlns="http://www.w3.org/2000/svg">' + "".join(f'<symbol id="{k}" viewBox="0 0 24 24"><path d="{v}"/></symbol>' for k, v in ICONS.items()) + "</svg>\n")
