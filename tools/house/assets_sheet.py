"""Render a contact sheet of Poly Haven models so they can be judged before use.

blender -b --factory-startup --python assets_sheet.py -- <assets_root> <out_png> <cols> <model ids...>
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import hb
import numpy as np
from mathutils import Vector

args = hb.script_args()
root, out_png, cols = args[0], args[1], int(args[2])
ids = args[3:]
CELL = 300
cells = []
for mid in ids:
    hb.new_scene()
    scene = bpy.context.scene
    try:
        obj = hb.import_asset(root, mid, alpha_policy="keep")
    except Exception as e:  # noqa: BLE001
        print("FAIL", mid, e)
        cells.append(np.zeros((CELL, CELL, 4), dtype=np.float32))
        continue
    mn, mx = hb.asset_bounds(obj)
    size = mx - mn
    centre = (mn + mx) / 2
    radius = max(size.x, size.y, size.z) * 0.5
    world = bpy.data.worlds.new("w")
    world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = (0.75, 0.78, 0.82, 1)
    bg.inputs["Strength"].default_value = 0.9
    scene.world = world
    sun = bpy.data.lights.new("s", "SUN")
    sun.energy = 3
    so = bpy.data.objects.new("s", sun)
    so.rotation_euler = (math.radians(50), 0, math.radians(30))
    scene.collection.objects.link(so)
    cam_d = bpy.data.cameras.new("c")
    cam_d.angle = math.radians(30)
    cam = bpy.data.objects.new("c", cam_d)
    scene.collection.objects.link(cam)
    dist = radius * 2.0 / math.tan(math.radians(15)) * 0.85
    # Poly Haven models face -Y after import: look at the front from the front-left, above.
    cam.location = centre + Vector((-0.55, -1.0, 0.55)).normalized() * dist
    cam.rotation_euler = (centre - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 24
    scene.cycles.use_denoising = False
    scene.cycles.device = "CPU"
    scene.render.resolution_x = scene.render.resolution_y = CELL
    scene.render.film_transparent = False
    scene.view_settings.view_transform = "Standard"
    scene.render.filepath = os.path.join(os.path.dirname(out_png), "_cell.png")
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(scene.render.filepath, check_existing=False)
    px = np.empty(CELL * CELL * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    cells.append(px.reshape(CELL, CELL, 4))
    print(f"{mid}: size {size.x:.2f} x {size.y:.2f} x {size.z:.2f} m")

rows = math.ceil(len(cells) / cols)
sheet = np.zeros((rows * CELL, cols * CELL, 4), dtype=np.float32)
sheet[..., 3] = 1
for i, c in enumerate(cells):
    r, k = divmod(i, cols)
    top = (rows - 1 - r) * CELL  # image rows are bottom-up
    sheet[top : top + CELL, k * CELL : (k + 1) * CELL] = c
out = bpy.data.images.new("sheet", cols * CELL, rows * CELL, alpha=False)
out.colorspace_settings.name = "sRGB"
out.pixels.foreach_set(sheet.ravel())
out.filepath_raw = out_png
out.file_format = "PNG"
out.save()
print("sheet ->", out_png)
