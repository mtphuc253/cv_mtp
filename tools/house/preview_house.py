"""Render the exported house (GLB + JPG per room) the way the page shows it, from several cameras.
blender -b --factory-startup --python preview_house.py -- <dir> <out_prefix> <az:el:dist:tx:ty:tz:fov> ..."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, hb

a = hb.script_args(); d, prefix = a[0], a[1]
hb.new_scene()
sc = bpy.context.scene
for f in sorted(os.listdir(d)):
    if not f.endswith(".glb"):
        continue
    rid = f[:-4]
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(d, f))
    img = bpy.data.images.load(os.path.join(d, rid + ".jpg")); img.colorspace_settings.name = "sRGB"
    mat = hb.emission_material("m_" + rid, img, uv_layer="UVMap")
    for o in set(bpy.data.objects) - before:
        if o.type == "MESH":
            o.data.materials.clear(); o.data.materials.append(mat)
w = bpy.data.worlds.new("bg"); w.use_nodes = True
bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND"); bg.inputs["Color"].default_value = (0.56, 0.68, 0.82, 1)
sc.world = w
sc.render.engine = "CYCLES"; sc.cycles.samples = 8; sc.cycles.use_denoising = False; sc.cycles.device = "CPU"
sc.view_settings.view_transform = "Standard"
for i, spec in enumerate(a[2:]):
    az, el, dist, tx, ty, tz, fov = [float(x) for x in spec.split(":")]
    hb.dollhouse_camera((tx, ty, tz), distance=dist, az_deg=az, el_deg=el, fov_deg=fov, res=(1600, 900))
    sc.render.filepath = f"{prefix}_{i}.png"; sc.render.image_settings.file_format = "PNG"
    bpy.ops.render.render(write_still=True)
print("done")
