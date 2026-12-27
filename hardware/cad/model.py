"""Parametric CAD of the monitor (build123d). Dimensions come from design/params.json and are nominal.

Load path, all metal: pole hook -> spine strap -> load cell fixed end -> free end -> bag link -> bag hook.
The printed case hangs off the spine and carries none of the bag's weight.
Axes: x right, y up, z front. Units mm.
"""
import json
import pathlib

from build123d import (Align, Axis, Box, BuildLine, CenterArc, Color, Compound, Cylinder, ExportDXF, ExportSVG,
                       LineType, Pos, Rot, Circle, Plane, export_step, export_stl, fillet, sweep)

ROOT = pathlib.Path(__file__).resolve().parents[2]
P = json.loads((ROOT / "design/params.json").read_text())
CASE, CELL, HOOK = P["enclosure"], P["loadcell"], P["hook"]
W, H, D, T = CASE["width"], CASE["height"], CASE["depth"], CASE["wall"]
MID = D / 2
CELL_Y = 33.0  # load cell centre height
LO = (Align.MIN, Align.MIN, Align.MIN)


def box(x0, y0, z0, x1, y1, z1):
    return Pos(x0, y0, z0) * Box(x1 - x0, y1 - y0, z1 - z0, align=LO)


def rod(x, y0, y1, r):
    return Pos(x, (y0 + y1) / 2, MID) * Rot(90, 0, 0) * Cylinder(r, y1 - y0)


def hook(cx, cy, start, size):
    """Rod bent in the x-y plane."""
    with BuildLine() as path:
        CenterArc((cx, cy, MID), HOOK["bend_r"], start, size)
    line = path.wires()[0]
    face = Plane(origin=line @ 0, z_dir=line % 0) * Circle(HOOK["rod_d"] / 2)
    return sweep(face, path=line)


def load_cell():
    half, hy = CELL["length"] / 2, CELL["height"] / 2
    cx = -4.0
    bar = box(cx - half, CELL_Y - hy, MID - CELL["width"] / 2, cx + half, CELL_Y + hy, MID + CELL["width"] / 2)
    for x in (cx - 9, cx + 9):  # binocular holes and the slot between them
        bar -= Pos(x, CELL_Y, MID) * Cylinder(4.5, CELL["width"] + 2)
    return bar - box(cx - 9, CELL_Y - 2, MID - 8, cx + 9, CELL_Y + 2, MID + 8)


def build():
    hw = W / 2
    hy = CELL["height"] / 2
    shell = box(-hw, 0, 0, hw, H, D - T)
    shell = fillet(shell.edges().filter_by(Axis.Z), 6)
    shell -= box(-hw + T, T, T, hw - T, H - T, D)
    shell -= box(21, -1, MID - 7, 33, T + 1, MID + 7)  # bag link passes through
    shell -= box(-6, H - T - 1, MID - 7, 6, H + 1, MID + 7)  # spine passes through
    for x in (-33, 33):
        for y in (58, 112):
            shell += Pos(x, y, T + 3) * Cylinder(3.5, 6) - Pos(x, y, T + 3) * Cylinder(1.25, 6.2)
    lid = fillet(box(-hw, 0, D - T, hw, H, D).edges().filter_by(Axis.Z), 6)
    lid -= box(-16, 78, D - T - 1, 16, 106, D + 1)  # display window
    lid -= Pos(28, 126, D) * Cylinder(3.2, 8)  # buzzer sound hole
    for x in (-14, 0):
        lid -= Pos(x, 66, D) * Cylinder(3.1, 8)

    # Spine: down the left side from the pole hook to the load cell's fixed end (stops at top face y = CELL_Y + hy).
    spine = box(-46.5, CELL_Y + hy, 3, -40, H - T - 4, MID + 6)  # 6.5 mm: 4 mm flexed 1.8 mm in FEM
    spine += box(-46.5, H - T - 10, MID - 5, 5, H - T - 4, MID + 5)
    spine += box(-40.5, CELL_Y + hy, MID - 6, -26, CELL_Y + hy + 4, MID + 6)

    pole_hook = rod(0, H - T - 6, H + 14, 5) + Pos(-13, H + 14, MID) * _bent(13, 5, 0, 215)
    bag_link = box(22, -6, MID - 6, 32, CELL_Y - hy, MID + 6)  # from the free end
    bag_link += box(0, -6, MID - 6, 32, -1, MID + 6)
    bag_hook = rod(0, -20, -3, HOOK["rod_d"] / 2) + hook(-HOOK["bend_r"], -20, -215, 215)

    return {
        "body": shell, "lid": lid, "spine": spine, "pole_hook": pole_hook, "bag_hook": bag_hook,
        "bag_link": bag_link, "load_cell": load_cell(),
        "pcb": box(-36, 52, 8.4, 38, 118, 10), "esp32": box(-13, 90, 10, 13, 116, 13.5),
        "hx711": box(-30, 58, 10, -10, 74, 13), "battery": box(12, 56, 10, 32, 86, 22),
        "oled": box(-17, 77, 27, 17, 107, D - T), "screen": box(-14, 82, D - T, 14, 100, D - T + 0.6),
        "buzzer": Pos(28, 126, D - T - 2.0) * Cylinder(6, 4),
        "led_ok": Pos(-14, 66, D - 0.5) * Cylinder(3, 3), "led_alarm": Pos(0, 66, D - 0.5) * Cylinder(3, 3),
    }


def _bent(big, small, start, size):
    with BuildLine() as path:
        CenterArc((0, 0, 0), big, start, size)
    line = path.wires()[0]
    return sweep(Plane(origin=line @ 0, z_dir=line % 0) * Circle(small), path=line)


COLORS = {"body": (0.85, 0.87, 0.9), "lid": (0.2, 0.45, 0.75), "spine": (0.55, 0.57, 0.6), "pcb": (0.05, 0.4, 0.2),
          "battery": (0.1, 0.25, 0.6), "screen": (0.05, 0.1, 0.15), "led_ok": (0.1, 0.8, 0.2),
          "led_alarm": (0.9, 0.1, 0.1), "load_cell": (0.75, 0.76, 0.78)}
PRINTED = ("body", "lid")


def drawing(assembly, out):
    """Front and side views with hidden lines, as DXF and SVG."""
    views = []
    for origin, up, shift in (((0, 70, 900), (0, 1, 0), 0), ((900, 70, 18), (0, 1, 0), 160)):
        visible, hidden = assembly.project_to_viewport(origin, up, look_at=(0, 70, 18))
        views.append((Compound(visible).moved(Pos(shift, 0)), Compound(hidden).moved(Pos(shift, 0))))
    for exporter, suffix in ((ExportDXF(), "dxf"), (ExportSVG(scale=2), "svg")):
        exporter.add_layer("visible")
        exporter.add_layer("hidden", line_type=LineType.ISO_DASH)
        for visible, hidden in views:
            exporter.add_shape(visible, layer="visible")
            exporter.add_shape(hidden, layer="hidden")
        exporter.write(out / f"general_arrangement.{suffix}")


def main():
    here = pathlib.Path(__file__).resolve().parent
    out = here / "out"
    (out / "parts").mkdir(parents=True, exist_ok=True)
    (here / "print").mkdir(exist_ok=True)
    parts = build()
    listing = []
    for name, shape in parts.items():
        shape.label = name
        shape.color = Color(*COLORS.get(name, (0.3, 0.3, 0.32)))
        export_stl(shape, out / "parts" / f"{name}.stl", tolerance=0.05)
        export_step(shape, out / "parts" / f"{name}.step")
        size = shape.bounding_box().size
        listing.append({"name": name, "size_mm": [round(size.X, 1), round(size.Y, 1), round(size.Z, 1)],
                        "volume_mm3": round(shape.volume)})
    for name in PRINTED:
        export_stl(parts[name], here / "print" / f"{name}.stl", tolerance=0.05)
    assembly = Compound(label="drip_sense", children=list(parts.values()))
    export_step(assembly, here / "assembly.step")
    export_stl(assembly, here / "assembly.stl", tolerance=0.1)
    drawing(assembly, here)
    (here / "parts.json").write_text(json.dumps(listing, indent=2) + "\n")
    clashes = []
    for a, b in (("load_cell", "body"), ("spine", "load_cell"), ("buzzer", "lid"), ("spine", "pcb"), ("battery", "pcb"),
                 ("bag_link", "body"), ("bag_hook", "body"), ("spine", "body"), ("bag_link", "spine")):
        hit = parts[a] & parts[b]
        volume = sum(s.volume for s in hit.solids()) if hit else 0
        if volume > 1:
            clashes.append(f"{a}/{b} {volume:.0f} mm3")
    print(f"{len(parts)} parts; clashes: {clashes or 'none'}")


if __name__ == "__main__":
    main()
