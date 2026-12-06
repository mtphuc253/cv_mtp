"""Build, bake and export the house, headless:

blender -b --factory-startup --python build_house.py -- <assets_root> <out_dir> <rooms,comma,separated|all> <bake_px> <samples> [exposure]
"""

import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import hb
import furn
import house_shell as shell
import rooms as R

args = hb.script_args()
ASSETS, OUT = args[0], args[1]
want = args[2].split(",") if args[2] != "all" else list(shell.ROOMS)
SIZE = int(args[3])
SAMPLES = int(args[4])
EXPOSURE = float(args[5]) if len(args) > 5 else 2.0
SUN = float(args[6]) if len(args) > 6 else 6.0
SKY = float(args[7]) if len(args) > 7 else 2.5
os.makedirs(OUT, exist_ok=True)
ROOM_EXPOSURE = {"balcony": 0.55, "hall": 1.15}

BUILDERS = {k[6:]: v for k, v in vars(R).items() if k.startswith("build_")}

t_all = time.time()
hb.new_scene()
kit = furn.Kit(ASSETS)
shell.make_materials(kit)
R.make_extra_materials(kit)
shell.build_shell(kit)
for rid in want:
    if rid in BUILDERS:
        t0 = time.time()
        BUILDERS[rid](kit)
        hb.log(f"built {rid}: {len(kit.rooms[rid])} objects in {time.time() - t0:.1f}s")

hb.setup_sky(elevation_deg=38, rotation_deg=18, sun_strength=SUN, sky_strength=SKY, sun_color=(1.0, 0.95, 0.88))
hb.setup_cycles(samples=SAMPLES)

# lighting-only geometry in one object
if kit.hidden:
    hb.join(kit.hidden, "hidden_for_light")

room_objs = {}
for rid, objs in kit.rooms.items():
    if rid not in want:
        # unbuilt-for-this-run rooms still contribute their shell to the lighting
        continue
    room_objs[rid] = hb.join(objs, f"room_{rid}")
for rid, objs in kit.rooms.items():
    if rid not in want and objs:
        hb.join(objs, f"room_{rid}_static")

tris = {rid: sum(len(p.vertices) - 2 for p in o.data.polygons) for rid, o in room_objs.items()}
hb.log("triangles:", tris)

# --- lighting states, Bruno-style: a day bake, a night bake, and one lightmap channel per lamp group
VARIANTS = len(args) > 8 and args[8] == "variants"
LIGHT_SIZE = int(args[9]) if len(args) > 9 else 1024
GROUPS = {  # lightmap channel -> lamp name prefixes
    0: ("floor_lamp",),
    1: ("table_lamp", "desk_lamp", "bench_lamp", "banker_lamp", "string_light"),
    2: ("fill_",),
}
scene = bpy.context.scene
sun_obj = scene.objects["Sun"]
sky_bg = next(n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND")
lamps = [o for o in scene.objects if o.type == "LIGHT" and o is not sun_obj]


def emission_input(mat):
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    return bsdf.inputs["Emission Strength"]


EMIT = {k: (emission_input(kit.m[k]), emission_input(kit.m[k]).default_value) for k in ("lampshade", "lamp_led", "curtain_linen")}
CAPS = [(emission_input(kit.m[k]), emission_input(kit.m[k]).default_value) for k in ("cap", "slab_side")]
SCREENS = [(emission_input(kit.m[k]), emission_input(kit.m[k]).default_value) for k in ("screen_code", "screen_browser", "screen_dash")]

# Night: a plain moonlit navy sky instead of the daylight sky model, much dimmer, and the cut-wall caps barely
# glowing (at full strength they light the whole room and it never gets dark).
NIGHT_SKY = (0.32, 0.42, 0.7, 1.0)
NIGHT_SKY_STRENGTH = 0.05
NIGHT_EXPOSURE = 1.25
NIGHT_CAPS = 0.12
sky_tex = next(n for n in scene.world.node_tree.nodes if n.type == "TEX_SKY")
night_rgb = scene.world.node_tree.nodes.new("ShaderNodeRGB")
night_rgb.outputs[0].default_value = NIGHT_SKY


def set_state(sun, sky, groups=(), shade=False, led=False, curtain=False, caps=1.0, screens=True, night=False):
    sun_obj.hide_render = not sun
    sky_bg.inputs["Strength"].default_value = sky
    scene.world.node_tree.links.new((night_rgb if night else sky_tex).outputs[0], sky_bg.inputs["Color"])
    for o in lamps:
        o.hide_render = not any(o.name.startswith(p) for g in groups for p in GROUPS[g])
    for key, on in (("lampshade", shade), ("lamp_led", led), ("curtain_linen", curtain)):
        inp, val = EMIT[key]
        inp.default_value = val if on else 0.0
    for inp, val in CAPS:
        inp.default_value = val * caps
    for inp, val in SCREENS:
        inp.default_value = val if screens else 0.0


paths = {}
for rid, obj in room_objs.items():
    hb.unwrap_bake_uv(obj)
    ex = EXPOSURE * ROOM_EXPOSURE.get(rid, 1.0)
    if VARIANTS:
        set_state(sun=True, sky=SKY, curtain=True)
    img = hb.bake_combined(obj, size=SIZE)
    p = os.path.join(OUT, f"{rid}.jpg")
    hb.tonemap_to_file(img, p, exposure=ex, saturation=0.92, jpeg_quality=86)
    paths[rid] = p
    bpy.data.images.remove(img)
    if VARIANTS:
        # night: a dim blue sky through the windows, lamps off (they come from the lightmap), screens still glow
        set_state(sun=False, sky=NIGHT_SKY_STRENGTH, led=True, caps=NIGHT_CAPS, night=True)
        img = hb.bake_combined(obj, size=SIZE)
        hb.tonemap_to_file(img, os.path.join(OUT, f"{rid}_night.jpg"), exposure=ex * NIGHT_EXPOSURE, saturation=0.92, jpeg_quality=86)
        bpy.data.images.remove(img)
        # one grey lightmap per lamp group, packed into the R, G and B channels
        chans = []
        for g in (0, 1, 2):
            set_state(sun=False, sky=0.0, groups=(g,), shade=g in (0, 1), led=g == 1, caps=0.0, screens=False)
            img = hb.bake_combined(obj, size=LIGHT_SIZE)
            chans.append(hb.luminance(img))
            bpy.data.images.remove(img)
        hb.save_channels(chans, os.path.join(OUT, f"{rid}_lights.jpg"), exposure=ex)
        set_state(sun=True, sky=SKY, groups=(0, 1, 2), shade=True, led=True, curtain=True)
    # export: only the bake UV survives, as the first (and only) UV set
    me = obj.data
    for layer in [l for l in me.uv_layers if l.name != "Bake"]:
        me.uv_layers.remove(layer)
    hb.export_glb([obj], os.path.join(OUT, f"{rid}.glb"))

# layout data for the web page: Blender (x, y, z) -> three.js (x, z, -y)
def rect(o):
    x0, y0, x1, y1 = o[:4]
    return [x0, -y1, x1, -y0] + list(o[4:])

layout = {
    "rooms": {rid: {"rect": [r[0], -r[3], r[2], -r[1]]} for rid, r in shell.ROOMS.items()},
    "obstacles": [rect(o) for o in kit.obstacles],
    "spots": [dict(s, prop=[s["prop"][0], -s["prop"][1]], stand=[s["stand"][0], -s["stand"][1]]) for s in kit.spots],
    "hotspots": [dict(h, pos=[h["pos"][0], h["pos"][2], -h["pos"][1]], face=[h["face"][0], -h["face"][1]] if h["face"] else None) for h in kit.hotspots],
    "spawn": [9.0, -3.2],
}
with open(os.path.join(OUT, "layout.json"), "w", encoding="utf-8") as fh:
    json.dump(layout, fh)
hb.log("layout.json written:", len(layout["obstacles"]), "obstacles,", len(layout["spots"]), "spots,", len(layout["hotspots"]), "hotspots")

# --- preview of what the page will show
import mathutils

for o in list(bpy.context.scene.objects):
    if o.type == "MESH" and o not in room_objs.values():
        o.hide_render = True
    if o.type == "LIGHT":
        o.hide_render = True
for rid, obj in room_objs.items():
    img = bpy.data.images.load(paths[rid], check_existing=False)
    img.colorspace_settings.name = "sRGB"
    mat = hb.emission_material("preview_" + rid, img)
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    for poly in obj.data.polygons:
        poly.material_index = 0
world = bpy.data.worlds.new("PreviewBG")
world.use_nodes = True
bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
bg.inputs["Color"].default_value = (0.56, 0.68, 0.82, 1)
bpy.context.scene.world = world
sc = bpy.context.scene
sc.view_settings.view_transform = "Standard"
sc.view_settings.look = "None"
sc.cycles.samples = 16
sc.cycles.use_denoising = False
xs = [shell.ROOMS[r] for r in room_objs]
cx = sum((r[0] + r[2]) / 2 for r in xs) / len(xs)
cy = sum((r[1] + r[3]) / 2 for r in xs) / len(xs)
span = max(max(r[2] for r in xs) - min(r[0] for r in xs), max(r[3] for r in xs) - min(r[1] for r in xs))
for tag, az, el in (("a", 0, 52), ("b", -28, 40)):
    hb.dollhouse_camera((cx, cy, 0.6), distance=max(26, span * 3.2), az_deg=az, el_deg=el, fov_deg=20, res=(1500, 960))
    sc.render.filepath = os.path.join(OUT, f"preview_{tag}.png")
    sc.render.image_settings.file_format = "PNG"
    bpy.ops.render.render(write_still=True)
hb.log(f"all done in {time.time() - t_all:.0f}s")
