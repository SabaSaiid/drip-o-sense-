"""Soft, glossy toy-style props and a nurse character, all built from code. Shared by art.py and explainer.py.

Units: the nurse is about 4.2 tall, feet at z = 0, facing -Y.
"""
import math
import pathlib
import sys

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from scene import ROOT  # noqa: E402

GLB = ROOT / "dashboard/public/models/drip_sense.glb"
_mats = {}


def rgb(hexcode):
    """sRGB hex to the linear values Blender wants."""
    c = [int(hexcode[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


def clay(hexcode, rough=0.38, coat=0.35, sss=0.0, metal=0.0, alpha=1.0, glow=0.0, transmission=0.0):
    key = (hexcode, rough, coat, sss, metal, alpha, glow, transmission)
    if key in _mats:
        return _mats[key]
    mat = bpy.data.materials.new(f"clay{len(_mats)}")
    mat.use_nodes = True
    b = mat.node_tree.nodes["Principled BSDF"]
    colour = (*rgb(hexcode), 1)
    b.inputs["Base Color"].default_value = colour
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Coat Roughness"].default_value = 0.12
    b.inputs["Subsurface Weight"].default_value = sss
    b.inputs["Subsurface Radius"].default_value = (0.25, 0.1, 0.06)
    b.inputs["Subsurface Scale"].default_value = 0.35
    b.inputs["Alpha"].default_value = alpha
    b.inputs["Transmission Weight"].default_value = transmission
    b.inputs["IOR"].default_value = 1.33 if transmission else 1.5
    if glow:
        b.inputs["Emission Color"].default_value = colour
        b.inputs["Emission Strength"].default_value = glow
    _mats[key] = mat
    return mat


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _mats.clear()


def link(name, data):
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def smooth(obj, mat=None):
    for poly in obj.data.polygons:
        poly.use_smooth = True
    if mat:
        obj.data.materials.clear()
        obj.data.materials.append(mat)
    return obj


def ball(at, size, mat, rot=(0, 0, 0)):
    size = (size,) * 3 if isinstance(size, (int, float)) else size
    bpy.ops.mesh.primitive_uv_sphere_add(radius=1, location=at, segments=48, ring_count=24,
                                         rotation=[math.radians(a) for a in rot])
    obj = bpy.context.object
    obj.scale = size
    return smooth(obj, mat)


def pill(at, size, radius, mat, rot=(0, 0, 0)):
    """A box with generously rounded edges."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=at, rotation=[math.radians(a) for a in rot])
    obj = bpy.context.object
    obj.data.transform(Matrix.Diagonal((*size, 1)))
    mod = obj.modifiers.new("bevel", "BEVEL")
    mod.width, mod.segments, mod.limit_method = min(radius, min(size) * 0.499), 10, "NONE"
    return smooth(obj, mat)


def limb(points, radii, mat, res=16):
    """A tapered tube through points, with round ends."""
    curve = bpy.data.curves.new("limb", "CURVE")
    curve.dimensions, curve.bevel_depth, curve.bevel_resolution, curve.resolution_u = "3D", 1, 8, res
    spline = curve.splines.new("BEZIER")
    spline.bezier_points.add(len(points) - 1)
    for bp, p, r in zip(spline.bezier_points, points, radii):
        bp.co, bp.radius = p, r
        bp.handle_left_type = bp.handle_right_type = "AUTO"
    obj = link("limb", curve)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.convert(target="MESH")
    obj = bpy.context.object
    smooth(obj, mat)
    ends = [ball(points[0], radii[0], mat), ball(points[-1], radii[-1], mat)]
    return join([obj, *ends])


def lathe(profile, mat, squash=1.0, at=(0, 0, 0), steps=64):
    """Spin (radius, height) pairs about Z."""
    verts, faces = [], []
    for r, z in profile:
        for i in range(steps):
            a = 2 * math.pi * i / steps
            verts.append((r * math.cos(a), r * math.sin(a) * squash, z))
    for j in range(len(profile) - 1):
        for i in range(steps):
            k = (i + 1) % steps
            faces.append((j * steps + i, j * steps + k, (j + 1) * steps + k, (j + 1) * steps + i))
    faces += [tuple(reversed(range(steps))), tuple(range((len(profile) - 1) * steps, len(profile) * steps))]
    mesh = bpy.data.meshes.new("lathe")
    mesh.from_pydata(verts, [], faces)
    obj = link("lathe", mesh)
    obj.location = at
    mod = obj.modifiers.new("sub", "SUBSURF")
    mod.levels = mod.render_levels = 2
    return smooth(obj, mat)


def apply(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.convert(target="MESH")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return obj


def join(objs):
    for o in objs:
        apply(o)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    return bpy.context.object


def melt(objs, mat, voxel=0.03, rounds=8):
    """Fuse shapes into one soft surface, like pressed clay."""
    obj = join(objs)
    mod = obj.modifiers.new("remesh", "REMESH")
    mod.mode, mod.voxel_size = "VOXEL", voxel
    soft = obj.modifiers.new("smooth", "SMOOTH")
    soft.factor, soft.iterations = 0.5, rounds
    apply(obj)
    return smooth(obj, mat)


def group(objs, name):
    root = link(name, None)
    for o in objs:
        if o.parent is None:
            o.parent = root
    return root


def outline(points, depth, bevel, mat, at=(0, 0, 0), rot=(90, 0, 0), smooth_curve=True):
    """A flat closed shape in XY, thickened and rounded, then stood up to face -Y."""
    curve = bpy.data.curves.new("outline", "CURVE")
    curve.dimensions, curve.fill_mode = "2D", "BOTH"
    curve.extrude, curve.bevel_depth, curve.bevel_resolution, curve.resolution_u = depth, bevel, 8, 16
    spline = curve.splines.new("BEZIER")
    spline.bezier_points.add(len(points) - 1)
    spline.use_cyclic_u = True
    for bp, p in zip(spline.bezier_points, points):
        bp.co = (p[0], p[1], 0)
        bp.handle_left_type = bp.handle_right_type = "AUTO" if smooth_curve else "VECTOR"
    obj = link("outline", curve)
    obj.location, obj.rotation_euler = at, [math.radians(a) for a in rot]
    curve.materials.append(mat)
    return obj


def words(body, at, size, mat, rot=(90, 0, 0), depth=0.0, align="CENTER"):
    curve = bpy.data.curves.new("text", "FONT")
    curve.body, curve.size, curve.align_x, curve.align_y = body, size, align, "CENTER"
    curve.extrude, curve.bevel_depth = depth, depth * 0.4
    curve.offset = size * 0.018  # a little bolder
    curve.materials.append(mat)
    obj = link("text", curve)
    obj.location, obj.rotation_euler = at, [math.radians(a) for a in rot]
    return obj


# Props ---------------------------------------------------------------------------------------------------------------

def drop(at, size, hexcode="#27C4F5", face=False):
    profile = [(0.001, -1.0)]
    for i in range(1, 24):
        t = i / 24
        a = math.pi * t
        profile.append((math.sin(a) * (math.sin(a / 2) ** 1.0) * -1 * (-1) * 0.86 if t < 0 else
                        0.86 * math.sin(a) * (1 - t) ** 0.55 * 1.28, -math.cos(a) * 1.0 + 0.45 * t ** 3))
    profile.append((0.001, 1.47))
    body = lathe(profile, clay(hexcode, 0.12, 0.9), steps=48)
    parts = [body, ball((-0.3, -0.62, 0.02), (0.1, 0.05, 0.2), clay("#FFFFFF", 0.2, 0.5, glow=0.6), (20, -20, 0))]
    if face:
        parts += [ball((x, -0.79, -0.25), (0.075, 0.05, 0.11), clay("#0E2238", 0.1, 1)) for x in (-0.22, 0.22)]
        parts.append(limb([(-0.12, -0.82, -0.46), (0, -0.83, -0.53), (0.12, -0.82, -0.46)], [0.026] * 3, clay("#0E2238", 0.2)))
    root = group(parts, "drop")
    root.location, root.scale = at, (size,) * 3
    return root


def bell(at, size, hexcode="#FFC53D"):
    m = clay(hexcode, 0.2, 0.8)
    body = lathe([(0.001, 1.05), (0.3, 1.03), (0.52, 0.85), (0.6, 0.5), (0.66, 0.1), (0.85, -0.25), (0.98, -0.42),
                  (0.98, -0.55), (0.85, -0.6), (0.001, -0.6)][::-1], m)
    root = group([body, ball((0, 0, -0.68), 0.24, clay("#FF6B57", 0.2, 0.8)), ball((0, 0, 1.12), 0.17, m)], "bell")
    root.location, root.scale = at, (size,) * 3
    return root


def heart(at, size, hexcode="#FF5A6E"):
    half = [(0, 0.45), (0.45, 0.85), (0.95, 0.55), (0.85, 0.0), (0.42, -0.5), (0, -0.88)]
    pts = half + [(-x, y) for x, y in reversed(half[1:-1])]
    obj = apply(outline(pts, 0.08, 0.24, clay(hexcode, 0.15, 0.9)))
    root = group([melt([obj], clay(hexcode, 0.15, 0.9), 0.04, 14)], "heart")
    root.location, root.scale = at, (size,) * 3
    return root


def cross(at, size, hexcode="#FF6B57"):
    m = clay(hexcode, 0.2, 0.8)
    root = group([melt([pill((0, 0, 0), (1.8, 0.55, 0.62), 0.2, m), pill((0, 0, 0), (0.62, 0.55, 1.8), 0.2, m)], m, 0.035, 8)], "cross")
    root.location, root.scale = at, (size,) * 3
    return root


def clock(at, size, hexcode="#8E7BFF"):
    m, white, ink = clay(hexcode, 0.2, 0.8), clay("#FFFFFF", 0.35), clay("#10243B", 0.3)
    ring = lathe([(0.001, -0.22), (0.9, -0.22), (1.0, -0.12), (1.0, 0.12), (0.9, 0.22), (0.001, 0.22)], m)
    ring.rotation_euler = (math.radians(90), 0, 0)
    face = lathe([(0.001, -0.03), (0.76, -0.03), (0.78, 0.0), (0.76, 0.03), (0.001, 0.03)], white, at=(0, -0.23, 0))
    face.rotation_euler = (math.radians(90), 0, 0)
    hands = [limb([(0, -0.29, 0), (0, -0.29, 0.5)], [0.055, 0.045], ink), limb([(0, -0.29, 0), (0.33, -0.29, -0.14)], [0.055, 0.045], ink),
             ball((0, -0.3, 0), 0.08, clay("#FF6B57", 0.2, 0.8))]
    root = group([ring, face, *hands], "clock")
    root.location, root.scale = at, (size,) * 3
    return root


def screen(at, size, title="Bed 2", line="46 mL left", tone="#FF6B57"):
    """A chunky nursing-station monitor."""
    white, ink = clay("#F4F8FB", 0.3), clay("#10243B", 0.3)
    parts = [pill((0, 0, 0), (3.6, 0.36, 2.4), 0.16, ink), pill((0, -0.17, 0), (3.3, 0.08, 2.1), 0.04, white),
             pill((0, -0.23, 0.12), (2.8, 0.08, 1.15), 0.04, clay(tone, 0.4)),
             words(title, (0, -0.29, 0.38), 0.36, clay("#10243B", 0.5)), words(line, (0, -0.29, -0.1), 0.3, clay("#10243B", 0.5)),
             pill((-0.72, -0.23, -0.76), (1.35, 0.06, 0.24), 0.03, clay("#5AD8A6", 0.4)), pill((0.72, -0.23, -0.76), (1.35, 0.06, 0.24), 0.03, clay("#5AD8A6", 0.4)),
             limb([(0, 0.05, -1.2), (0, 0.05, -1.75)], [0.16, 0.16], ink), pill((0, 0, -1.85), (1.6, 0.9, 0.16), 0.08, ink)]
    root = group(parts, "screen")
    root.location, root.scale = at, (size,) * 3
    return root


def monitor(at, size, ml=320, alarm=False, turn=0, spread=0.0, bag=True, reading=True, tubing=True):
    """The real device and bag from the web model, with glossier materials. Origin is the middle of the case."""
    bpy.ops.import_scene.gltf(filepath=str(GLB))
    objs = {o.name.split(".")[0]: o for o in bpy.context.selected_objects}
    steel = clay("#C9D3DC", 0.16, 0.5, metal=1.0)
    look = {
        "body": clay("#F7FAFC", 0.3, 0.6), "lid": clay("#1E7BFF", 0.24, 0.8), "spine": steel, "pole_hook": steel, "bag_hook": steel,
        "bag_link": steel, "load_cell": clay("#FFC53D", 0.25, 0.6, metal=0.3), "pcb": clay("#16A06A", 0.35), "esp32": clay("#5B6B7C", 0.3, metal=0.6),
        "hx711": clay("#8E7BFF", 0.35), "battery": clay("#FF7A59", 0.28, 0.7), "oled": clay("#10243B", 0.3), "screen": clay("#0B1C2E", 0.12, 1),
        "buzzer": clay("#10243B", 0.3), "led_ok": clay("#35E08B", 0.15, 1, glow=0.2 if alarm else 1.2), "led_alarm": clay("#FF3B30", 0.15, 1, glow=6 if alarm else 0.05),
    }
    keep = []
    for name, obj in objs.items():
        if name in look:
            obj.data.materials.clear()
            obj.data.materials.append(look[name])
        elif obj.get("pole") or not bag or (not tubing and name in ("tubing", "clamp")):
            bpy.data.objects.remove(obj)
            continue
        elif name == "fluid":
            obj.scale.z = max(0.02, ml / 500)
            obj.data.materials.clear()
            obj.data.materials.append(clay("#FF4F5E" if alarm else "#19BDF2", 0.08, 0.6))
        elif obj.type == "MESH" and not obj.get("print"):
            obj.data.materials.clear()
            obj.data.materials.append(clay("#EAF7FF", 0.06, 1.0, alpha=0.3))
        if "spread" in obj.keys():
            x, y, z = obj["spread"]
            obj.location = obj.location + Vector((x, -z, y)) * spread
        keep.append(obj)
    if reading:
        keep.append(words(f"{ml:.0f} mL", (0, -0.352 - 1.2 * spread, 0.945), 0.088, clay("#7DF3FF", glow=2.5)))
        keep.append(words("No flow" if alarm and ml > 50 else f"{ml * 0.6:.0f} min", (0, -0.352 - 1.2 * spread, 0.862), 0.058, clay("#7DF3FF", glow=2.5)))
    for o in keep:
        o.matrix_parent_inverse = Matrix()
    root = group(keep, "monitor")
    for o in keep:
        o.location.z -= 0.7
    root.location, root.scale, root.rotation_euler = at, (size,) * 3, (0, 0, math.radians(turn))
    return root


# Character -----------------------------------------------------------------------------------------------------------

def hand(wrist, forward, palm, mat, side=1, fingers=4, spread=0.16, curl=0.0, size=1.0):
    """A mitten-soft hand. `forward` points along the fingers, `palm` is the way the palm faces."""
    f, p = Vector(forward).normalized(), Vector(palm).normalized()
    s = f.cross(p).normalized() * side
    p = s.cross(f).normalized() * side
    w = Vector(wrist)
    frame = Matrix((s, p, f)).transposed()
    palm_obj = ball(w + f * 0.17 * size, (0.17 * size, 0.095 * size, 0.19 * size), mat)
    palm_obj.rotation_euler = frame.to_euler()
    parts = [palm_obj]
    for i in range(fingers):
        u = (i - (fingers - 1) / 2) / max(1, (fingers - 1) / 2)
        base = w + (f * 0.27 + s * 0.115 * u) * size
        tip = base + (f * (0.27 - 0.05 * u * u) + s * spread * u + p * curl) * size
        parts.append(limb([base, (base + tip) / 2 + p * curl * 0.15 * size, tip], [0.062 * size, 0.06 * size, 0.054 * size], mat))
    base = w + (f * 0.1 - s * 0.12) * size
    parts.append(limb([base, base + (f * 0.13 - s * 0.14 + p * curl * 0.3) * size, base + (f * 0.25 - s * 0.17 + p * curl * 0.5) * size],
                      [0.07 * size, 0.064 * size, 0.056 * size], mat))
    return parts


def person(scrubs="#FF6B57", trousers=None, skin="#DE9A6E", hair="#2A1A17", band="#FFC53D", left=None, right=None,
           lean=0.0, look=0.0, mouth="open", bun=True, eyes="open", legs=None, wear=True):
    """left/right: dict(points=[shoulder, elbow, wrist], forward=, palm=, curl=). Left means the viewer's left."""
    cloth, sk = clay(scrubs, 0.6, 0.08), clay(skin, 0.5, 0.08, sss=0.3)
    pants = clay(trousers or scrubs, 0.55, 0.12)
    hr, ink = clay(hair, 0.42, 0.2), clay("#20130F", 0.08, 1.0)
    white = clay("#FFFFFF", 0.35, 0.4)
    body, head = [], []

    legs = legs or {-1: [(-0.27, 0, 1.3), (-0.31, -0.03, 0.8), (-0.33, 0, 0.34)], 1: [(0.27, 0, 1.3), (0.31, -0.03, 0.8), (0.33, 0, 0.34)]}
    for side, pts in legs.items():
        body.append(limb(pts, [0.33, 0.28, 0.25], pants))
        x, y, z = pts[-1]
        body.append(limb([(x, y, z - 0.02), (x, y, z - 0.12)], [0.13, 0.12], sk))
        body.append(melt([ball((x + side * 0.02, y - 0.16, z - 0.16), (0.22, 0.38, 0.17), white), ball((x + side * 0.01, y + 0.02, z - 0.1), (0.19, 0.22, 0.2), white)], white, 0.025, 6))
        body.append(lathe([(0.001, -0.06), (0.21, -0.06), (0.24, 0), (0.21, 0.06), (0.001, 0.06)], clay("#FFC53D", 0.4), 1.72, (x + side * 0.02, y - 0.12, z - 0.28)))

    torso = lathe([(0.001, 1.08), (0.5, 1.08), (0.63, 1.16), (0.64, 1.4), (0.59, 1.75), (0.56, 2.05), (0.5, 2.28), (0.34, 2.43), (0.2, 2.48), (0.001, 2.49)], cloth, 0.78)
    body.append(torso)
    body.append(limb([(0, 0, 2.35), (0, 0, 2.68)], [0.19, 0.18], sk))
    if wear:
        # V neck, pocket with a pen, stethoscope and badge.
        body.append(outline([(-0.17, 0), (0.17, 0), (0, -0.3)], 0.01, 0.015, sk, (0, -0.345, 2.36), (68, 0, 0), smooth_curve=False))
        body.append(pill((0.26, -0.46, 1.62), (0.3, 0.06, 0.3), 0.03, cloth, (-4, 0, 12)))
        body.append(limb([(0.3, -0.5, 1.68), (0.3, -0.5, 1.88)], [0.03, 0.03], clay("#1E7BFF", 0.25, 0.7)))
        tube = clay("#1E3A5F", 0.25, 0.7)
        body.append(limb([(-0.3, 0.1, 2.46), (-0.3, -0.3, 2.3), (-0.2, -0.5, 1.95), (-0.02, -0.55, 1.78), (0.14, -0.52, 1.98), (0.27, -0.34, 2.28), (0.3, 0.1, 2.46)], [0.042] * 7, tube))
        body.append(limb([(-0.02, -0.55, 1.78), (-0.04, -0.57, 1.55)], [0.042, 0.042], tube))
        disc = lathe([(0.001, -0.045), (0.12, -0.045), (0.14, 0), (0.12, 0.045), (0.001, 0.045)], clay("#DCE5EC", 0.15, 0.6, metal=0.9), at=(-0.04, -0.6, 1.45), steps=32)
        disc.rotation_euler = (math.radians(90), 0, 0)
        body.append(disc)

    default = {-1: dict(points=[(-0.47, 0, 2.2), (-0.74, -0.02, 1.75), (-0.7, -0.14, 1.36)], forward=(0.05, -0.15, -1), palm=(1, 0, 0), curl=0.05),
               1: dict(points=[(0.47, 0, 2.2), (0.74, -0.02, 1.75), (0.7, -0.14, 1.36)], forward=(-0.05, -0.15, -1), palm=(-1, 0, 0), curl=0.05)}
    for side, arm in ((-1, left), (1, right)):
        arm = {**default[side], **(arm or {})}
        a, b, c = (Vector(p) for p in arm["points"])
        fore = limb([a.lerp(b, 0.4), b, c], [0.15, 0.145, 0.115], sk)
        moving = (melt([fore, *hand(c - (c - b).normalized() * 0.05, arm["forward"], arm["palm"], sk, side, curl=arm["curl"], size=arm.get("size", 1.12))], sk, 0.02, 4))
        # Pivot the forearm at the elbow, so the video can wave it.
        moving.data.transform(Matrix.Translation(-b))
        moving.location, moving.name = b, f"arm{side}"
        body.append(moving)
        cuff = a.lerp(b, 0.78)
        body.append(limb([a - (b - a) * 0.12, a.lerp(b, 0.4), cuff], [0.21, 0.23, 0.235], cloth))

    # Head, built around its own centre so it can tilt.
    head.append(melt([ball((0, 0, 0), (0.8, 0.74, 0.76), sk), ball((0, -0.12, -0.24), (0.68, 0.6, 0.5), sk)], sk, 0.035, 10))
    for x in (-0.79, 0.79):
        head.append(ball((x, 0.02, -0.12), (0.12, 0.09, 0.17), sk))
    for x in (-0.29, 0.29):
        if eyes == "open":
            head.append(ball((x, -0.68, -0.07), (0.098, 0.055, 0.14), ink, (6, 0, x * 40)))
            head.append(ball((x - 0.03, -0.735, -0.015), (0.034, 0.014, 0.042), clay("#FFFFFF", 0.2, glow=1)))
            head.append(ball((x + 0.035, -0.732, -0.125), (0.017, 0.01, 0.02), clay("#FFFFFF", 0.2, glow=1)))
        else:
            head.append(limb([(x - 0.12, -0.69, -0.07), (x, -0.735, -0.12), (x + 0.12, -0.69, -0.07)], [0.022] * 3, ink))
        s = 1 if x > 0 else -1
        head.append(limb([(x - s * 0.1, -0.715, 0.2), (x + s * 0.01, -0.715, 0.222), (x + s * 0.12, -0.665, 0.17)], [0.018, 0.026, 0.016], hr))
        head.append(ball((x + s * 0.2, -0.588, -0.27), (0.13, 0.035, 0.085), clay("#E8806A", 0.6, 0.0, alpha=0.4), (0, 0, s * 38)))
    head.append(ball((0, -0.755, -0.2), (0.062, 0.05, 0.048), sk))
    if mouth == "open":
        head.append(outline([(-0.17, 0.03), (0, 0.0), (0.17, 0.03), (0.12, -0.13), (0, -0.19), (-0.12, -0.13)], 0.012, 0.018, clay("#7A1F28", 0.4), (0, -0.715, -0.34), (84, 0, 0)))
        head.append(outline([(-0.135, 0.018), (0, -0.004), (0.135, 0.018), (0.115, -0.03), (0, -0.05), (-0.115, -0.03)], 0.01, 0.01, white, (0, -0.738, -0.345), (84, 0, 0)))
        head.append(ball((0, -0.722, -0.475), (0.085, 0.03, 0.045), clay("#FF8A8A", 0.35)))
    else:
        head.append(limb([(-0.13, -0.735, -0.38), (0, -0.755, -0.43), (0.13, -0.735, -0.38)], [0.022] * 3, clay("#7A2B22", 0.4)))

    # Hair: a shell with the face scooped out, a side-swept fringe, side locks and a bun.
    shell = ball((0, 0.07, 0.1), (0.89, 0.85, 0.82), hr)
    scoop = ball((0, -0.86, -0.32), (0.76, 0.72, 0.66), hr)
    for o in (shell, scoop):
        apply(o)
    cut = shell.modifiers.new("cut", "BOOLEAN")
    cut.object, cut.operation, cut.solver = scoop, "DIFFERENCE", "EXACT"
    apply(shell)
    bpy.data.objects.remove(scoop)
    locks = [shell]
    for pts, r in (([(0.16, -0.56, 0.74), (-0.22, -0.78, 0.5), (-0.58, -0.6, 0.2), (-0.74, -0.4, -0.02)], (0.16, 0.21, 0.17, 0.05)),
                   ([(0.12, -0.58, 0.74), (0.36, -0.74, 0.5), (0.62, -0.57, 0.24), (0.75, -0.38, 0.0)], (0.15, 0.18, 0.15, 0.05)),
                   ([(0.3, -0.5, 0.78), (0.0, -0.8, 0.58), (-0.32, -0.77, 0.36)], (0.12, 0.17, 0.05)),
                   ([(-0.8, -0.2, 0.1), (-0.82, -0.22, -0.2 if bun else -0.02), (-0.74, -0.24, -0.46 if bun else -0.12)], (0.13, 0.11, 0.04)),
                   ([(0.8, -0.2, 0.1), (0.82, -0.22, -0.2 if bun else -0.02), (0.74, -0.24, -0.46 if bun else -0.12)], (0.13, 0.11, 0.04))):
        locks.append(limb(pts, r, hr))
    head.append(melt(locks, hr, 0.026, 6))
    if bun:
        head.append(ball((0.1, 0.24, 1.06), (0.4, 0.38, 0.36), hr))
        tie = lathe([(0.2, -0.06), (0.27, -0.05), (0.29, 0), (0.27, 0.05), (0.2, 0.06)], clay(band, 0.3, 0.6), at=(0.08, 0.2, 0.83), steps=40)
        head.append(tie)

    skull = group(head, "head")
    skull.location = (0, -0.03, 3.28)
    skull.rotation_euler = (0, math.radians(lean), math.radians(look))
    return group([*body, skull], "person")


# Lighting ------------------------------------------------------------------------------------------------------------

def studio(resolution, samples=96, transparent=True, bounce="#FFFFFF"):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    try:
        prefs.compute_device_type = "METAL"
        prefs.get_devices()
        for d in prefs.devices:
            d.use = True
        scene.cycles.device = "GPU"
    except TypeError:
        pass  # not a Mac: stay on the CPU
    scene.cycles.samples, scene.cycles.use_denoising = samples, True
    scene.render.film_transparent = transparent
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA" if transparent else "RGB"
    scene.view_settings.view_transform = "Standard"
    scene.render.resolution_x, scene.render.resolution_y = resolution
    world = scene.world = bpy.data.worlds.new("w")
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (*rgb(bounce), 1)
    bg.inputs["Strength"].default_value = 0.6

    def area(at, target, size, energy, colour="#FFFFFF"):
        light = bpy.data.lights.new("area", "AREA")
        light.shape, light.size, light.energy, light.color = "DISK", size, energy, rgb(colour)
        obj = link("area", light)
        obj.location = at
        obj.rotation_euler = (Vector(target) - Vector(at)).to_track_quat("-Z", "Y").to_euler()

    area((-5, -7, 8), (0, 0, 2), 4, 900, "#FFF6EA")
    area((7, -5, 4), (0, 0, 2), 5, 360, "#EAF4FF")
    area((3, 6, 7), (0, 0, 2.5), 3, 700)
    area((-6, 4, 3), (0, 0, 2), 3, 360, "#D8F4FF")
    return scene


def shoot(scene, path, target, distance, azimuth=0, elevation=6, lens=85):
    cam = bpy.data.objects.get("cam") or link("cam", bpy.data.cameras.new("cam"))
    cam.data.lens, cam.data.clip_end = lens, 500
    a, e = math.radians(azimuth), math.radians(elevation)
    target = Vector(target)
    cam.location = target + Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))) * distance
    cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
