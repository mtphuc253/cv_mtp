"""Re-export room GLBs with Draco geometry compression (UVs kept at 14 bits: the bake atlas needs sub-pixel UVs).
blender -b --factory-startup --python compress_glb.py -- <in_dir> <out_dir>"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, hb

src, dst = hb.script_args()[:2]
os.makedirs(dst, exist_ok=True)
for f in sorted(os.listdir(src)):
    if not f.endswith(".glb"):
        continue
    hb.new_scene()
    bpy.ops.import_scene.gltf(filepath=os.path.join(src, f))
    bpy.ops.object.select_all(action="SELECT")
    out = os.path.join(dst, f)
    bpy.ops.export_scene.gltf(
        filepath=out, export_format="GLB", use_selection=True, export_materials="NONE", export_texcoords=True,
        export_normals=False, export_cameras=False, export_lights=False, export_yup=True,
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
        export_draco_position_quantization=14, export_draco_texcoord_quantization=14,
    )
    print(f"{f}: {os.path.getsize(os.path.join(src, f)) // 1024} KB -> {os.path.getsize(out) // 1024} KB", flush=True)
