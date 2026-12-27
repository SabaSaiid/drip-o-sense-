"""Animated explainer for the website, in the same toy style as the illustrations.

blender -b --factory-startup -P blender/explainer.py -- [preview|all] [first-frame last-frame]
An illustration of the intended behaviour. Nothing has been built.
"""
import json
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from art import BLUE, CORAL, INK, LILAC, MINT, POINT_R, SUN, UP_R, WAVE_L, place, podium  # noqa: E402
from clay import *  # noqa: E402,F403

FRAMES = ROOT / "build/explainer"
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else ["preview"]
FPS, SECONDS = 12, 42  # twelve a second suits the toy look, and halves the render
LOW_ML = json.loads((ROOT / "design/params.json").read_text())["alarm"]["low_ml"]

# start second, set, backdrop, camera (target, distance) at the start and end, caption
SHOTS = [
    (0, "bed", "#A9E6FF", ((0, 0, 2.6), 31), ((0.2, 0, 2.7), 29), "A drip is usually checked by eye"),
    (4, "close", "#5AD8A6", ((0, 0, 0.1), 35), ((0, 0, 0.1), 33), "The monitor weighs the bag and counts down"),
    (8, "close", "#FF7A59", ((0, 0, 0.1), 33), ((0, 0, 0.1), 32), f"At {LOW_ML} mL the buzzer and red light come on"),
    (12, "station", "#B9A5FF", ((0, 0, 2.2), 24), ((0, 0, 2.2), 22), "The nursing station shows which bed"),
    (15.5, "change", "#5AD8A6", ((0.1, 0, 2.9), 29), ((0.2, 0, 2.95), 27), "A nurse can change the bag before it runs dry"),
    (20, "close", "#A9E6FF", ((0, 0, 0.1), 35), ((0, 0, 0.1), 33), "A line can also block, and the bag stops emptying"),
    (24, "close", "#FF7A59", ((0, 0, 0.1), 33), ((0, 0, 0.1), 32), "In simulation it flags this in about 2 minutes at 100 mL/h"),
    (29.5, "inside", "#10243B", ((0, 0, -0.4), 28), ((0, 0, -0.4), 26), "Inside: load cell, ESP32 board, battery, screen and buzzer"),
    (36, "team", "#FFC53D", ((0, 0, 2.2), 31), ((0, 0, 2.3), 28), "Not built or tested yet. Next: measure it on real bags"),
]


def ease(t, a, b):
    u = min(1, max(0, (t - a) / (b - a)))
    return u * u * (3 - 2 * u)


def pop(t, start):
    """Grow in with a small overshoot."""
    u = min(1, max(0, (t - start) / 0.5))
    return max(0.001, 1 + 2.2 * (u - 1) ** 3 + 1.2 * (u - 1) ** 2)


def put(owner, name, value):
    """Set only what changed: even an equal value makes Cycles rebuild the object."""
    if getattr(owner, name) != value:
        setattr(owner, name, value)


def paint(obj, mat):
    if obj.data.materials[0] != mat:
        obj.data.materials[0] = mat


def tree(obj):
    return [obj, *(d for c in obj.children for d in tree(c))]


def flat(hexcode):
    mat = bpy.data.materials.new("flat")
    mat.use_nodes = True
    emit = mat.node_tree.nodes.new("ShaderNodeEmission")
    emit.inputs["Color"].default_value = (*rgb(hexcode), 1)
    mat.node_tree.links.new(emit.outputs[0], mat.node_tree.nodes["Material Output"].inputs["Surface"])
    return mat


def stadium(obj, width, height):
    """Redraw a flat, round-ended plate at this size."""
    r, points = height / 2, []
    for side, first in ((1, -90), (-1, 90)):
        for i in range(17):
            a = math.radians(first + 180 * i / 16)
            points.append((side * (width / 2 - r) + r * math.cos(a), r * math.sin(a), 0))
    obj.data.clear_geometry()
    obj.data.from_pydata(points, [], [tuple(range(len(points)))])
    obj.data.update()


def bed():
    parts = [pill((0, 0, 0.95), (5.4, 2.3, 0.35), 0.16, clay(BLUE, 0.3, 0.7)), pill((0, 0, 1.3), (5.2, 2.2, 0.5), 0.22, clay("#FFFFFF", 0.6, 0.1)),
             pill((-2.75, 0, 1.6), (0.24, 2.4, 1.9), 0.11, clay(BLUE, 0.3, 0.7)), pill((2.75, 0, 1.3), (0.24, 2.4, 1.2), 0.11, clay(BLUE, 0.3, 0.7)),
             pill((-1.95, 0, 1.78), (1.25, 1.75, 0.55), 0.26, clay("#FFFFFF", 0.6, 0.1)),
             pill((0.95, -0.02, 1.72), (3.35, 2.32, 0.85), 0.36, clay("#FF9FB8", 0.7, 0.05))]
    parts += [ball((x, y, 0.3), 0.26, clay(INK, 0.3, 0.6)) for x in (-2.3, 2.3) for y in (-0.8, 0.8)]
    parts += [limb([(x, y, 0.4), (x, y, 0.9)], [0.1, 0.1], clay("#C9D3DC", 0.2, 0.5, metal=1.0)) for x in (-2.3, 2.3) for y in (-0.8, 0.8)]
    patient = person(scrubs="#FFFFFF", skin="#EBB48C", hair="#7A4A2B", bun=False, eyes="closed", mouth="smile", wear=False, look=-38)
    patient.scale = (0.78,) * 3
    patient.rotation_euler = (0, math.radians(-68), 0)
    patient.location = (0.5, -0.1, 1.5)
    return group([*parts, patient], "bedroot")


def build():
    reset()
    sets = {}

    nurse = place(person(scrubs=CORAL, left=dict(points=[(-0.47, 0, 2.2), (-0.92, -0.35, 2.0), (-1.2, -0.55, 2.45)], forward=(-0.6, -0.1, 0.8), palm=(0, -0.4, 1), curl=0.05), look=-16, lean=-5, mouth="smile"), (3.6, -0.7, 0), -6, 1.02)
    cot = bed()
    cot.location = (-1.35, 0.4, 0)
    hung = monitor((1.95, 0.6, 5.0), 1.2, ml=300, tubing=False)
    sets["bed"] = [podium((0.4, 0.2, 0), 5.0, "#FFFFFF"), nurse, cot, hung]

    close = monitor((0, 0, 1.75), 1.5, ml=300, tubing=False)
    rings = []
    for _ in range(3):
        bpy.ops.mesh.primitive_torus_add(major_radius=1, minor_radius=0.03, location=(0.42, -0.75, 2.6), rotation=(math.radians(90), 0, 0), major_segments=96)
        rings.append(smooth(bpy.context.object, clay("#FFFFFF", 0.3, glow=1.0)))
    falling = [drop((0, 0, 0), 0.11) for _ in range(3)]
    loud = bell((-2.7, 0, 0.9), 0.75)
    sets["close"] = [close, *rings, *falling, loud]

    second = place(person(scrubs=BLUE, skin="#B8764E", hair="#1B1412", bun=False, right=POINT_R, lean=5, look=16), (-2.1, -0.4, -0.2), 8, 1.05)
    desk = screen((1.35, 0.5, 2.35), 1.05, "Bed 2", "46 mL left")
    ring_bell = bell((3.9, 0, 3.9), 0.5)
    sets["station"] = [podium((0, 0.2, -0.2), 3.9, "#FFFFFF"), second, desk, ring_bell]

    helper = place(person(scrubs=CORAL, left=WAVE_L, right=POINT_R, lean=-6, look=4), (-1.35, -0.7, 0), 6, 1.12)
    fresh = monitor((1.75, 0.4, 5.05), 1.42, ml=26, turn=-8, tubing=False)
    love = heart((-3.1, 0.2, 4.6), 0.5)
    sets["change"] = [podium((0.2, 0.3, 0), 3.2, SUN), helper, fresh, love]

    sets["inside"] = [monitor((0, 0, 0), 2.1, ml=300, turn=48, bag=False, reading=False)]

    a = place(person(left=WAVE_L, lean=-6), (-2.1, -0.2, 0), 8, 1.1)
    b = place(person(scrubs=BLUE, skin="#B8764E", hair="#1B1412", bun=False, right=UP_R, lean=6, mouth="smile"), (2.1, -0.2, 0), -8, 1.1)
    pal = drop((0, -0.7, 0.9), 0.88, face=True)
    sets["team"] = [podium((0, 0.3, 0), 4.0, "#FFFFFF"), a, b, pal, heart((0, 0.3, 4.4), 0.6), cross((-4.1, 0.2, 2.7), 0.38, MINT), bell((4.1, 0.2, 2.6), 0.5)]

    for obj in [o for objs in sets.values() for o in objs]:
        obj["size"], obj["base"], obj["turn"] = obj.scale[0], list(obj.location), obj.rotation_euler.z
    for m in (hung, close, fresh, sets["inside"][0]):
        for c in m.children:
            c["home"] = list(c.location)

    scene = studio((1280, 720), 24, False)
    scene.render.engine = "BLENDER_EEVEE"  # hundreds of frames: the illustrations use Cycles, this need not
    scene.eevee.taa_render_samples, scene.eevee.use_raytracing = 48, True
    for mat in bpy.data.materials:
        if mat.use_nodes and "Principled BSDF" in mat.node_tree.nodes and mat.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value < 1:
            mat.surface_render_method = "BLENDED"  # clear plastic without grain
    # The camera sees a flat colour; the light still comes from a white room.
    nodes, links = scene.world.node_tree.nodes, scene.world.node_tree.links
    seen, path, mix = nodes.new("ShaderNodeBackground"), nodes.new("ShaderNodeLightPath"), nodes.new("ShaderNodeMixShader")
    links.new(path.outputs["Is Camera Ray"], mix.inputs[0])
    links.new(nodes["Background"].outputs[0], mix.inputs[1])
    links.new(seen.outputs[0], mix.inputs[2])
    links.new(mix.outputs[0], nodes["World Output"].inputs["Surface"])

    cam = link("cam", bpy.data.cameras.new("cam"))
    cam.data.lens, cam.data.clip_end, cam.data.clip_start = 85, 500, 0.1
    scene.camera = cam

    # Captions ride on the camera, one unit away, so they are part of the video file.
    band, tag = (link("plate", bpy.data.meshes.new("plate")) for _ in range(2))
    for obj, at, colour in ((band, (0, -0.095, -1), "#10243B"), (tag, (-0.128, 0.105, -1), "#FFFFFF")):
        obj.data.materials.append(flat(colour))
        obj.parent, obj.location = cam, at
    stadium(tag, 0.142, 0.0125)
    caption = words("", (0, -0.095, -0.998), 0.0145, flat("#FFFFFF"), rot=(0, 0, 0))
    note = words("Illustration of a prototype. Not a medical device.", (-0.128, 0.105, -0.998), 0.0056, flat("#10243B"), rot=(0, 0, 0))
    caption.parent = note.parent = cam
    return dict(scene=scene, sets=sets, cam=cam, seen=seen, caption=caption, band=band, hung=hung, close=close, rings=rings, falling=falling,
                loud=loud, desk=desk, fresh=fresh, ring_bell=ring_bell, arms=[o for o in bpy.data.objects if o.name.startswith("arm")])


def show(m, ml, alarm, blocked=False, blink=True):
    texts = [c for c in m.children if c.type == "FONT"]
    put(texts[0].data, "body", f"{ml:.0f} mL")
    put(texts[1].data, "body", "No flow" if blocked else f"{ml * 0.6:.0f} min")
    for c in m.children:
        name = c.name.split(".")[0]
        if name == "fluid":
            c.scale.z = max(0.02, ml / 500)
            paint(c, clay("#FF4F5E" if alarm else "#19BDF2", 0.08, 0.6))
        elif name == "led_alarm":
            paint(c, clay("#FF3B30", 0.15, 1, glow=6 if alarm and blink else 0.05))


def pose(w, t):
    k = max(i for i, s in enumerate(SHOTS) if t >= s[0])
    start, name, colour, cam0, cam1, words_now = SHOTS[k]
    end = SHOTS[k + 1][0] if k + 1 < len(SHOTS) else SECONDS
    local, u = t - start, ease(t, start, end)
    for key, objs in w["sets"].items():
        for obj in objs:
            for o in tree(obj):
                put(o, "hide_render", key != name)

    # Everything in a new shot pops in, one thing after another, then breathes a little.
    fresh_set = k == 0 or SHOTS[k - 1][1] != name
    for i, obj in enumerate(w["sets"][name]):
        grow = pop(local, 0.09 * i) if fresh_set and k else 1
        obj.scale = (obj["size"] * grow,) * 3
        sway = math.sin(t * 2.2 + i * 1.7)
        if obj.name.startswith("person"):
            obj.rotation_euler = (0, math.radians(1.6 * sway), obj["turn"])
        elif obj.name.startswith(("heart", "cross", "bell", "drop")):
            obj.location.z = obj["base"][2] + 0.09 * sway
    for i, arm in enumerate(w["arms"]):
        arm.rotation_euler.y = math.radians(11 * math.sin(t * 7 + i)) if name in ("team", "change") else 0

    low, blocked = 8 <= t < 12, 24 <= t < 29.5
    blink = int(t * 4) % 2 == 0
    show(w["hung"], 300 - 4 * t, False)
    if name == "close":
        ml = 230 - 182 * ease(t, 4, 8) if t < 8 else 48 - 4 * (t - 8) / 4 if t < 12 else 380 - 12 * ease(t, 20, 21.5)
        show(w["close"], ml, low or blocked, blocked, blink)
        for i, ring in enumerate(w["rings"]):
            v = (t * 1.1 + i / 3) % 1
            ring.scale = (0.12 + 0.62 * v,) * 3
            ring.hide_render = not (low or blocked) or v > 0.92
        for i, d in enumerate(w["falling"]):
            v = (t * 1.3 + i / 3) % 1
            d.location = (-0.12, -0.27, -3.55 - 2.2 * v)
            for o in tree(d):
                o.hide_render = blocked or t > 21.5
        w["loud"].rotation_euler.y = math.radians(14 * math.sin(t * 22))
        for o in tree(w["loud"]):
            o.hide_render = not (low or blocked)
    if name == "station":
        w["ring_bell"].rotation_euler.y = math.radians(14 * math.sin(t * 22))
    if name == "change":
        ml = 26 + 474 * ease(t, 17, 18.2)
        show(w["fresh"], ml, ml < LOW_ML)
    if name == "inside":
        apart = ease(t, 30, 32) * (1 - ease(t, 34.7, 35.9))
        m = w["sets"]["inside"][0]
        m.rotation_euler.z = math.radians(20 + 32 * ease(t, 29.5, 32) + 10 * ease(t, 32, 36))
        for c in m.children:
            if "spread" in c.keys():
                x, y, z = c["spread"]
                c.location = Vector(c["home"]) + Vector((x, -z, y)) * 0.95 * apart

    w["seen"].inputs["Color"].default_value = (*rgb(colour), 1)
    target, distance = Vector(cam0[0]).lerp(Vector(cam1[0]), u), cam0[1] + (cam1[1] - cam0[1]) * u
    e = math.radians(10 if name == "bed" else 5)
    w["cam"].location = target + Vector((0, -math.cos(e), math.sin(e))) * distance
    w["cam"].rotation_euler = (target - w["cam"].location).to_track_quat("-Z", "Y").to_euler()
    put(w["caption"].data, "body", words_now)
    bpy.context.view_layer.update()
    stadium(w["band"], w["caption"].dimensions.x + 0.04, 0.03)


def main():
    w = build()
    scene = w["scene"]
    for o in list(bpy.data.objects):  # modifiers would be worked out again for every frame
        if o.type == "MESH" and o.modifiers:
            bpy.context.view_layer.objects.active = o
            for mod in list(o.modifiers):
                with bpy.context.temp_override(object=o, active_object=o):
                    bpy.ops.object.modifier_apply(modifier=mod.name, single_user=True)
    FRAMES.mkdir(parents=True, exist_ok=True)
    preview = ARGS[0] == "preview"
    if preview:
        scene.render.resolution_percentage, scene.cycles.samples = 50, 16
        frames = [int(s * FPS) for s in (2, 6, 10.1, 14, 18.6, 21, 26.1, 33, 39)]
    else:
        frames = range(*(int(a) for a in ARGS[1:3])) if len(ARGS) > 2 else range(FPS * SECONDS)
    for f in frames:
        pose(w, f / FPS)
        scene.render.filepath = str(FRAMES / (f"preview_{f:04d}.png" if preview else f"{f:04d}.png"))
        bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    main()
