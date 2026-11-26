"""Geometric artworks in the Forma Human V2 language: fine gradient strokes, monochrome, slow motion.
Each returns an inline SVG (viewBox 800x600) with a unique gradient id."""
import math

GRAD = ('<linearGradient id="{gid}"{attrs}><stop stop-color="#77736c" stop-opacity=".08"/>'
        '<stop offset=".5" stop-color="#77736c"/><stop offset="1" stop-color="#161616" stop-opacity=".2"/></linearGradient>')


def _svg(kind: str, body: str, gid: str, grad_attrs: str = "") -> str:
    return (f'<svg viewBox="0 0 800 600" xmlns="http://www.w3.org/2000/svg" focusable="false" aria-hidden="true">'
            f'<defs>{GRAD.format(gid=gid, attrs=grad_attrs)}</defs><g class="fart fart-{kind}">{body}</g></svg>')


def f(n: float) -> str:
    return f"{n:.1f}".rstrip("0").rstrip(".")


def revenue(suffix: str = "") -> str:
    """Flowing, fanning waves rising left to right: growth and momentum."""
    gid = f"gr{suffix}"
    paths = []
    for i in range(24):
        y0, y3 = 400 + i * 6.5, 150 + i * 14
        c1, c2 = 470 + i * 7, 150 + i * 13
        paths.append(f'<path d="M 30 {f(y0)} C 250 {f(c1)}, 470 {f(c2)}, 770 {f(y3 - 60)}" fill="none" stroke="url(#{gid})" stroke-width="1.7"/>')
    return _svg("revenue", "".join(paths), gid)


def support(suffix: str = "") -> str:
    """Overlapping orbital curves around a shared centre: connection and continuous availability."""
    gid = f"gs{suffix}"
    parts = []
    for i in range(14):
        rx, ry, a = 300 - i * 9, 82 + i * 7, i * 13
        parts.append(f'<ellipse cx="400" cy="300" rx="{rx}" ry="{ry}" transform="rotate({a} 400 300)" fill="none" stroke="url(#{gid})" stroke-width="1.5"/>')
    for k, (rx, ry, a, t) in enumerate([(300, 82, 0, 0.6), (237, 131, 91, 2.2), (183, 173, 169, 4.1)]):
        x = 400 + rx * math.cos(t) * math.cos(math.radians(a)) - ry * math.sin(t) * math.sin(math.radians(a))
        y = 300 + rx * math.cos(t) * math.sin(math.radians(a)) + ry * math.sin(t) * math.cos(math.radians(a))
        parts.append(f'<circle cx="{f(x)}" cy="{f(y)}" r="3.5" fill="#77736c" opacity=".7"/>')
    parts.append('<circle cx="400" cy="300" r="5" fill="none" stroke="#77736c" stroke-width="1.5"/>')
    return _svg("support", "".join(parts), gid, ' x2="0" y2="1"')


def sales(suffix: str = "") -> str:
    """Many lines converging into one focal point, then a single line out: opportunity and conversion."""
    gid = f"gl{suffix}"
    fx, fy = 600, 300
    parts = []
    n = 28
    for i in range(n):
        y = 40 + i * (520 / (n - 1))
        cx, cy = 320, y + (fy - y) * 0.55
        parts.append(f'<path d="M 30 {f(y)} Q {cx} {f(cy)} {fx} {fy}" fill="none" stroke="url(#{gid})" stroke-width="1.4"/>')
    parts.append(f'<path d="M {fx} {fy} L 775 {fy}" stroke="#161616" stroke-opacity=".55" stroke-width="1.6"/>')
    for r, o in [(7, ".8"), (20, ".35"), (38, ".18")]:
        parts.append(f'<circle cx="{fx}" cy="{fy}" r="{r}" fill="none" stroke="#77736c" stroke-opacity="{o}" stroke-width="1.4"/>')
    return _svg("sales", "".join(parts), gid)


def knowledge(suffix: str = "") -> str:
    """Stacked isometric planes with an indexed top layer: organized intelligence."""
    gid = f"gk{suffix}"
    parts = []
    layers = 8
    for i in range(layers):
        y = 430 - i * 38
        w, h = 270, 92
        delay = f"{-i * 0.6:.1f}s"
        pts = f"400,{y - h} {400 + w},{y} 400,{y + h} {400 - w},{y}"
        parts.append(f'<polygon class="layer" style="animation-delay:{delay}" points="{pts}" fill="none" stroke="url(#{gid})" stroke-width="1.5"/>')
    top = 430 - (layers - 1) * 38
    # index lines on the top plane, parallel to both edges
    grid = []
    L, T, R, B = (130, top), (400, top - 92), (670, top), (400, top + 92)
    for k in range(1, 6):
        t = k / 6
        a = (L[0] + (T[0] - L[0]) * t, L[1] + (T[1] - L[1]) * t)
        b = (B[0] + (R[0] - B[0]) * t, B[1] + (R[1] - B[1]) * t)
        c = (L[0] + (B[0] - L[0]) * t, L[1] + (B[1] - L[1]) * t)
        d = (T[0] + (R[0] - T[0]) * t, T[1] + (R[1] - T[1]) * t)
        grid.append(f'<path d="M {f(a[0])} {f(a[1])} L {f(b[0])} {f(b[1])} M {f(c[0])} {f(c[1])} L {f(d[0])} {f(d[1])}"/>')
    parts.append(f'<g class="layer" style="animation-delay:{-(layers - 1) * 0.6:.1f}s" fill="none" stroke="#77736c" stroke-opacity=".35" stroke-width="1">{"".join(grid)}</g>')
    return _svg("knowledge", "".join(parts), gid, ' x2="0" y2="1"')


def operations(suffix: str = "") -> str:
    """A lattice of repeating hexagonal units connected by flowing lines: coordinated workflows."""
    gid = f"go{suffix}"
    cols, rows = 7, 4
    nodes = [(110 + c * 97, 150 + r * 100 + (50 if c % 2 else 0)) for c in range(cols) for r in range(rows)]
    lines = []
    for (x, y) in nodes:
        for (x2, y2) in nodes:
            d = math.hypot(x2 - x, y2 - y)
            if (x2, y2) > (x, y) and 95 < d < 115:
                lines.append(f'<path class="flow" d="M {x} {y} L {x2} {y2}"/>')
    hexes = []
    for (x, y) in nodes:
        pts = " ".join(f"{f(x + 20 * math.cos(math.radians(60 * k + 30)))},{f(y + 20 * math.sin(math.radians(60 * k + 30)))}" for k in range(6))
        hexes.append(f'<polygon points="{pts}"/>')
    body = (f'<g fill="none" stroke="url(#{gid})" stroke-width="1.5">{"".join(lines)}</g>'
            f'<g fill="none" stroke="#77736c" stroke-opacity=".55" stroke-width="1.3">{"".join(hexes)}</g>'
            + "".join(f'<circle cx="{x}" cy="{y}" r="2.5" fill="#77736c" opacity=".6"/>' for (x, y) in nodes[::3]))
    return _svg("operations", body, gid)


ARTS = {"revenue": revenue, "support": support, "sales": sales, "knowledge": knowledge, "operations": operations}
