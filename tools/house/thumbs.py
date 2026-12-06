"""Thumbnail per room, from the page's default camera (south-east, 50 degrees), using the day bake.
blender -b --factory-startup --python thumbs.py -- <bake_dir> <out_dir>"""
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, hb
import house_shell as shell

src, dst = hb.script_args()[:2]
os.makedirs(dst, exist_ok=True)
for rid, (x0, y0, x1, y1) in shell.ROOMS.items():
    hb.new_scene()
    sc = bpy.context.scene
    bpy.ops.import_scene.gltf(filepath=os.path.join(src, rid + ".glb"))
    img = bpy.data.images.load(os.path.join(src, rid + ".jpg")); img.colorspace_settings.name = "sRGB"
    mat = hb.emission_material("m", img, uv_layer="UVMap")
    for o in sc.objects:
        if o.type == "MESH":
            o.data.materials.clear(); o.data.materials.append(mat)
    w = bpy.data.worlds.new("bg"); w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND"); bg.inputs["Color"].default_value = (0.6, 0.73, 0.85, 1)
    sc.world = w
    sc.render.engine = "CYCLES"; sc.cycles.samples = 8; sc.cycles.use_denoising = False; sc.cycles.device = "CPU"
    sc.view_settings.view_transform = "Standard"
    fov = 24
    width = (x1 - x0) + 1.6
    dist = width / (2 * math.tan(math.radians(fov) / 2) * 1.6)
    hb.dollhouse_camera(((x0 + x1) / 2, (y0 + y1) / 2 - 0.2, 0.4), distance=dist, az_deg=22, el_deg=50, fov_deg=fov / 1.6 * 1.6, res=(960, 600))
    sc.camera.data.sensor_fit = "VERTICAL"
    sc.camera.data.angle = math.radians(fov)
    sc.render.filepath = os.path.join(dst, rid + ".jpg")
    sc.render.image_settings.file_format = "JPEG"; sc.render.image_settings.quality = 82
    bpy.ops.render.render(write_still=True)
    print("thumb", rid, flush=True)
