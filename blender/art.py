"""Website illustrations: glossy toy-style scenes with transparent backgrounds.

blender -b --factory-startup -P blender/art.py -- [draft|final] [scene ...]
"""
import sys

from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from clay import *  # noqa: E402,F403

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else ["draft"]
FINAL = ARGS[0] == "final"
OUT = ROOT / "build/art"
CORAL, SUN, BLUE, MINT, LILAC, INK = "#FF6B57", "#FFC53D", "#1E7BFF", "#2FD08C", "#8E7BFF", "#10243B"

WAVE_L = dict(points=[(-0.47, 0, 2.2), (-0.95, -0.12, 2.32), (-1.08, -0.22, 2.95)], forward=(-0.18, -0.1, 1), palm=(0, -1, 0), curl=0.05)
POINT_R = dict(points=[(0.47, 0, 2.2), (0.95, -0.3, 2.12), (1.42, -0.5, 2.4)], forward=(0.9, -0.15, 0.4), palm=(0, 0.3, 1), curl=0.05)
UP_R = dict(points=[(0.47, 0, 2.2), (0.95, -0.12, 2.32), (1.08, -0.22, 2.95)], forward=(0.18, -0.1, 1), palm=(0, -1, 0), curl=0.05)


def podium(at, radius, hexcode, height=0.34):
    e = 0.1
    return lathe([(0.001, -height), (radius - e, -height), (radius, -height + e), (radius, -e), (radius - e, 0), (0.001, 0)],
                 clay(hexcode, 0.35, 0.5), at=at, steps=128)


def place(obj, at, turn=0, size=1):
    obj.location, obj.rotation_euler, obj.scale = at, (0, 0, math.radians(turn)), (size,) * 3
    return obj


def hero():
    podium((0.2, 0.3, 0), 2.9, "#FFFFFF")
    podium((0.2, 0.3, -0.34), 3.25, SUN, 0.3)
    place(person(left=WAVE_L, right=POINT_R, lean=-6, look=4), (-1.35, -0.7, 0), 6, 1.12)
    monitor((1.75, 0.4, 5.05), 1.42, ml=320, turn=-8, tubing=False)
    limb([(1.62, 0.15, 0.62), (1.6, 0.05, 0.2), (1.9, -0.9, 0.08), (1.0, -1.75, 0.08), (0.1, -1.95, 0.08)], [0.05] * 5, clay("#DDF6FF", 0.08, 1))
    drop((-3.0, 0.2, 2.1), 0.5, face=True)
    drop((3.65, 0, 1.5), 0.3)
    heart((-2.9, 0.4, 5.3), 0.48).rotation_euler = (0, math.radians(-14), 0)
    bell((3.75, 0.2, 5.6), 0.5).rotation_euler = (0, math.radians(16), 0)
    cross((3.6, 0.2, 3.4), 0.3, MINT).rotation_euler = (0, math.radians(14), 0)
    return (0.3, 0, 2.95), 29.5, 0, 5, (1500, 1560)


def weigh():
    monitor((0, 0, 1.5), 1.35, ml=340, turn=14, tubing=False)
    drop((-1.9, 0, -0.6), 0.42, face=True)
    drop((1.8, 0, 1.3), 0.26)
    drop((2.05, 0, -1.4), 0.34)
    return (0, 0, 0.0), 21, 0, 4, (1000, 1000)


def count():
    clock((0.35, 0.4, 0.45), 1.75, LILAC).rotation_euler = (0, 0, math.radians(-12))
    drop((-1.35, -1.2, -0.75), 0.85, face=True).rotation_euler = (0, math.radians(-8), 0)
    cross((2.0, 0, -1.4), 0.32, CORAL)
    return (0, 0, 0.0), 17, 0, 4, (1000, 1000)


def warn():
    screen((0.75, 0.5, 2.0), 0.98, "Bed 2", "46 mL left").rotation_euler = (0, 0, math.radians(-10))
    place(person(scrubs=CORAL, left=WAVE_L, lean=-5, look=8), (-1.75, -0.5, -0.55), 8, 1.0)
    bell((2.35, -0.6, 3.75), 0.62).rotation_euler = (0, math.radians(18), 0)
    return (0.1, 0, 1.75), 21, 0, 4, (1000, 1000)


def blocked():
    podium((0, 0.3, 0), 3.0, SUN)
    monitor((1.35, 0.4, 5.05), 1.42, ml=360, alarm=True, turn=-10, tubing=False)
    # A kinked line: the reason nothing is flowing.
    line = clay("#DDF6FF", 0.08, 1)
    limb([(1.23, 0.15, 0.62), (1.2, 0.0, 0.2), (0.9, -1.2, 0.08), (1.5, -1.7, 0.1)], [0.06] * 4, line)
    limb([(1.5, -1.7, 0.1), (1.75, -1.75, 0.45), (1.95, -1.75, 0.1)], [0.06, 0.05, 0.06], line)
    limb([(1.95, -1.75, 0.1), (2.3, -1.5, 0.08), (2.7, -0.9, 0.08)], [0.06] * 3, line)
    place(person(scrubs=BLUE, skin="#B8764E", hair="#1B1412", bun=False, left=None, right=POINT_R, lean=5, look=14), (-1.75, -0.5, 0), 10, 1.12)
    bell((-2.9, 0.2, 5.2), 0.6).rotation_euler = (0, math.radians(-16), 0)
    clock((3.4, 0.2, 3.2), 0.55, LILAC)
    drop((-3.2, 0, 2.6), 0.38)
    return (0.1, 0, 3.05), 26, 0, 5, (1400, 1400)


def inside():
    monitor((0, 0, 0), 2.2, ml=300, turn=48, spread=0.95, bag=False, reading=False)
    return (0, 0, 0.05), 27, 0, 12, (1500, 1200)


def team():
    podium((0, 0.3, 0), 3.5, "#FFFFFF")
    place(person(left=WAVE_L, lean=-6), (-1.75, -0.2, 0), 8, 1.1)
    place(person(scrubs=BLUE, skin="#B8764E", hair="#1B1412", bun=False, right=UP_R, lean=6, mouth="smile"), (1.75, -0.2, 0), -8, 1.1)
    drop((0, -0.7, 0.86), 0.84, face=True)
    heart((0, 0.3, 4.4), 0.6)
    cross((-3.4, 0.2, 2.7), 0.36, MINT)
    bell((3.45, 0.2, 2.6), 0.5)
    return (0, 0, 2.3), 29, 0, 5, (1500, 1200)


def _single(make):
    def scene():
        make()
        return (0, 0, 0), 9, 0, 6, (480, 480)
    return scene


SCENES = dict(hero=hero, weigh=weigh, count=count, warn=warn, blocked=blocked, inside=inside, team=team,
              i_drop=_single(lambda: drop((0, 0, -0.2), 0.85, face=True)), i_bell=_single(lambda: bell((0, 0, -0.1), 0.95)),
              i_heart=_single(lambda: heart((0, 0, 0), 1.1)), i_clock=_single(lambda: clock((0, 0, 0), 1.1)))

if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for name in ARGS[1:] or SCENES:
        reset()
        target, distance, azimuth, elevation, size = SCENES[name]()
        k = 1 if FINAL else 0.5
        scene = studio([int(v * k) for v in size], 160 if FINAL else 32)
        bpy.context.view_layer.update()
        shoot(scene, OUT / f"{name}.png", target, distance, azimuth, elevation, 85 if name.startswith("i_") else 118)
