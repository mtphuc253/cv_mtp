"""Build, bake and export the office for the web page, headless:

    blender -b --factory-startup --python tools/house/build_office.py -- <assets_root> <out_dir> <mode> [bake_px] [samples]

mode 'layout': build the room and render quick path-traced previews (placement check, nothing baked)
mode 'manifest': build the room and write only office.json (colliders, hotspots, lamps...), taking the lightmaps
               and materials from the office.json already in <out_dir>: for trying layout data without a bake
mode 'bake':   bake lightmaps (day, night, one per lamp group; lighting only, no surface colour), denoise them,
               export office.glb (UV0 = texture coordinates, UV1 = lightmap) with named materials, the textures the
               page needs, and office.json (materials, lightmaps, screens, books, hotspots, walking data)

Afterwards run tools/house/optimize_textures.py: the textures with an alpha input are written as PNG here, and the
page ships them as WebP (and ASSET_VERSION in office-data.js goes up, the files being cached for a year).

The page multiplies each surface's real texture by the lightmaps, so the textures stay sharp at any distance while
the light is soft and physically baked (the same split games use).
"""

import json
import math
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

import furn
import hb

furn.SEG_MUL = 2.0
import office as O  # noqa: E402

args = hb.script_args()
ASSETS, OUT, MODE = args[0], args[1], args[2]
SIZE = int(args[3]) if len(args) > 3 else 2048
SAMPLES = int(args[4]) if len(args) > 4 else 512
os.makedirs(OUT, exist_ok=True)
GEN = os.path.join(OUT, "gen")
TEX = os.path.join(OUT, "tex")
os.makedirs(GEN, exist_ok=True)
os.makedirs(TEX, exist_ok=True)

SUN, SKY = 8.0, 1.2
EXPOSURE = 1.6  # the page's default exposure; previews use the same
NIGHT_SKY = (0.32, 0.42, 0.7)
NIGHT_SKY_STRENGTH = 0.05
GROUPS = {0: ("floor_lamp",), 1: ("table_lamp",), 2: ("fill_",), 3: ("desk_lamp",)}  # each its own switch on the page

t_all = time.time()
hb.new_scene()
scene = bpy.context.scene
scene.view_settings.view_transform = "Standard"
kit = O.OfficeKit(ASSETS)
O.make_materials(kit, GEN)
O.build(kit)
hb.setup_sky(elevation_deg=38, rotation_deg=18, sun_strength=SUN, sky_strength=SKY, sun_color=(1.0, 0.95, 0.88))
hb.setup_cycles(samples=SAMPLES)
hb.log(f"built: {len(kit.rooms['office'])} objects, {len(kit.hidden)} hidden, in {time.time() - t_all:.0f}s")

sun_obj = scene.objects["Sun"]
world_nt = scene.world.node_tree
sky_bg = next(n for n in world_nt.nodes if n.type == "BACKGROUND")
sky_tex = next(n for n in world_nt.nodes if n.type == "TEX_SKY")
night_rgb = world_nt.nodes.new("ShaderNodeRGB")
night_rgb.outputs[0].default_value = (*NIGHT_SKY, 1.0)
lamps = [o for o in scene.objects if o.type == "LIGHT" and o is not sun_obj]
lamp_colour = {o.name: tuple(o.data.color) for o in lamps}


def set_state(sun=False, sky=0.0, night=False, groups=(), white=False):
    sun_obj.hide_render = not sun
    sky_bg.inputs["Strength"].default_value = sky
    world_nt.links.new((night_rgb if night else sky_tex).outputs[0], sky_bg.inputs["Color"])
    for o in lamps:
        o.hide_render = not any(o.name.startswith(p) for g in groups for p in GROUPS[g])
        o.data.color = (1.0, 1.0, 1.0) if white else lamp_colour[o.name]


def three(p):
    """Blender (x, y, z) -> three.js (x, z, -y)."""
    return [round(p[0], 4), round(p[2], 4), round(-p[1], 4)]


def write_manifest(lightmaps, specs):
    """office.json: what the page needs besides the meshes. Positions in three.js metres (x east, y up, z south)."""

    def collider(c):
        # an oriented box: centre and turn flip with the z axis (Blender y -> three.js -z)
        return {"c": [c["c"][0], -c["c"][1]], "h": c["h"], "a": -c["a"], "y": c["z"], "walk": c["walk"], "kind": c["kind"]}

    hotspots = []
    for h in kit.hotspots:
        d = dict(h, pos=three(h["pos"]), face=[h["face"][0], -h["face"][1]])
        if "corners" in h:
            d["corners"] = [three(p) for p in h["corners"]]
        hotspots.append(d)
    books = {}
    for bid, b in kit.books.items():
        books[bid] = dict(b, centre=three(b["centre"]), u=three(b["u"]), v=three(b["v"]), n=three(b["n"]), node=f"hero_{bid}")
    props = {pid: {"node": f"prop_{pid}", "base": three(p["base"]), "r": p["r"], "h": p["h"]} for pid, p in kit.props.items()}
    lamps_out = [dict(l, pos=three(l["pos"])) for l in kit.lamps]
    manifest = {
        "exposure": EXPOSURE,
        "lightmaps": lightmaps,
        "materials": specs,
        "room": {"id": "office", "rect": [O.X0, -O.Y1, O.X1, -O.Y0], "height": O.H, "cutEast": O.CUT_E, "cutSouth": O.CUT_S},
        "colliders": [collider(c) for c in kit.colliders],
        "spots": [dict(s, prop=[s["prop"][0], -s["prop"][1]], stand=[s["stand"][0], -s["stand"][1]]) for s in kit.spots],
        "hotspots": hotspots,
        "books": books,
        "props": props,
        "lamps": lamps_out,
        "spawn": [9.2, -6.3],
    }
    with open(os.path.join(OUT, "office.json"), "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, indent=1)


if MODE == "manifest":
    with open(os.path.join(OUT, "office.json"), encoding="utf-8") as fh:
        prev = json.load(fh)
    write_manifest(prev["lightmaps"], prev["materials"])
    hb.log(f"manifest written in {time.time() - t_all:.0f}s")
    sys.exit(0)


# ------------------------------------------------------------------------------------------------- previews


def frame_camera(target, dist, az, el, fov_v=24.0, res=(1600, 1000)):
    aspect = res[0] / res[1]
    fov_h = math.degrees(2 * math.atan(math.tan(math.radians(fov_v / 2)) * aspect))
    return hb.dollhouse_camera(target, dist, az, el, fov_h, res)


VIEWS = {
    "main": ((9.0, 7.5, 1.0), 17.0, 22, 50, 24),
    "front": ((9.0, 7.5, 0.8), 15.0, 0, 48, 24),  # the page's first view: square on, from the south
    "desk": ((8.8, 9.45, 0.98), 2.3, 0, 14, 40),
    "shelf": ((6.25, 7.93, 1.08), 3.0, 90, 8, 42),
    "tv": ((11.7, 7.95, 0.85), 2.2, -50, 12, 40),
    "corner": ((10.6, 6.6, 0.6), 4.2, 25, 35, 40),
    "top": ((9.0, 7.5, 0.0), 22.0, 0, 89.5, 24),
    "cabinet": ((11.42, 9.8, 1.0), 1.9, 0, 10, 40),
    # from inside, as the first-person view sees the closed room (HOUSE_CLOSURE=1)
    "inside_s": ((9.0, 5.4, 1.35), 4.2, 180, 6, 68),
    "inside_e": ((11.6, 7.9, 1.35), 4.6, -90, 6, 68),
}


def render_views(prefix, names, res=(1600, 1000)):
    scene.render.image_settings.file_format = "PNG"
    for name in names:
        target, dist, az, el, fov = VIEWS[name]
        frame_camera(target, dist, az, el, fov, res)
        scene.render.filepath = os.path.join(OUT, f"{prefix}_{name}.png")
        t0 = time.time()
        bpy.ops.render.render(write_still=True)
        hb.log(f"preview {name} in {time.time() - t0:.0f}s")


def neutral_view(exposure=EXPOSURE):
    vt = hb.view_transforms()
    scene.view_settings.view_transform = next((v for v in vt if "Neutral" in v), "Standard")
    scene.view_settings.look = "None"
    scene.view_settings.exposure = math.log2(exposure)


if MODE == "layout":
    closed = os.environ.get("HOUSE_CLOSURE") == "1"
    for o in kit.hidden + [o for o in kit.rooms["office"] if o.get("part") == O.CLOSURE and not closed]:
        o.visible_camera = False  # the ceiling and upper walls still shade the room, the camera sees through
    set_state(sun=True, sky=SKY)
    for o in lamps:
        o.hide_render = False
    scene.cycles.samples = 48
    scene.cycles.use_denoising = True
    neutral_view()
    views = os.environ.get("HOUSE_VIEWS", "main,desk,shelf,tv,corner,cabinet").split(",")
    render_views("layout", views, res=(1280, 800))
    hb.log(f"layout done in {time.time() - t_all:.0f}s")
    sys.exit(0)


# ------------------------------------------------------------------------------------------------ join + cull


def stamp_attrs(objs):
    for o in objs:
        me = o.data
        n = len(me.polygons)
        for name, typ, val in (("tw", "FLOAT", float(o.get("tw", 1.0))), ("part", "INT", int(o.get("part", 0))),
                               ("keep", "INT", int(o.get("keep", 0)))):
            a = me.attributes.get(name) or me.attributes.new(name, typ, "FACE")
            a.data.foreach_set("value", [val] * n)


def vertex_lit(o):
    """Small or densely built things (plants, books on the shelves, desk clutter, gold titles) carry their baked
    light in their vertices: light barely changes across them, they have the vertices for it, and as tens of
    thousands of tiny lightmap islands they would eat the atlas and come out blotchy. Large, smooth surfaces
    (walls, floor, furniture panels, the desk) keep the lightmap, which holds the shadows that fall across them."""
    if o.get("part", 0):
        return False  # hero books are lifted out and animated on the page; keep them whole in the lightmap
    if o.get("vlit") is not None:
        return bool(o["vlit"])
    me = o.data
    s = o.matrix_world.to_scale()
    k = abs(s.x * s.y * s.z) ** (2 / 3)
    n = len(me.polygons)
    area = sum(p.area for p in me.polygons) * k
    size = max(o.dimensions)
    if size < 0.3 and (n >= 24 or size < 0.08):
        return True
    return n > 1200 and area / n < 6e-4


objs = [o for o in kit.rooms["office"] if o.type == "MESH" and len(o.data.polygons)]
stamp_attrs(objs)
vx_objs = [o for o in objs if vertex_lit(o)]
vx_names = {o.name for o in vx_objs}
lm_objs = [o for o in objs if o.name not in vx_names]
hb.log(f"lightmapped {len(lm_objs)} objects ({sum(len(o.data.polygons) for o in lm_objs)} faces), "
       f"vertex-lit {len(vx_objs)} ({sum(len(o.data.polygons) for o in vx_objs)} faces)")
big_vx = sorted(vx_objs, key=lambda o: -max(o.dimensions))[:12]
hb.log("largest vertex-lit: " + ", ".join(f"{o.name} {max(o.dimensions):.2f}m/{len(o.data.polygons)}f" for o in big_vx))
room = hb.join(lm_objs, "office")
detail = hb.join(vx_objs, "office_detail")
hidden = hb.join(kit.hidden, "hidden_for_light")


def cull(obj, others):
    """Delete faces nobody can see: pressed against another surface (book bottoms on a shelf, a cabinet's back on
    the wall) or on the far side of the north and west walls. Saves lightmap space for what is visible."""
    dg = bpy.context.evaluated_depsgraph_get()
    trees = [BVHTree.FromObject(o, dg) for o in [obj] + others]

    def blocked(p, n):
        return any(t.ray_cast(p, n, 0.003)[0] is not None for t in trees)

    bm = bmesh.new()
    bm.from_mesh(obj.data)
    keep = bm.faces.layers.int.get("keep")
    doomed = []
    for f in bm.faces:
        n = f.normal
        if n.length < 0.5 or (keep and f[keep]):
            continue
        c = f.calc_center_median()
        if (n.y > 0.9 and c.y > O.Y1 + O.T - 0.01) or (n.x < -0.9 and c.x < O.X0 - O.T + 0.01) or (n.z < -0.9 and c.z < -0.14):
            doomed.append(f)
            continue
        if not blocked(c + n * 0.0004, n):
            continue
        if all(blocked(c.lerp(v.co, 0.85) + n * 0.0004, n) for v in f.verts):
            doomed.append(f)
    bmesh.ops.delete(bm, geom=doomed, context="FACES")
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    return len(doomed)


t0 = time.time()
n_cull = cull(room, [detail, hidden]) + cull(detail, [room, hidden])
tris = [sum(len(p.vertices) - 2 for p in o.data.polygons) for o in (room, detail)]
hb.log(f"culled {n_cull} hidden faces in {time.time() - t0:.0f}s; {tris[0]} lightmapped + {tris[1]} vertex-lit triangles left")

# ---------------------------------------------------------------------------------------------- lightmap UVs


def weight_islands(obj, layer="Bake"):
    """Scale every UV island by sqrt(texel weight) so close-up things (desk, books) get more lightmap pixels."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    uvl = bm.loops.layers.uv[layer]
    tw = bm.faces.layers.float.get("tw")
    bm.faces.ensure_lookup_table()
    parent = list(range(len(bm.faces)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for e in bm.edges:
        if len(e.link_loops) != 2:
            continue
        la, lb = e.link_loops
        ua = {la.vert.index: la[uvl].uv.copy(), la.link_loop_next.vert.index: la.link_loop_next[uvl].uv.copy()}
        ub = {lb.vert.index: lb[uvl].uv.copy(), lb.link_loop_next.vert.index: lb.link_loop_next[uvl].uv.copy()}
        if all((ua[k] - ub[k]).length < 1e-6 for k in ua if k in ub) and len(ua) == 2:
            a, b = find(la.face.index), find(lb.face.index)
            if a != b:
                parent[a] = b
    islands = {}
    for f in bm.faces:
        islands.setdefault(find(f.index), []).append(f)
    per_mat = {}
    for faces in islands.values():
        name = obj.material_slots[faces[0].material_index].name
        per_mat[name] = per_mat.get(name, 0) + 1
    hb.log("islands by material: " + ", ".join(f"{k} {v}" for k, v in sorted(per_mat.items(), key=lambda kv: -kv[1])[:25]))
    for faces in islands.values():
        w = faces[0][tw] if tw else 1.0
        s = math.sqrt(max(w, 0.01))
        if abs(s - 1) < 1e-3:
            continue
        uvs = [l[uvl].uv for f in faces for l in f.loops]
        cu = sum(u.x for u in uvs) / len(uvs)
        cv = sum(u.y for u in uvs) / len(uvs)
        for f in faces:
            for l in f.loops:
                l[uvl].uv = ((l[uvl].uv.x - cu) * s + cu, (l[uvl].uv.y - cv) * s + cv)
    # With ~40k islands Blender's packer lays them out but does not scale them to fit, so size them here: total
    # island area 0.62 of the tile (what a good pack reaches with margins), then move them inside the 0..1 tile
    # (the packer packs into the nearest UDIM tile).
    def uv_area(f):
        pts = [l[uvl].uv for l in f.loops]
        return 0.5 * abs(sum(pts[i].x * pts[i - 1].y - pts[i - 1].x * pts[i].y for i in range(len(pts))))

    area = sum(uv_area(f) for f in bm.faces)
    k = math.sqrt(0.62 / area) if area > 0 else 1.0
    lo_u = min(l[uvl].uv.x for f in bm.faces for l in f.loops)
    lo_v = min(l[uvl].uv.y for f in bm.faces for l in f.loops)
    for f in bm.faces:
        for l in f.loops:
            l[uvl].uv = ((l[uvl].uv.x - lo_u) * k + 0.01, (l[uvl].uv.y - lo_v) * k + 0.01)
    bm.to_mesh(obj.data)
    bm.free()
    return len(islands)


def unwrap(obj, margin):
    me = obj.data
    uv = me.uv_layers.new(name="Bake")
    me.uv_layers.active = uv
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    scene.tool_settings.use_uv_select_sync = True
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    t0 = time.time()
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode="OBJECT")
    n = weight_islands(obj)
    hb.log(f"unwrapped {n} islands in {time.time() - t0:.0f}s")
    # writing the mesh back from bmesh resets the active layer: point everything at the lightmap layer again
    me.uv_layers.active = me.uv_layers["Bake"]
    me.uv_layers["Bake"].active_render = True
    uv = np.empty(len(me.loops) * 2)
    me.uv_layers["Bake"].data.foreach_get("uv", uv)
    hb.log(f"weighted UV range {uv.min():.3f}..{uv.max():.3f}; hidden faces {sum(p.hide for p in me.polygons)}")
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.reveal()
    bpy.ops.mesh.select_all(action="SELECT")
    # the bmesh round trip clears the UV selection, which sync-select mode keeps separately since Blender 5
    bpy.ops.uv.select_all(action="SELECT")
    t0 = time.time()
    res = bpy.ops.uv.pack_islands(udim_source="CLOSEST_UDIM", rotate=True, scale=True, margin_method="FRACTION", margin=margin)
    bpy.ops.object.mode_set(mode="OBJECT")
    me.uv_layers["Bake"].data.foreach_get("uv", uv)
    lo, hi = uv.min(), uv.max()
    hb.log(f"packed {res} in {time.time() - t0:.0f}s; bake UV range {lo:.3f}..{hi:.3f}, active={me.uv_layers.active.name}")
    if lo < 0 or hi > 1:
        # whatever the packer left outside the tile: shrink the whole layout uniformly back into it
        pad = 2.0 / SIZE
        uv = (uv - lo) / (hi - lo) * (1 - 2 * pad) + pad
        me.uv_layers["Bake"].data.foreach_set("uv", uv)
        me.update()
        hb.log(f"rescaled the pack by {(1 - 2 * pad) / (hi - lo):.3f}")


unwrap(room, margin=4.0 / SIZE)
if MODE == "uvtest":
    sys.exit(0)

# ------------------------------------------------------------------------------------------------------ bake


def prepare_materials(objs):
    """Bake-time tweaks: no metals (they have no diffuse light), no normal maps (texel noise), no emission."""
    for o in objs:
        for s in o.material_slots:
            m = s.material
            if not m or not m.use_nodes or m.get("_prepped"):
                continue
            m["_prepped"] = 1
            for n in m.node_tree.nodes:
                if n.type == "BSDF_PRINCIPLED":
                    for key, val in (("Metallic", 0.0), ("Emission Strength", 0.0), ("Transmission Weight", 0.0)):
                        inp = n.inputs.get(key)
                        if inp is None:
                            continue
                        for l in list(inp.links):
                            m.node_tree.links.remove(l)
                        inp.default_value = val
                elif n.type == "NORMAL_MAP":
                    n.inputs["Strength"].default_value = 0.0


prepare_materials([room, hidden])

bake_nodes = []
for s in room.material_slots:
    nt = s.material.node_tree
    node = nt.nodes.new("ShaderNodeTexImage")
    nt.nodes.active = node
    bake_nodes.append(node)


def bake(kind, size=SIZE):
    img = bpy.data.images.new(f"bake_{kind}_{time.time()}", size, size, alpha=False, float_buffer=True)
    img.colorspace_settings.name = "Non-Color"
    for node in bake_nodes:
        node.image = img
    b = scene.render.bake
    b.margin = max(4, size // 128)
    b.margin_type = "EXTEND"
    b.use_clear = True
    b.target = "IMAGE_TEXTURES"
    b.use_selected_to_active = False
    b.use_pass_direct = True
    b.use_pass_indirect = True
    b.use_pass_color = False
    b.normal_space = "OBJECT"
    bpy.ops.object.select_all(action="DESELECT")
    room.select_set(True)
    bpy.context.view_layer.objects.active = room
    t0 = time.time()
    bpy.ops.object.bake(type="NORMAL" if kind == "normal" else "DIFFUSE", uv_layer="Bake")
    px = np.empty(size * size * 4, np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(size, size, 4)[..., :3].copy()
    hb.log(f"baked {kind} at {size}px, {scene.cycles.samples} samples, in {time.time() - t0:.0f}s; max {px.max():.3f}, {np.mean(px.sum(-1) > 1e-4) * 100:.1f}% filled")
    bpy.data.images.remove(img)
    return px


def _corner_groups(me):
    """Face corners that share a vertex and (roughly) a normal: they should carry the same light."""
    vi = np.empty(len(me.loops), np.int64)
    me.loops.foreach_get("vertex_index", vi)
    cn = np.empty(len(me.loops) * 3, np.float32)
    me.corner_normals.foreach_get("vector", cn)
    q = np.round(cn.reshape(-1, 3) * 3).astype(np.int64) + 3
    _, inv = np.unique(vi * 343 + q[:, 0] * 49 + q[:, 1] * 7 + q[:, 2], return_inverse=True)
    return inv.ravel()


def bake_vertex(kind):
    """Bake light (no surface colour) into the detail mesh's face corners."""
    me = detail.data
    attr = me.color_attributes.get("vl_bake") or me.color_attributes.new("vl_bake", "FLOAT_COLOR", "CORNER")
    me.color_attributes.active_color = attr
    b = scene.render.bake
    b.target = "VERTEX_COLORS"
    b.use_selected_to_active = False
    b.use_pass_direct = True
    b.use_pass_indirect = True
    b.use_pass_color = False
    bpy.ops.object.select_all(action="DESELECT")
    detail.select_set(True)
    bpy.context.view_layer.objects.active = detail
    t0 = time.time()
    bpy.ops.object.bake(type="DIFFUSE")
    c = np.empty(len(me.loops) * 4, np.float32)
    attr.data.foreach_get("color", c)
    c = c.reshape(-1, 4)[:, :3].astype(np.float64)
    if "groups" not in VX:
        VX["groups"] = _corner_groups(me)
    inv = VX["groups"]
    s = np.zeros((inv.max() + 1, 3))
    np.add.at(s, inv, c)
    c = s[inv] / np.bincount(inv)[inv][:, None]
    hb.log(f"baked {kind} into {len(me.loops)} corners in {time.time() - t0:.0f}s; max {c.max():.3f}")
    return c.astype(np.float32)


VX = {}


def vertex_attr(name, vals):
    """Store light / scale, square-rooted so the page's quantised attribute keeps the shadows smooth."""
    me = detail.data
    a = me.attributes.get(name) or me.attributes.new(name, "FLOAT_VECTOR", "CORNER")
    a.data.foreach_set("vector", np.sqrt(np.maximum(vals, 0)).astype(np.float32).ravel())


def luminance(rgb):
    return rgb @ np.array([0.2126, 0.7152, 0.0722], np.float32)


def float_image(name, rgb):
    h, w, _ = rgb.shape
    img = bpy.data.images.new(name, w, h, alpha=False, float_buffer=True)
    img.colorspace_settings.name = "Non-Color"
    img.pixels.foreach_set(np.concatenate([rgb, np.ones((h, w, 1), np.float32)], -1).astype(np.float32).ravel())
    return img


DN = {}


def denoise(rgb, normal):
    """Intel Open Image Denoise through the compositor, with the baked normals as a guide so it keeps edges."""
    size = rgb.shape[0]
    if "scene" not in DN:
        sc = bpy.data.scenes.new("denoise")
        sc.render.engine = "BLENDER_WORKBENCH"
        sc.render.resolution_percentage = 100
        sc.view_settings.view_transform = "Standard"
        tree = bpy.data.node_groups.new("denoise_comp", "CompositorNodeTree")
        sc.compositing_node_group = tree
        tree.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
        DN.update(scene=sc, tree=tree)
    sc, tree = DN["scene"], DN["tree"]
    sc.render.resolution_x = sc.render.resolution_y = size
    for n in list(tree.nodes):
        tree.nodes.remove(n)
    img_c = float_image("dn_colour", rgb)
    img_n = float_image("dn_normal", normal * 2.0 - 1.0)
    img_a = float_image("dn_albedo", np.full_like(rgb, 0.8))
    nodes = [tree.nodes.new("CompositorNodeImage") for _ in range(3)]
    for node, img in zip(nodes, (img_c, img_n, img_a)):
        node.image = img
    dn = tree.nodes.new("CompositorNodeDenoise")
    if "HDR" in dn.inputs:
        dn.inputs["HDR"].default_value = True
    out = tree.nodes.new("NodeGroupOutput")
    tree.links.new(nodes[0].outputs["Image"], dn.inputs["Image"])
    tree.links.new(nodes[1].outputs["Image"], dn.inputs["Normal"])
    tree.links.new(nodes[2].outputs["Image"], dn.inputs["Albedo"])
    tree.links.new(dn.outputs["Image"], out.inputs[0])
    sc.render.image_settings.file_format = "OPEN_EXR"
    sc.render.image_settings.color_depth = "32"
    path = os.path.join(GEN, "denoised.exr")
    sc.render.filepath = path
    t0 = time.time()
    with bpy.context.temp_override(scene=sc):
        bpy.ops.render.render(write_still=True, scene=sc.name)
    res = bpy.data.images.load(path, check_existing=False)
    px = np.empty(size * size * 4, np.float32)
    res.pixels.foreach_get(px)
    for img in (img_c, img_n, img_a, res):
        bpy.data.images.remove(img)
    hb.log(f"denoised in {time.time() - t0:.0f}s")
    return np.maximum(px.reshape(size, size, 4)[..., :3], 0.0)


def save_jpg(rgb01, path, quality=92):
    """Write values already in 0..1 (and already encoded) as an 8-bit JPEG, untouched by colour management."""
    h, w, _ = rgb01.shape
    img = bpy.data.images.new("out_" + os.path.basename(path), w, h, alpha=False, float_buffer=False)
    img.colorspace_settings.name = "Non-Color"
    img.pixels.foreach_set(np.concatenate([np.clip(rgb01, 0, 1), np.ones((h, w, 1), np.float32)], -1).astype(np.float32).ravel())
    img.filepath_raw = path
    img.file_format = "JPEG"
    try:
        img.save(quality=quality)
    except TypeError:
        img.save()
    bpy.data.images.remove(img)
    hb.log("saved", os.path.basename(path), f"{os.path.getsize(path) / 1024:.0f} KB")


def srgb_encode(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(np.maximum(x, 1e-8), 1 / 2.4) - 0.055)


def encode(rgb, mask, name, mono=False):
    """Lightmaps go out as sRGB-encoded JPEGs of light / scale; the page multiplies the scale back."""
    if mono:
        rgb = np.repeat((rgb * np.array([0.2126, 0.7152, 0.0722], np.float32)).sum(-1, keepdims=True), 3, -1)
    peak = rgb.max(-1)
    scale = float(max(np.percentile(peak[mask], 99.8), 1e-4))
    save_jpg(srgb_encode(rgb / scale).astype(np.float32), os.path.join(OUT, name))
    return round(scale, 5)


t_bake = time.time()
room.data.uv_layers.active = room.data.uv_layers["Bake"]
normal = bake("normal")
mask = normal.sum(-1) > 0.01
hb.log(f"lightmap coverage {mask.mean() * 100:.1f}% of the atlas")
lightmaps = {}
set_state(sun=True, sky=SKY)
day = denoise(bake("day"), normal)
lightmaps["day"] = {"file": "lm_day.jpg", "scale": encode(day, mask, "lm_day.jpg")}
vertex_attr("_vl_day", bake_vertex("day") / lightmaps["day"]["scale"])
set_state(sky=NIGHT_SKY_STRENGTH, night=True)
night = denoise(bake("night"), normal)
lightmaps["night"] = {"file": "lm_night.jpg", "scale": encode(night, mask, "lm_night.jpg")}
vertex_attr("_vl_night", bake_vertex("night") / lightmaps["night"]["scale"])
lightmaps["lamps"] = []
v_lamps = []
for g in sorted(GROUPS):
    set_state(groups=(g,), white=True)
    lm = denoise(bake(f"lamp{g}"), normal)
    lightmaps["lamps"].append({"file": f"lm_lamp{g}.jpg", "scale": encode(lm, mask, f"lm_lamp{g}.jpg", mono=True)})
    v_lamps.append(luminance(bake_vertex(f"lamp{g}")) / lightmaps["lamps"][g]["scale"])
# groups 0-2 in one vector, the desk lamp (3) in a second
vertex_attr("_vl_lamps", np.stack(v_lamps[:3], -1))
vertex_attr("_vl_lamps2", np.stack([v_lamps[3], np.zeros_like(v_lamps[3]), np.zeros_like(v_lamps[3])], -1))
detail.data.color_attributes.remove(detail.data.color_attributes["vl_bake"])
hb.log(f"all lightmaps in {time.time() - t_bake:.0f}s:", lightmaps)
set_state(sun=True, sky=SKY)

# --------------------------------------------------------------------------------------------- web materials


def _find_image(socket, depth=0):
    if not socket.is_linked or depth > 5:
        return None
    node = socket.links[0].from_node
    if node.type == "TEX_IMAGE":
        return node
    for inp in node.inputs:
        found = _find_image(inp, depth + 1)
        if found:
            return found
    return None


def save_texture(img, path, px, alpha):
    """Resize (never up) and write an albedo texture for the page."""
    cp = img.copy()
    w, h = cp.size
    if max(w, h) > px:
        cp.scale(px, max(1, int(h * px / w)))
    cp.filepath_raw = path
    cp.file_format = "PNG" if alpha else "JPEG"
    try:
        cp.save(quality=88)
    except TypeError:
        cp.save()
    bpy.data.images.remove(cp)


TEX_DONE = {}


def web_material(m):
    if m.get("web"):
        spec = json.loads(m["web"])
        if spec["kind"] == "tex":
            src, px = spec.pop("src"), int(spec.pop("px"))
            key = (src, px)
            if key not in TEX_DONE:
                name = f"{os.path.splitext(os.path.basename(src))[0]}_{px}.jpg"
                img = bpy.data.images.load(src, check_existing=False)
                save_texture(img, os.path.join(TEX, name), px, False)
                bpy.data.images.remove(img)
                TEX_DONE[key] = name
            spec["map"] = "tex/" + TEX_DONE[key]
        return spec
    # an imported model: its own colour texture
    bsdf = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None) if m.use_nodes else None
    if bsdf is None:
        return {"kind": "solid", "color": [0.6, 0.6, 0.6], "spec": 0.0, "rough": 0.8}
    tex = _find_image(bsdf.inputs["Base Color"])
    alpha = bsdf.inputs["Alpha"].is_linked
    spec = {"kind": "asset", "spec": 0.05, "rough": 0.6}
    if "light" in m.name.lower() and "lamp" in m.name.lower():
        spec["glow"] = {"group": 3}  # the desk lamp's bulb
    if tex and tex.image:
        px = int(m.get("px", 1024))
        name = f"{m.name}_{px}.{'png' if alpha else 'jpg'}"
        if name not in TEX_DONE.values():
            save_texture(tex.image, os.path.join(TEX, name), px, alpha)
            TEX_DONE[(m.name, px)] = name
        spec["map"] = "tex/" + name
        spec["mul"] = [1, 1, 1]
        spec["add"] = [0, 0, 0]
        if alpha:
            spec["alphaTest"] = 0.5
    else:
        c = bsdf.inputs["Base Color"].default_value
        spec.update(kind="solid", color=[round(c[0], 4), round(c[1], 4), round(c[2], 4)])
    return spec


# ---------------------------------------------------------------------------------------------- hero parts


def split_part(obj, part, name):
    me = obj.data
    vals = np.empty(len(me.polygons), np.int32)
    me.attributes["part"].data.foreach_get("value", vals)
    sel = vals == part
    if not sel.any():
        return None
    me.vertices.foreach_set("select", np.zeros(len(me.vertices), bool))
    me.edges.foreach_set("select", np.zeros(len(me.edges), bool))
    me.polygons.foreach_set("select", sel)
    for p in me.polygons:
        if p.select:
            for v in p.vertices:
                me.vertices[v].select = True
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_mode(type="FACE")
    bpy.ops.mesh.separate(type="SELECTED")
    bpy.ops.object.mode_set(mode="OBJECT")
    new = next(o for o in bpy.context.selected_objects if o is not obj)
    new.name = name
    new.data.name = name
    return new


heroes = {}
for bid, b in kit.books.items():
    o = split_part(room, b["part"], f"hero_{bid}")
    if o:
        heroes[bid] = o
hb.log("hero parts:", list(heroes))
# small things the mochi can knock over: each its own mesh, moved on the page
for pid, p in kit.props.items():
    o = split_part(room, p["part"], f"prop_{pid}")
    if o:
        heroes[f"prop_{pid}"] = o
hb.log("movable parts:", list(heroes))
# the walls and ceiling that close the room in first person: the page shows them with the camera inside
closure = split_part(room, O.CLOSURE, "closure")
if closure:
    heroes["closure"] = closure

# ------------------------------------------------------------------------------------------------- preview


def preview_material(spec, name, vertex=False):
    """What the page will draw, as an emission shader: albedo x (day light x scale), the light read from the
    lightmap or, on the detail mesh, from the vertices."""
    mat = bpy.data.materials.new(("pvv_" if vertex else "pv_") + name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
    lit = nt.nodes.new("ShaderNodeVectorMath")
    lit.operation = "SCALE"
    lit.inputs["Scale"].default_value = PV_SCALE
    if vertex:
        at = nt.nodes.new("ShaderNodeAttribute")
        at.attribute_type = "GEOMETRY"
        at.attribute_name = "_vl_day"
        sq = nt.nodes.new("ShaderNodeVectorMath")
        sq.operation = "MULTIPLY"
        nt.links.new(at.outputs["Vector"], sq.inputs[0])
        nt.links.new(at.outputs["Vector"], sq.inputs[1])
        nt.links.new(sq.outputs["Vector"], lit.inputs[0])
    else:
        uv1 = nt.nodes.new("ShaderNodeUVMap")
        uv1.uv_map = "Bake"
        lmn = nt.nodes.new("ShaderNodeTexImage")
        lmn.image = PV_LM
        nt.links.new(uv1.outputs["UV"], lmn.inputs["Vector"])
        nt.links.new(lmn.outputs["Color"], lit.inputs[0])
    if spec.get("map"):
        uv0 = nt.nodes.new("ShaderNodeUVMap")
        uv0.uv_map = "UVMap"
        tx = nt.nodes.new("ShaderNodeTexImage")
        tx.image = bpy.data.images.load(os.path.join(OUT, spec["map"]), check_existing=True)
        tx.image.colorspace_settings.name = "sRGB"
        nt.links.new(uv0.outputs["UV"], tx.inputs["Vector"])
        ma = nt.nodes.new("ShaderNodeVectorMath")
        ma.operation = "MULTIPLY_ADD"
        ma.inputs[1].default_value = spec.get("mul", [1, 1, 1])
        ma.inputs[2].default_value = spec.get("add", [0, 0, 0])
        nt.links.new(tx.outputs["Color"], ma.inputs[0])
        albedo = ma.outputs["Vector"]
    else:
        rgb = nt.nodes.new("ShaderNodeRGB")
        rgb.outputs[0].default_value = (*spec.get("color", [0.5, 0.5, 0.5]), 1)
        albedo = rgb.outputs[0]
    if spec["kind"] == "cap":
        nt.links.new(albedo, em.inputs["Color"])
        return mat
    mul = nt.nodes.new("ShaderNodeVectorMath")
    mul.operation = "MULTIPLY"
    nt.links.new(albedo, mul.inputs[0])
    nt.links.new(lit.outputs["Vector"], mul.inputs[1])
    nt.links.new(mul.outputs["Vector"], em.inputs["Color"])
    return mat


export_objs = [room, detail] + list(heroes.values())
specs = {}
for o in export_objs:
    for s in o.material_slots:
        m = s.material
        if m and m.name not in specs:
            specs[m.name] = web_material(m)
hb.log(f"{len(specs)} web materials, {len(set(TEX_DONE.values()))} textures")

PV_LM = bpy.data.images.load(os.path.join(OUT, "lm_day.jpg"), check_existing=False)
PV_LM.colorspace_settings.name = "sRGB"
PV_SCALE = lightmaps["day"]["scale"]
originals = {}
for o in export_objs:
    originals[o.name] = [s.material for s in o.material_slots]
    for i, s in enumerate(o.material_slots):
        o.data.materials[i] = preview_material(specs[s.material.name], s.material.name, vertex=o is detail)
hidden.hide_render = True
if closure:
    closure.hide_render = True  # the previews look in from outside, as the room view does
for o in scene.objects:
    if o.type == "LIGHT":
        o.hide_render = True
world = bpy.data.worlds.new("pv_world")
world.use_nodes = True
next(n for n in world.node_tree.nodes if n.type == "BACKGROUND").inputs["Color"].default_value = (0.62, 0.72, 0.82, 1)
scene.world = world
scene.cycles.samples = 16
scene.cycles.use_denoising = False
neutral_view()
render_views("preview", ["front", "main", "desk", "shelf", "tv", "corner", "cabinet"], res=(1440, 900))

# -------------------------------------------------------------------------------------------------- export

# Every object gets a bare material named after its source material (the page only needs the name). Rename each
# source once: materials are shared between the objects (room, detail, hero books), and renaming per object
# would rename them again ("pages__src__src") and hand the next object a wrong name.
source_names = {}
for o in export_objs:
    for m in originals[o.name]:
        source_names.setdefault(m.as_pointer(), (m, m.name))
for m, name in source_names.values():
    m.name = name + "__src"
for o in export_objs:
    for i, m in enumerate(originals[o.name]):
        name = source_names[m.as_pointer()][1]
        bare = bpy.data.materials.get(name) or bpy.data.materials.new(name)
        bare.use_nodes = False
        o.data.materials[i] = bare
    for name in [a.name for a in o.data.attributes if a.name in ("tw", "part") or (a.name.startswith("_") and not a.name.startswith("_vl_"))]:
        o.data.attributes.remove(o.data.attributes[name])
    names = [l.name for l in o.data.uv_layers]
    assert names == (["UVMap"] if o is detail else ["UVMap", "Bake"]), (o.name, names)

bpy.ops.object.select_all(action="DESELECT")
for o in export_objs:
    o.hide_render = False
    o.select_set(True)
bpy.context.view_layer.objects.active = room
glb = os.path.join(OUT, "office.glb")
bpy.ops.export_scene.gltf(
    filepath=glb,
    export_format="GLB",
    use_selection=True,
    export_apply=False,
    export_materials="EXPORT",
    export_texcoords=True,
    export_normals=True,
    export_attributes=True,  # the detail mesh's baked light: _vl_day, _vl_night, _vl_lamps
    export_vertex_color="NONE",
    export_tangents=False,
    export_cameras=False,
    export_lights=False,
    export_yup=True,
    export_draco_mesh_compression_enable=True,
    export_draco_mesh_compression_level=7,
    export_draco_position_quantization=15,
    export_draco_normal_quantization=10,
    export_draco_texcoord_quantization=14,
    export_draco_generic_quantization=12,
)
hb.log("exported", glb, f"{os.path.getsize(glb) / 1e6:.1f} MB")

# -------------------------------------------------------------------------------------------------- manifest


write_manifest(lightmaps, specs)
hb.log(f"all done in {time.time() - t_all:.0f}s")
