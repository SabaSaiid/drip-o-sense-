"""Pieces for the dashboard's 3D ward view, exported as one light GLB.

blender -b --factory-startup -P blender/ward.py
Nodes: bed, patient, stand, glass, marks, fluid, desk, nurse. Origins are on the floor, except fluid, which sits at its own base.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from art import BLUE, CORAL, INK, SUN, WAVE_L  # noqa: E402
from clay import *  # noqa: E402,F403
from explainer import bed, tree  # noqa: E402

OUT = ROOT / "apps/dashboard/public/models/ward.glb"


def bake(root, name, budget, skip=(), extra=()):
    """Flatten a group into one mesh in world space, trimming parts that carry more faces than a small view needs."""
    bpy.context.view_layer.update()
    parts = [o for o in tree(root) if o.type in ("MESH", "CURVE", "FONT") and o not in skip]
    parts += extra
    for o in parts:
        world = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = world
    for o in parts:
        apply(o)
        faces = len(o.data.polygons)
        if faces > budget:
            o.modifiers.new("trim", "DECIMATE").ratio = budget / faces
    obj = join(parts)
    obj.name = obj.data.name = name
    return obj


def main():
    reset()
    keep = []

    cot = bed()
    sleeper = next(c for c in cot.children if c.name.startswith("person"))
    sleeping = tree(sleeper)
    keep.append(bake(cot, "bed", 350, sleeping))
    keep.append(bake(sleeper, "patient", 320))

    drip = monitor((0, 0, 4.6), 1.35, ml=500, tubing=False, reading=False)
    bpy.context.view_layer.update()
    named = {o.name.split(".")[0]: o for o in drip.children}
    hook = named["pole_hook"]
    top = max((hook.matrix_world @ Vector(c)).z for c in hook.bound_box)
    fluid = named["fluid"]
    glass = [named[n] for n in ("bag", "bag_eye", "bag_port", "bag_chamber") if n in named]
    base = fluid.matrix_world.translation.copy()
    keep.append(bake(fluid, "fluid", 800))
    fluid = keep[-1]
    fluid.data.transform(Matrix.Translation(-base))
    fluid.location = base
    shell = group([], "shell")
    for o in glass:
        world = o.matrix_world.copy()
        o.parent = shell
        o.matrix_world = world
    keep.append(bake(shell, "glass", 600))
    marks = [o for o in drip.children if o.get("print")]
    keep.append(bake(drip, "marks", 300, [o for o in tree(drip) if o not in marks]))
    steel = clay("#C9D3DC", 0.2, 0.4, metal=0.9)
    pole = [limb([(-0.75, 0.15, 0.2), (-0.75, 0.15, top - 0.05)], [0.07, 0.07], steel),
            limb([(-0.75, 0.15, top - 0.05), (0.1, 0, top - 0.05)], [0.055, 0.055], steel)]
    for i in range(5):
        a = 2 * math.pi * i / 5
        foot = (-0.75 + 0.75 * math.cos(a), 0.15 + 0.75 * math.sin(a), 0.16)
        pole += [limb([(-0.75, 0.15, 0.24), foot], [0.06, 0.05], steel), ball(foot[:2] + (0.1,), 0.1, clay(INK, 0.4))]
    keep.append(bake(drip, "stand", 350, extra=pole))

    white = clay("#FFFFFF", 0.4, 0.3)
    counter = [pill((0, 0, 0.95), (4.6, 1.3, 1.9), 0.3, clay(BLUE, 0.35, 0.6)), pill((0, 0, 1.95), (5.0, 1.7, 0.22), 0.1, white),
               pill((0, -0.66, 0.95), (3.6, 0.1, 0.3), 0.04, clay(SUN, 0.35, 0.6)), screen((1.1, 0.1, 3.1), 0.55, "Ward", "10 beds")]
    keep.append(bake(group(counter, "counter"), "desk", 600))
    keep.append(bake(person(scrubs=CORAL, left=WAVE_L), "nurse", 700))

    bpy.ops.object.select_all(action="DESELECT")
    for o in keep:
        o.select_set(True)
        print(o.name, len(o.data.polygons), [round(v, 2) for v in o.dimensions], [round(v, 2) for v in o.location])
    OUT.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(OUT), export_format="GLB", use_selection=True, export_apply=True)
    print("saved", OUT.stat().st_size // 1024, "KB")


main()
