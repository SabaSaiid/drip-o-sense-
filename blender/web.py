"""Export the device, bag and pole as one GLB for the website and the app.

blender -b --factory-startup -P blender/web.py
"""
import math
import pathlib
import sys

import bpy

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from scene import LOOK, ROOT, material, pos, setup  # noqa: E402

OUT = ROOT / "dashboard/public/models/drip_sense.glb"
HOOK_X = -8  # where the bag hook hangs, mm


def finish(obj, name, mat, **props):
    """Bake the transform, so in the GLB every node sits at the origin unless the web page moves it."""
    obj.name = name
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.convert(target="MESH")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(35))
    for key, value in props.items():
        obj[key] = value
    return obj


def pillow(centre, size, seam=0.0, taper=0.0):
    """A filled plastic pouch: fat in the middle, flat at a welded seam, narrower towards the bottom."""
    n = 40
    w, h, d = size[0] / 200, size[1] / 200, size[2] / 200
    verts, faces = [], []
    for face in (-1, 1):
        for j in range(n + 1):
            for i in range(n + 1):
                u, v = 2 * i / n - 1, 2 * j / n - 1
                # Map the square to a rounded rectangle.
                x, z = u * math.sqrt(1 - 0.16 * v ** 8), v * math.sqrt(1 - 0.05 * u ** 8)
                thick = (1 - abs(u) ** 3.2) ** 0.55 * (1 - abs(v) ** 5) ** 0.55
                verts.append((x * w * (1 - taper * (1 - v) / 2), face * (d * thick + 0.004), z * h))
        base = len(verts) - (n + 1) ** 2
        for j in range(n):
            for i in range(n):
                q = [base + j * (n + 1) + i, base + j * (n + 1) + i + 1, base + (j + 1) * (n + 1) + i + 1, base + (j + 1) * (n + 1) + i]
                faces.append(q if face < 0 else q[::-1])
    mesh = bpy.data.meshes.new("pillow")
    mesh.from_pydata(verts, [], faces)
    obj = bpy.data.objects.new("pillow", mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = pos(*centre)
    if seam:
        bpy.ops.mesh.primitive_cube_add(size=1, location=pos(*centre))
        rim = bpy.context.object
        rim.scale = ((size[0] + seam) / 100, 0.012, (size[1] + seam) / 100)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        mod = rim.modifiers.new("bevel", "BEVEL")
        mod.width, mod.segments, mod.affect = 0.1, 8, "EDGES"
        mod.limit_method = "WEIGHT"
        weight = rim.data.attributes.new("bevel_weight_edge", "FLOAT", "EDGE")
        for e in rim.data.edges:  # round only the four corners seen from the front
            p, q = (rim.data.vertices[k].co for k in e.vertices)
            weight.data[e.index].value = 1.0 if abs(p.y - q.y) > 0.001 else 0.0
        bpy.ops.object.select_all(action="DESELECT")
        rim.select_set(True)
        bpy.context.view_layer.objects.active = rim
        bpy.ops.object.convert(target="MESH")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.join()
    return obj


def pipe(top, bottom, radius):
    """A straight round part, given in CAD coordinates."""
    a, b = pos(*top), pos(*bottom)
    bpy.ops.mesh.primitive_cylinder_add(radius=radius / 100, depth=(a - b).length, location=(a + b) / 2, vertices=40)
    obj = bpy.context.object
    mod = obj.modifiers.new("bevel", "BEVEL")
    mod.width, mod.segments = radius / 400, 4
    return obj


def label(body, at, size, align="LEFT"):
    curve = bpy.data.curves.new("print", "FONT")
    curve.body, curve.size, curve.align_x, curve.align_y = body, size / 100, align, "CENTER"
    curve.offset, curve.resolution_u = size / 100 * 0.015, 3
    obj = bpy.data.objects.new("print", curve)
    bpy.context.collection.objects.link(obj)
    obj.location, obj.rotation_euler = pos(*at), (math.radians(90), 0, 0)
    return obj


def tube(points, radius):
    curve = bpy.data.curves.new("tube", "CURVE")
    curve.dimensions, curve.bevel_depth, curve.use_fill_caps = "3D", radius / 100, True
    spline = curve.splines.new("BEZIER")
    spline.bezier_points.add(len(points) - 1)
    for point, xyz in zip(spline.bezier_points, points):
        point.co = pos(*xyz)
        point.handle_left_type = point.handle_right_type = "AUTO"
    obj = bpy.data.objects.new("tube", curve)
    bpy.context.collection.objects.link(obj)
    return obj


def main():
    _, rig, parts, cam = setup()
    for name, obj in parts.items():
        obj.parent = None
        finish(obj, name, obj.data.materials[0], spread=[v / 100 for v in LOOK[name][3]])
    for obj in (rig, cam):
        bpy.data.objects.remove(obj)

    steel = material("steel", (0.45, 0.47, 0.5), 1, 0.3)
    plastic = material("plastic", (0.75, 0.82, 0.86), 0, 0.12, 0.3)
    fluid = material("fluid", (0.012, 0.2, 0.26), 0, 0.1, 0.85)
    drop = [0, -0.48, 0]  # the bag follows the bag hook when the device is pulled apart

    finish(tube([(-110, -330, 18), (-110, -80, 18), (-110, 178, 18)], 7), "pole", steel, pole=True)
    finish(tube([(-112, 178, 18), (-60, 178, 18), (-8, 178, 18)], 4), "pole_arm", steel, pole=True)
    x = HOOK_X
    finish(pillow((x, -125, 18), (90, 160, 40), seam=7, taper=0.06), "bag", plastic, bag=True, spread=drop)
    finish(pillow((x, -39, 18), (24, 14, 5)), "bag_eye", plastic, bag=True, spread=drop)
    # Scale marks and label, printed on the front of the bag.
    ink = material("print", (0.01, 0.06, 0.2), 0, 0.4)
    marks = []
    for k in range(1, 10):
        y, wide = -196 + 142 * k / 10, 13 if k % 2 == 0 else 8
        bpy.ops.mesh.primitive_cube_add(size=1, location=pos(x + 14 + wide / 2, y, 39.5))
        tick = bpy.context.object
        tick.scale = (wide / 100, 0.002, 0.011)
        marks.append(tick)
        if k % 2 == 0:
            marks.append(label(str(k * 50), (x + 11, y, 39.5), 7, "RIGHT"))
    marks.append(label("500 mL", (x - 31, -72, 38.5), 10))
    for i, mark in enumerate(marks):
        finish(mark, f"print{i}", ink, bag=True, print=True, spread=drop)
    # Port, drip chamber, tubing and roller clamp.
    finish(pipe((x, -204, 18), (x, -220, 18), 6), "bag_port", plastic, bag=True, spread=drop)
    finish(pipe((x, -219, 18), (x, -224, 18), 10), "collar", material("collar", (0.02, 0.2, 0.85), 0, 0.25), bag=True, print=True, spread=drop)
    finish(pipe((x, -224, 18), (x, -262, 18), 9), "bag_chamber", plastic, bag=True, spread=drop)
    finish(pipe((x, -248, 18), (x, -260.5, 18), 7.6), "chamber_fluid", material("chamber", (0.012, 0.45, 0.8), 0, 0.1), bag=True, print=True, spread=drop)
    finish(tube([(x, -262, 18), (x + 2, -300, 20), (x + 30, -350, 24), (x + 26, -405, 20)], 2.4), "tubing", plastic, bag=True, spread=drop)
    finish(pillow((x + 5, -308, 20), (13, 28, 14)), "clamp", material("clamp", (1, 0.45, 0.02), 0, 0.3), bag=True, print=True, spread=drop)
    liquid = finish(pillow((x, -126, 18), (82, 150, 34), taper=0.06), "fluid", fluid, bag=True, spread=drop)
    # Origin at the bottom of the liquid, so scaling it in height lowers the level.
    bpy.context.scene.cursor.location = pos(x, -201, 18)
    bpy.ops.object.select_all(action="DESELECT")
    liquid.select_set(True)
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")

    OUT.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(OUT), export_format="GLB", export_extras=True, export_apply=True,
                              export_cameras=False, export_lights=False)
    print(f"wrote {OUT} ({OUT.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
