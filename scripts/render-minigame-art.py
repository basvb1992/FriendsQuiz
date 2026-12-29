"""Render the original Roundmates mini-game illustrations with Blender 4.5.

Run: blender --background --factory-startup --python scripts/render-minigame-art.py
Use -- <game-id> to render one illustration instead of the full set.
"""

import math
import os
import sys

import bpy
from mathutils import Vector


ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUTPUT = os.path.join(ROOT, "client", "public", "minigames")
GAMES = ("banana", "clock", "parade", "color", "odd", "mole",
         "socks", "maze", "luggage", "sandwich", "price", "blitz")

INK = "#2A1230"
CREAM = "#FFF4DD"
RED = "#B11F4B"
PINK = "#FF7A98"
BLUE = "#3036B5"
LAVENDER = "#B8A0F2"
YELLOW = "#FFC94D"
MINT = "#87D9BD"
ORANGE = "#F58A53"
WHITE = "#FFFDF8"


def color(hex_color):
    def linear(channel):
        x = int(channel, 16) / 255
        return x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4
    return tuple(linear(hex_color[i:i + 2]) for i in (1, 3, 5)) + (1,)


materials = {}


def material(hex_color):
    if hex_color not in materials:
        mat = bpy.data.materials.new(hex_color)
        mat.diffuse_color = color(hex_color)
        mat.use_nodes = True
        node = mat.node_tree.nodes.get("Principled BSDF")
        node.inputs["Base Color"].default_value = mat.diffuse_color
        node.inputs["Roughness"].default_value = .38
        materials[hex_color] = mat
    return materials[hex_color]


def finish(obj, shade):
    obj.data.materials.append(material(shade))
    if obj.type == "MESH":
        for polygon in obj.data.polygons:
            polygon.use_smooth = True
    return obj


def ball(location, scale, shade):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, location=location)
    obj = bpy.context.object
    obj.scale = scale if isinstance(scale, tuple) else (scale,) * 3
    return finish(obj, shade)


def box(location, scale, shade, bevel=.12, rotation=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location, rotation=rotation or (0, 0, 0))
    obj = bpy.context.object
    obj.dimensions = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel:
        modifier = obj.modifiers.new("Soft edges", "BEVEL")
        modifier.width = bevel
        modifier.segments = 3
        obj.modifiers.new("Weighted normals", "WEIGHTED_NORMAL")
    return finish(obj, shade)


def cylinder(location, radius, depth, shade, rotation=None, vertices=64):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth,
                                       location=location, rotation=rotation or (0, 0, 0))
    obj = bpy.context.object
    bevel = obj.modifiers.new("Rounded edge", "BEVEL")
    bevel.width = min(.045, depth / 4)
    bevel.segments = 3
    obj.modifiers.new("Weighted normals", "WEIGHTED_NORMAL")
    return finish(obj, shade)


def tube(points, radius, shade):
    curve = bpy.data.curves.new("Rounded line", "CURVE")
    curve.dimensions = "3D"
    curve.resolution_u = 16
    curve.bevel_depth = radius
    curve.bevel_resolution = 4
    spline = curve.splines.new("POLY")
    spline.points.add(len(points) - 1)
    for point, co in zip(spline.points, points):
        point.co = (*co, 1)
    obj = bpy.data.objects.new("Rounded line", curve)
    bpy.context.collection.objects.link(obj)
    return finish(obj, shade)


def polygon(points, depth, shade):
    n = len(points)
    verts = [(x, -depth / 2, z) for x, z in points] + [(x, depth / 2, z) for x, z in points]
    faces = [tuple(reversed(range(n))), tuple(range(n, 2 * n))]
    faces += [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]
    mesh = bpy.data.meshes.new("Illustration shape")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new("Illustration shape", mesh)
    bpy.context.collection.objects.link(obj)
    bevel = obj.modifiers.new("Soft edges", "BEVEL")
    bevel.width = .035
    bevel.segments = 3
    obj.modifiers.new("Weighted normals", "WEIGHTED_NORMAL")
    return finish(obj, shade)


def star(x, y, z, radius, shade, points=5):
    vertices = []
    for i in range(points * 2):
        angle = math.pi / 2 + i * math.pi / points
        r = radius if i % 2 == 0 else radius * .48
        vertices.append((x + math.cos(angle) * r, z + math.sin(angle) * r))
    obj = polygon(vertices, .14, shade)
    obj.location.y = y
    return obj


def stage():
    cylinder((0, 0, .08), 1.55, .16, INK)
    cylinder((0, 0, .18), 1.50, .14, CREAM)
    for x, y, s, shade in [(-1.0, .5, .08, PINK), (.95, .6, .09, MINT),
                            (-.9, -.55, .06, BLUE), (1.0, -.5, .07, ORANGE)]:
        ball((x, y, .28), s, shade)


def banana():
    verts = []
    faces = []
    for i in range(25):
        t = i / 24
        x = -1.02 + 2.04 * t
        z = .72 + .72 * (2 * t - 1) ** 2
        tangent = Vector((2.04, 0, 2.88 * (2 * t - 1))).normalized()
        across = Vector((-tangent.z, 0, tangent.x))
        radius = .045 + .23 * math.sin(math.pi * t) ** .65
        for j in range(16):
            angle = j * math.tau / 16
            point = Vector((x, 0, z)) + radius * (math.cos(angle) * across + Vector((0, math.sin(angle), 0)))
            verts.append(tuple(point))
    for i in range(24):
        for j in range(16):
            a, b = i * 16 + j, i * 16 + (j + 1) % 16
            faces.append((a, b, b + 16, a + 16))
    faces.extend((tuple(reversed(range(16))), tuple(range(24 * 16, 25 * 16))))
    mesh = bpy.data.meshes.new("Banana")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new("Banana", mesh)
    bpy.context.collection.objects.link(obj)
    finish(obj, YELLOW)
    for x, z in [(-1.02, 1.44), (1.02, 1.44)]:
        tube([(x, 0, z), (x * 1.05, 0, z + .20)], .065, INK)
    star(-1.0, .1, 1.95, .17, PINK)
    star(1.0, .1, 1.95, .17, MINT)


def clock():
    cylinder((0, 0, 1.2), .91, .26, INK, (math.pi / 2, 0, 0))
    cylinder((0, -.17, 1.2), .79, .10, WHITE, (math.pi / 2, 0, 0))
    for i in range(12):
        angle = i * math.tau / 12
        ball((.65 * math.sin(angle), -.235, 1.2 + .65 * math.cos(angle)), .045, RED)
    tube([(0, -.25, 1.2), (0, -.25, 1.72)], .055, BLUE)
    tube([(0, -.26, 1.2), (.40, -.26, 1.02)], .055, BLUE)
    ball((0, -.28, 1.2), .09, YELLOW)
    ball((-.62, .04, 2.05), .20, PINK)
    ball((.62, .04, 2.05), .20, PINK)


def parade():
    ball((-.80, 0, .92), .40, PINK)
    box((0, 0, .92), (.74, .74, .74), YELLOW)
    star(.87, 0, 1.0, .48, LAVENDER)
    for x in (-.8, 0, .87):
        ball((x, -.39, .96), .045, INK)
    for x in (-.8, 0, .8):
        ball((x, .1, .40), .12, BLUE)


def color_game():
    for x, shade, z in [(-.72, RED, .84), (0, BLUE, 1.0), (.72, MINT, .84)]:
        cylinder((x, 0, z), .38, .82, shade)
        cylinder((x, 0, z + .43), .34, .10, WHITE)
        ball((x, 0, z + .55), (.23, .23, .15), shade)
    tube([(-.9, -.35, 1.65), (.8, -.35, 1.65)], .045, YELLOW)
    ball((.9, -.35, 1.65), .12, YELLOW)


def odd():
    for row in range(3):
        for col in range(3):
            x = (col - 1) * .63
            z = .55 + row * .58
            if row == 1 and col == 2:
                box((x, 0, z), (.42, .38, .42), PINK, .08, (0, math.pi / 4, 0))
            else:
                ball((x, 0, z), .23, BLUE)
    star(.95, -.05, 2.25, .16, YELLOW)


def mole():
    cylinder((0, 0, .40), 1.0, .20, BLUE)
    cylinder((0, 0, .52), .77, .12, INK)
    ball((0, 0, 1.05), (.58, .48, .64), YELLOW)
    ball((0, -.03, 1.64), .43, YELLOW)
    ball((0, -.43, 1.58), (.26, .18, .10), ORANGE)
    for x in (-.17, .17):
        ball((x, -.37, 1.79), .055, INK)
    ball((-.52, -.02, 1.03), (.23, .18, .30), ORANGE)
    ball((.52, -.02, 1.03), (.23, .18, .30), ORANGE)
    star(.85, .05, 1.87, .18, PINK)


def socks():
    outline = [(-.30, 2.10), (.18, 2.10), (.18, 1.20), (.56, 1.20),
               (.70, 1.10), (.70, .83), (.53, .68), (-.18, .68), (-.30, .83)]
    for x, y, shade in [(-.54, .12, PINK), (.46, -.05, LAVENDER)]:
        obj = polygon(outline, .22, shade)
        obj.location = (x, y, 0)
        box((x - .06, y - .14, 1.91), (.46, .06, .12), WHITE, .04)
        box((x - .06, y - .14, 1.72), (.46, .06, .10), WHITE, .04)
    star(1.1, -.1, 1.85, .20, YELLOW)


def maze():
    box((0, 0, .48), (2.12, 1.65, .26), LAVENDER, .12)
    for x, y, dx, dy in [(-.75, -.15, .12, 1.0), (-.38, .3, .65, .12),
                          (0, -.15, .12, 1.05), (.45, -.34, .65, .12), (.75, .12, .12, .65)]:
        box((x, y, .70), (dx, dy, .28), BLUE, .035)
    ball((-.72, -.51, .84), .18, PINK)
    ball((.72, .50, .84), .18, YELLOW)
    star(.72, .50, 1.22, .22, YELLOW)


def luggage():
    for x, y, width, height, shade in [(-.75, .15, .64, .90, PINK), (0, .05, .72, 1.25, BLUE),
                                        (.77, .10, .58, .76, MINT)]:
        bottom = .40
        box((x, y, bottom + height / 2), (width, .42, height), shade, .11)
        tube([(x - .15, y, bottom + height), (x - .15, y, bottom + height + .20),
              (x + .15, y, bottom + height + .20), (x + .15, y, bottom + height)], .045, INK)
        for sign in (-1, 1):
            ball((x + sign * width * .30, y, bottom - .04), .08, INK)
        box((x, y - .23, bottom + height * .58), (width * .60, .05, .10), WHITE, .04)


def sandwich():
    ball((0, 0, .60), (1.05, .76, .23), ORANGE)
    box((0, 0, .82), (1.95, 1.30, .12), MINT, .16, (0, 0, .06))
    box((0, 0, .96), (1.88, 1.18, .14), RED, .14, (0, 0, -.08))
    box((0, 0, 1.12), (1.92, 1.27, .12), YELLOW, .13, (0, 0, .12))
    ball((0, 0, 1.30), (1.05, .76, .40), ORANGE)
    for x, y in [(-.45, -.1), (.05, -.15), (.45, .05), (-.1, .3)]:
        ball((x, y, 1.64), (.06, .04, .025), CREAM)
    star(.95, 0, 1.9, .18, PINK)


def price():
    points = [(-1.0, .75), (-.20, 1.92), (.55, 1.92), (1.05, 1.38), (.10, .43)]
    obj = polygon(points, .22, PINK)
    obj.location.y = .05
    ball((.35, -.11, 1.67), .10, CREAM)
    cylinder((-.28, -.16, 1.12), .42, .10, YELLOW, (math.pi / 2, 0, 0))
    tube([(-.04, -.23, 1.36), (-.18, -.23, 1.42), (-.36, -.23, 1.38),
          (-.48, -.23, 1.25), (-.48, -.23, 1.06), (-.36, -.23, .93),
          (-.18, -.23, .89), (-.04, -.23, .95)], .035, INK)
    for z in (1.21, 1.08):
        tube([(-.55, -.23, z), (-.12, -.23, z)], .03, INK)
    star(.9, .05, 2.15, .16, MINT)


def blitz():
    for x, height, shade in [(-.75, .55, PINK), (0, 1.0, LAVENDER), (.75, 1.48, BLUE)]:
        box((x, 0, .35 + height / 2), (.48, .58, height), shade, .10)
        ball((x, 0, .47 + height), .18, YELLOW)
    points = [(-.20, 2.24), (.25, 2.24), (.02, 1.86), (.32, 1.86),
              (-.27, 1.30), (-.13, 1.73), (-.42, 1.73)]
    bolt = polygon(points, .12, YELLOW)
    bolt.location.y = -.48


DRAW = dict(zip(GAMES, (banana, clock, parade, color_game, odd, mole,
                         socks, maze, luggage, sandwich, price, blitz)))


def light(location, energy, size):
    bpy.ops.object.light_add(type="AREA", location=location)
    obj = bpy.context.object
    obj.data.energy = energy
    obj.data.shape = "DISK"
    obj.data.size = size
    obj.rotation_euler = (Vector((0, 0, .8)) - obj.location).to_track_quat("-Z", "Y").to_euler()


def render(game):
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    stage()
    DRAW[game]()
    bpy.ops.object.camera_add(location=(4.2, -8.5, 6.1))
    camera = bpy.context.object
    camera.rotation_euler = (Vector((0, 0, 1.05)) - camera.location).to_track_quat("-Z", "Y").to_euler()
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = 4.15
    scene = bpy.context.scene
    scene.camera = camera
    light((-3, -5, 8), 650, 5)
    light((4, 1, 6), 400, 4)
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 32
    scene.cycles.use_denoising = True
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 4
    scene.render.resolution_x = 512
    scene.render.resolution_y = 512
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "WEBP"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.quality = 85
    scene.view_settings.view_transform = "Standard"
    scene.world.color = (.23, .23, .23)
    scene.render.filepath = os.path.join(OUTPUT, game + ".webp")
    bpy.ops.render.render(write_still=True)
    print("Rendered", game, "to", scene.render.filepath, flush=True)


os.makedirs(OUTPUT, exist_ok=True)
args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
for name in args or GAMES:
    if name not in DRAW:
        raise ValueError(f"Unknown mini-game: {name}")
    render(name)
