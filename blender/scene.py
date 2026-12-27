"""Blender renders of the CAD parts: hero, exploded, inside, on-the-pole, turntable and a pull-apart animation.

blender -b --factory-startup -P blender/scene.py -- [stills|frames|all]
"""
import math
import pathlib
import sys

import bpy
from mathutils import Vector

ROOT = pathlib.Path(__file__).resolve().parents[1]
PARTS = ROOT / "hardware/cad/out/parts"
OUT = ROOT / "docs/assets/renders"
FRAMES = ROOT / "build/frames"
MODE = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "stills"

# colour, metallic, roughness, pulled-apart offset in mm (x right, y up, z front)
LOOK = {
    "body": ((0.72, 0.75, 0.8), 0, 0.45, (0, 0, -55)), "lid": ((0.02, 0.16, 0.38), 0, 0.4, (0, 0, 95)),
    "spine": ((0.5, 0.51, 0.53), 1, 0.35, (-60, 0, 0)), "pole_hook": ((0.6, 0.62, 0.65), 1, 0.25, (0, 48, 0)),
    "bag_hook": ((0.6, 0.62, 0.65), 1, 0.25, (0, -48, 0)), "bag_link": ((0.5, 0.51, 0.53), 1, 0.35, (0, -25, 0)),
    "load_cell": ((0.7, 0.71, 0.73), 1, 0.3, (0, -14, 30)), "pcb": ((0.005, 0.12, 0.04), 0, 0.4, (0, 0, 30)),
    "esp32": ((0.25, 0.26, 0.28), 0.8, 0.4, (0, 0, 52)), "hx711": ((0.02, 0.02, 0.025), 0, 0.5, (0, 0, 52)),
    "battery": ((0.01, 0.05, 0.3), 0.2, 0.35, (34, 0, 45)), "oled": ((0.02, 0.02, 0.02), 0, 0.5, (0, 0, 68)),
    "screen": ((0.02, 0.35, 0.42), 0, 0.1, (0, 0, 120)), "buzzer": ((0.015, 0.015, 0.015), 0, 0.4, (0, 28, 108)),
    "led_ok": ((0.02, 0.6, 0.1), 0, 0.2, (0, 0, 125)), "led_alarm": ((0.7, 0.02, 0.01), 0, 0.2, (0, 0, 125)),
}


def material(name, colour, metallic=0.0, rough=0.5, alpha=1.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*colour, 1)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Alpha"].default_value = alpha
    if alpha < 1:
        mat.surface_render_method = "BLENDED"
    return mat


def pos(x, y, z):
    """CAD (y up) to Blender (z up)."""
    return Vector((x, -z, y)) / 100


def setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 64
    scene.cycles.use_denoising = True
    scene.render.film_transparent = False
    scene.view_settings.view_transform = "Standard"  # keeps the light backdrop light
    world = bpy.data.worlds.new("w")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (0.8, 0.83, 0.86, 1)
    bg.inputs["Strength"].default_value = 0.8
    for energy, rot in ((2.2, (50, 0, 35)), (0.8, (65, 0, -60))):
        light = bpy.data.lights.new("sun", "SUN")
        light.energy, light.angle = energy, math.radians(20)
        obj = bpy.data.objects.new("sun", light)
        obj.rotation_euler = [math.radians(a) for a in rot]
        scene.collection.objects.link(obj)
    rig = bpy.data.objects.new("rig", None)
    scene.collection.objects.link(rig)
    parts = {}
    for name, (colour, metallic, rough, _) in LOOK.items():
        bpy.ops.wm.stl_import(filepath=str(PARTS / f"{name}.stl"))
        obj = bpy.context.selected_objects[0]
        obj.name = name
        # STL is y-up in millimetres.
        obj.rotation_euler = (math.radians(90), 0, 0)
        obj.scale = (0.01, 0.01, 0.01)
        obj.data.materials.clear()
        obj.data.materials.append(material(name, colour, metallic, rough))
        obj.parent = rig
        parts[name] = obj
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.lens = 70
    scene.collection.objects.link(cam)
    scene.camera = cam
    return scene, rig, parts, cam


def aim(cam, target, azimuth, elevation, distance):
    a, e = math.radians(azimuth), math.radians(elevation)
    cam.location = target + Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))) * distance
    cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()


def spread(parts, amount):
    for name, obj in parts.items():
        obj.location = pos(*[v * amount for v in LOOK[name][3]])


def render(scene, path, w, h):
    scene.render.resolution_x, scene.render.resolution_y = w, h
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def pole_and_bag(scene):
    steel = material("steel", (0.45, 0.47, 0.5), 1, 0.3)
    plastic = material("bag", (0.7, 0.8, 0.85), 0, 0.15, 0.25)
    fluid = material("fluid", (0.03, 0.3, 0.4), 0, 0.1, 0.75)

    def cyl(a, b, r, mat):
        va, vb = pos(*a), pos(*b)
        bpy.ops.mesh.primitive_cylinder_add(radius=r / 100, depth=(vb - va).length, location=(va + vb) / 2)
        o = bpy.context.object
        o.rotation_euler = (vb - va).to_track_quat("Z", "Y").to_euler()
        o.data.materials.append(mat)

    def slab(centre, size, mat, bevel):
        bpy.ops.mesh.primitive_cube_add(location=pos(*centre))
        o = bpy.context.object
        o.scale = (size[0] / 200, size[2] / 200, size[1] / 200)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        mod = o.modifiers.new("bevel", "BEVEL")
        mod.width, mod.segments = bevel / 100, 6
        o.data.materials.append(mat)

    cyl((-110, -420, 18), (-110, 162, 18), 7, steel)
    cyl((-110, 158, 18), (-8, 158, 18), 4, steel)
    slab((-9, -125, 18), (95, 170, 30), plastic, 14)
    slab((-9, -150, 18), (87, 108, 22), fluid, 9)
    cyl((-9, -42, 18), (-9, -25.5, 18), 5, plastic)
    cyl((-9, -212, 18), (-9, -250, 18), 9, plastic)
    cyl((-9, -250, 18), (-9, -420, 18), 2.2, plastic)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    scene, rig, parts, cam = setup()
    middle = pos(0, 72, 18)
    if MODE in ("stills", "all"):
        aim(cam, middle, 30, 14, 6.2)
        render(scene, OUT / "hero.png", 1200, 1200)
        parts["lid"].hide_render = True
        for n in ("oled", "screen", "buzzer", "led_ok", "led_alarm"):
            parts[n].hide_render = True
        aim(cam, middle, 14, 8, 5.8)
        render(scene, OUT / "inside.png", 1200, 1200)
        for o in parts.values():
            o.hide_render = False
        spread(parts, 1.0)
        aim(cam, middle, 48, 16, 11)
        render(scene, OUT / "exploded.png", 1600, 1200)
        spread(parts, 0)
        pole_and_bag(scene)
        aim(cam, pos(-20, -40, 18), 24, 8, 14.5)
        render(scene, OUT / "in_use.png", 1200, 1500)
        bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "blender/drip_sense.blend"), compress=True)
    if MODE in ("frames", "all"):
        for o in list(scene.collection.objects):
            if o.type == "MESH" and o.parent is None:
                bpy.data.objects.remove(o)
        scene.render.engine = "BLENDER_EEVEE"
        FRAMES.mkdir(parents=True, exist_ok=True)
        total = 144
        for f in range(total):
            u = f / total
            amount = max(0.0, math.sin(math.pi * min(1, max(0, (u - 0.25) / 0.5)))) ** 0.8
            spread(parts, amount)
            aim(cam, middle, 30 + 360 * u, 14, 6.2 + 4.8 * amount)
            render(scene, FRAMES / f"{f:04d}.png", 960, 720)


if __name__ == "__main__":
    main()
