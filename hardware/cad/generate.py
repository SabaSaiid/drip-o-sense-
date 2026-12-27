#!/usr/bin/env python3
"""Concept model of the Drip-Sense monitor (monitor only, no clamp). Units: mm. y is up, z is front.

Writes print/*.stl (case parts), assembly.stl and, with --parts DIR, one STL per part for rendering.
Standard library only. Dimensions are nominal and have not been checked against purchased parts.
"""
import math
import pathlib
import sys

W, H, D, T = 100.0, 140.0, 36.0, 2.4  # case width, height, depth, wall


def box(x0, y0, z0, x1, y1, z1):
    p = [(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
    quads = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    return [t for a, b, c, d in quads for t in ((p[a], p[b], p[c]), (p[a], p[c], p[d]))]


def cylinder(cx, cy, cz, r, length, axis="z", n=32):
    def pt(a, s):
        u, v = r * math.cos(a), r * math.sin(a)
        return {"z": (cx + u, cy + v, cz + s), "y": (cx + v, cy + s, cz + u), "x": (cx + s, cy + u, cz + v)}[axis]

    out = []
    for i in range(n):
        a, b = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
        c0, c1 = pt(0, 0), pt(0, length)
        c0 = tuple(k - (r if j == {"z": 0, "y": 2, "x": 1}[axis] else 0) for j, k in enumerate(c0))
        c1 = tuple(k - (r if j == {"z": 0, "y": 2, "x": 1}[axis] else 0) for j, k in enumerate(c1))
        out += [(c0, pt(b, 0), pt(a, 0)), (c1, pt(a, length), pt(b, length)),
                (pt(a, 0), pt(b, 0), pt(b, length)), (pt(a, 0), pt(b, length), pt(a, length))]
    return out


def arc_tube(cx, cy, cz, big, small, start, end, n=48, m=16):
    """Tube bent in the x-y plane, with end caps. Angles in degrees."""
    def pt(i, j):
        a = math.radians(start + (end - start) * i / n)
        b = 2 * math.pi * j / m
        r = big + small * math.cos(b)
        return (cx + r * math.cos(a), cy + r * math.sin(a), cz + small * math.sin(b))

    out = []
    for i in range(n):
        for j in range(m):
            out += [(pt(i, j), pt(i + 1, j), pt(i + 1, j + 1)), (pt(i, j), pt(i + 1, j + 1), pt(i, j + 1))]
    for i, flip in ((0, False), (n, True)):
        a = math.radians(start + (end - start) * i / n)
        c = (cx + big * math.cos(a), cy + big * math.sin(a), cz)
        for j in range(m):
            tri = (c, pt(i, j), pt(i, j + 1))
            out.append(tri[::-1] if flip else tri)
    return out


def build():
    hw, mid = W / 2, D / 2
    body = box(-hw, 0, 0, hw, H, T)                                    # back plate
    body += box(-hw, 0, T, -hw + T, H, D - T)                          # sides
    body += box(hw - T, 0, T, hw, H, D - T)
    body += box(-hw + T, H - T, T, hw - T, H, D - T)                   # top
    body += box(-hw + T, 0, T, -8, T, D - T)                           # bottom, with slot for the bag hook
    body += box(8, 0, T, hw - T, T, D - T)
    body += box(-44, 14, T, -30, 27, mid - 6.35)                       # load cell fixed-end mount
    for x in (-33, 33):
        for y in (58, 112):
            body += cylinder(x, y, T, 3.5, 6)                          # board standoffs

    lid = box(-hw, 0, D - T, hw, 78, D)                                # front, with display window
    lid += box(-hw, 106, D - T, hw, H, D)
    lid += box(-hw, 78, D - T, -16, 106, D)
    lid += box(16, 78, D - T, hw, 106, D)

    pole_hook = cylinder(0, H, mid, 5, 14, "y") + arc_tube(-13, H + 14, mid, 13, 5, 0, 215)
    bag_hook = cylinder(0, -20, mid, 3.5, 34.15, "y") + arc_tube(-9, -20, mid, 9, 3.5, -215, 0)

    load_cell = box(-44, 27, mid - 6.35, 36, 39.7, mid + 6.35)
    bag_link = box(-6, 14.15, mid - 6, 6, 27, mid + 6)                  # hangs from the free end only

    pcb = box(-38, 52, 8.4, 38, 118, 10)
    esp32 = box(-13, 90, 10, 13, 116, 13.5)
    hx711 = box(-30, 58, 10, -10, 74, 13)
    battery = box(12, 56, 10, 32, 86, 22)
    oled = box(-17, 77, 27, 17, 107, D - T)
    screen = box(-14, 82, D - T, 14, 100, D - T + 0.6)
    buzzer = cylinder(28, 126, D, 6, 3)
    led_ok = cylinder(-14, 66, D, 3, 2.5)
    led_alarm = cylinder(0, 66, D, 3, 2.5)

    return {
        "body": body, "lid": lid, "pole_hook": pole_hook, "bag_hook": bag_hook, "bag_link": bag_link,
        "load_cell": load_cell, "pcb": pcb, "esp32": esp32, "hx711": hx711, "battery": battery,
        "oled": oled, "screen": screen, "buzzer": buzzer, "led_ok": led_ok, "led_alarm": led_alarm,
    }


def write_stl(path, triangles):
    lines = ["solid drip_sense"]
    for a, b, c in triangles:
        u = [b[i] - a[i] for i in range(3)]
        v = [c[i] - a[i] for i in range(3)]
        n = (u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0])
        k = math.sqrt(sum(x * x for x in n)) or 1.0
        lines.append("facet normal %.4f %.4f %.4f\nouter loop" % tuple(x / k for x in n))
        lines += ["vertex %.3f %.3f %.3f" % p for p in (a, b, c)]
        lines.append("endloop\nendfacet")
    lines.append("endsolid drip_sense")
    path.write_text("\n".join(lines) + "\n")


def main():
    here = pathlib.Path(__file__).resolve().parent
    parts = build()
    (here / "print").mkdir(exist_ok=True)
    for name in ("body", "lid", "pole_hook", "bag_hook"):
        write_stl(here / "print" / f"{name}.stl", parts[name])
    write_stl(here / "assembly.stl", [t for tris in parts.values() for t in tris])
    if "--parts" in sys.argv:
        out = pathlib.Path(sys.argv[sys.argv.index("--parts") + 1])
        out.mkdir(parents=True, exist_ok=True)
        for name, tris in parts.items():
            write_stl(out / f"{name}.stl", tris)


if __name__ == "__main__":
    main()
