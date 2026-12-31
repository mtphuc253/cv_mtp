"""The office: the one room of the 3D portfolio. Shell, furniture and props with real (Poly Haven, CC0) textures,
plus everything the web page needs to know about it (screens, hero books, hotspots, walking obstacles).

Runs inside Blender (see build_office.py). Blender metres: x east, y north, z up; the room's inside is
x 6..12, y 5..10. The camera looks from the south-east, so the north and west walls are full height and the east
and south walls are cut low.

Every material carries a 'web' description (JSON) of how the page draws it: the page multiplies a real albedo
texture (UV0, tiled at real-world scale) by baked lightmaps (UV1), so surfaces stay sharp up close while the
lighting stays soft and physically baked.
"""

import json
import math
import os
import random
from contextlib import contextmanager

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

import furn
import hb

X0, Y0, X1, Y1 = 6.0, 5.0, 12.0, 10.0
H = 2.7
T = 0.24  # wall thickness
CUT_E = 1.05  # east wall, cut for the cutaway view
CUT_S = 0.45  # south wall, cut lower still (it is closest to the camera)
WIN = (7.5, 10.5, 0.95, 2.3)  # north window: x0, x1, z0, z1
DOOR = (8.3, 9.7)  # gap in the south wall
CLOSURE = 90  # exported part: the walls and ceiling that close the room for the first-person view
DESK_Z = 0.75
PI = math.pi

FONTS = ["C:/Windows/Fonts/GeorgiaPro-Bold.ttf", "C:/Windows/Fonts/georgiab.ttf", "C:/Windows/Fonts/BOOKOSB.TTF"]


# --------------------------------------------------------------------------------------------- colour helpers


def _lin(v):
    v = np.asarray(v, dtype=np.float64)
    return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)


def hexlin(h):
    """'#rrggbb' (what a designer picks) -> linear RGB (what shaders and Blender use)."""
    h = h.lstrip("#")
    return tuple(round(float(_lin(int(h[i : i + 2], 16) / 255)), 5) for i in (0, 2, 4))


def image_mean(path):
    """Average linear colour of an sRGB image file."""
    img = bpy.data.images.load(path, check_existing=False)
    img.colorspace_settings.name = "Non-Color"
    img.scale(64, 64)
    px = np.empty(64 * 64 * 4, np.float32)
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    return tuple(round(float(x), 5) for x in _lin(px.reshape(-1, 4)[:, :3]).mean(axis=0))


# ------------------------------------------------------------------------------------------------- UV0 mapping

_AXES = {0: (1, 2), 1: (0, 2), 2: (0, 1)}  # dominant normal axis -> the two axes in the face's plane


def box_uv(obj, rng):
    """'UVMap' by box projection in the object's current coordinates, at each material's real-world tile size.
    Materials with a grain ('u' or 'v': the image axis the wood grain / planks run along) get it laid along the
    object's longest side, so a desk top or a shelf plank looks cut from one board."""
    me = obj.data
    if not me.polygons:
        return
    uvl = me.uv_layers.new(name="UVMap")
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    ext = co.max(0) - co.min(0)
    ou, ov = rng.random(), rng.random()
    lv = np.empty(len(me.loops), np.int32)
    me.loops.foreach_get("vertex_index", lv)
    uv = np.zeros((len(me.loops), 2))
    mats = me.materials
    for p in me.polygons:
        k = int(np.argmax(np.abs(np.array(p.normal))))
        a, b = _AXES[k]
        mat = mats[p.material_index] if len(mats) else None
        tile = float(mat.get("tile", 1.0)) if mat else 1.0
        grain = mat.get("grain", "") if mat else ""
        if grain:
            long_ax, short_ax = (a, b) if ext[a] >= ext[b] else (b, a)
            ua, va = (short_ax, long_ax) if grain == "v" else (long_ax, short_ax)
        else:
            ua, va = a, b  # on walls b is z, so the texture stands upright
        idx = list(p.loop_indices)
        c = co[lv[idx]]
        uv[idx, 0] = c[:, ua] / tile + ou
        uv[idx, 1] = c[:, va] / tile + ov
    uvl.data.foreach_set("uv", uv.ravel())


# ------------------------------------------------------------------------------------------------------ kit


class OfficeKit(furn.Kit):
    def __init__(self, root):
        super().__init__(root)
        self.uv_rng = random.Random(5)
        self.screens = {}  # id -> world corners (bl, br, tr, tl)
        self.books = {}  # id -> pose and look of a hero book
        self.vlit = None  # force baked light into the vertices (True) or the lightmap (False); None: decide by shape
        # What the mochi bumps into, in 3D: oriented boxes with a bottom and a top. `walk`: it can stand on top
        # (jump onto the desk, a chair, the side table). The desk's top only spans 0.72-0.75 m, so it walks under.
        self.colliders = []
        self.props = {}  # id -> a small thing the mochi can knock over (exported as its own mesh)
        self.lamps = []  # lamps you can switch and dim when you walk up to them

    def box3(self, cx, cy, hx, hy, z0, z1, rot=0.0, walk=False, kind="prop"):
        """A collider: centre, half extents along its own axes, turned by rot (radians) about z."""
        self.colliders.append({"c": [round(cx, 4), round(cy, 4)], "h": [round(hx, 4), round(hy, 4)], "a": round(rot, 5), "z": [round(z0, 4), round(z1, 4)], "walk": bool(walk), "kind": kind})

    def box3_local(self, cx, cy, rot, ox, oy, hx, hy, z0, z1, walk=False, kind="prop"):
        """A collider placed in a turned piece of furniture's own frame (offset ox, oy from its centre)."""
        c, s = math.cos(rot), math.sin(rot)
        self.box3(cx + ox * c - oy * s, cy + ox * s + oy * c, hx, hy, z0, z1, rot, walk, kind)

    def obs(self, x0, y0, x1, y1, kind="prop", z0=0.0, z1=3.0, walk=False):
        furn.Kit.obs(self, x0, y0, x1, y1, kind)
        self.box3((x0 + x1) / 2, (y0 + y1) / 2, abs(x1 - x0) / 2, abs(y1 - y0) / 2, z0, z1, 0.0, walk, kind)

    def add(self, obj, hidden=False):
        furn.Kit.add(self, obj, hidden)
        if self.vlit is not None and obj.get("vlit") is None:
            obj["vlit"] = self.vlit
        if obj.type == "MESH" and obj.data.uv_layers.get("UVMap") is None:
            box_uv(obj, self.uv_rng)
        return obj

    # ---------------------------------------------------------------- materials
    def texm(self, key, tid, tile, color=None, detail=1.0, rough=0.6, grain="", spec=0.0, px=1024, src=None):
        """Albedo = texture * mul + add, with mul/add chosen so the average colour is `color` (default: the
        texture's own) and the texture's variation is kept at `detail` strength (1 = as photographed)."""
        if src is None:
            folder = os.path.join(self.root, "textures", tid)
            files = sorted(os.listdir(folder), reverse=True)  # *_2k sorts before *_1k
            src = next(os.path.join(folder, f) for f in files if "_diff" in f)
        mean = image_mean(src)
        target = color if color is not None else mean
        scale = [t / max(m, 1e-4) for t, m in zip(target, mean)]
        mul = [round(s * detail, 5) for s in scale]
        add = [round(s * m * (1 - detail), 5) for s, m in zip(scale, mean)]
        mat = bpy.data.materials.new(key)
        mat.use_nodes = True
        nt = mat.node_tree
        bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
        uvn = nt.nodes.new("ShaderNodeUVMap")
        uvn.uv_map = "UVMap"
        img = nt.nodes.new("ShaderNodeTexImage")
        img.image = bpy.data.images.load(src, check_existing=True)
        img.image.colorspace_settings.name = "sRGB"
        nt.links.new(uvn.outputs["UV"], img.inputs["Vector"])
        ma = nt.nodes.new("ShaderNodeVectorMath")
        ma.operation = "MULTIPLY_ADD"
        ma.inputs[1].default_value = mul
        ma.inputs[2].default_value = add
        nt.links.new(img.outputs["Color"], ma.inputs[0])
        nt.links.new(ma.outputs["Vector"], bsdf.inputs["Base Color"])
        bsdf.inputs["Roughness"].default_value = rough
        mat["tile"] = float(tile)
        mat["grain"] = grain
        mat["web"] = json.dumps({"kind": "tex", "src": src, "px": px, "mul": mul, "add": add, "spec": spec, "rough": rough})
        self.m[key] = mat
        return mat

    def solidm(self, key, color, rough=0.6, spec=0.0, kind="solid", **extra):
        # Metallic stays 0 in Blender: the lightmaps are diffuse light, a metal would bake black.
        mat = hb.make_material(key, color, rough, 0.0)
        mat["web"] = json.dumps({"kind": kind, "color": list(color), "spec": spec, "rough": rough, **extra})
        self.m[key] = mat
        return mat

    # ---------------------------------------------------------------- shapes
    def rslab(self, cx, cy, z0, z1, w, d, r, mat, rot=0.0, edge=0.0015, name="rslab"):
        """Slab with rounded corners in plan (a desk pad, a monitor foot, a laptop), edges softened."""
        seg = furn._seg(6)
        r = max(0.0005, min(r, w / 2 - 1e-4, d / 2 - 1e-4))
        pts = []
        for ccx, ccy, a0 in ((w / 2 - r, d / 2 - r, 0), (-w / 2 + r, d / 2 - r, 90), (-w / 2 + r, -d / 2 + r, 180), (w / 2 - r, -d / 2 + r, 270)):
            for i in range(seg + 1):
                a = math.radians(a0 + 90 * i / seg)
                pts.append((ccx + r * math.cos(a), ccy + r * math.sin(a)))
        bm = bmesh.new()
        bottom = [bm.verts.new((x, y, z0)) for x, y in pts]
        face = bm.faces.new(bottom)
        ext = bmesh.ops.extrude_face_region(bm, geom=[face])
        for v in ext["geom"]:
            if isinstance(v, bmesh.types.BMVert):
                v.co.z = z1
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        if edge > 0.0004 and edge < (z1 - z0) / 2:
            rims = [e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-6]
            bmesh.ops.bevel(bm, geom=rims, offset=edge, offset_type="OFFSET", segments=2, profile=0.5, affect="EDGES")
        m = Matrix.Translation((cx, cy, 0)) @ Matrix.Rotation(rot, 4, "Z")
        for v in bm.verts:
            v.co = m @ v.co
        return self.add(self._obj(name, bm, mat, sharp_deg=50))

    def ellcyl(self, a, b, y0, y1, mat, seg=20, name="ellcyl"):
        """Elliptic cylinder along y (semi-axes a in x, b in z), centred on x = z = 0: a book's rounded spine."""
        seg = furn._seg(seg)
        bm = bmesh.new()
        rings = []
        for y in (y0, y1):
            rings.append([bm.verts.new((a * math.cos(2 * PI * i / seg), y, b * math.sin(2 * PI * i / seg))) for i in range(seg)])
        for i in range(seg):
            j = (i + 1) % seg
            bm.faces.new((rings[0][i], rings[0][j], rings[1][j], rings[1][i]))
        bm.faces.new(rings[0])
        bm.faces.new(list(reversed(rings[1])))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        return self.add(self._obj(name, bm, mat, sharp_deg=60))

    def text(self, body, size, mat, frame, depth=0.0004, align="CENTER"):
        """Raised lettering (gold foil on a book). `frame` maps the text's own axes (x reading direction, y up,
        z out of the surface) into place."""
        cu = bpy.data.curves.new("txt", "FONT")
        cu.body = body
        font = next((f for f in FONTS if os.path.exists(f)), None)
        if font:
            cu.font = bpy.data.fonts.load(font, check_existing=True)
        cu.size = size
        cu.align_x = align
        cu.align_y = "CENTER"
        cu.extrude = depth / 2
        cu.resolution_u = 3
        ob = bpy.data.objects.new("txt", cu)
        bpy.context.scene.collection.objects.link(ob)
        bpy.context.view_layer.update()
        dg = bpy.context.evaluated_depsgraph_get()
        me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
        bpy.data.objects.remove(ob)
        bpy.data.curves.remove(cu)
        me.transform(frame @ Matrix.Translation((0, 0, depth / 2)))
        me.materials.clear()
        me.materials.append(self.mat(mat))
        for p in me.polygons:
            p.use_smooth = False
        obj = hb._link(bpy.data.objects.new("title", me))
        return self.add(obj)

    def asset2(self, mid, loc, rot=0.0, height=None, width=None, depth=None, scale=None, max_tris=12000, keep=None, caps=None, collide=None, px=1024, anchor="base", walk=False):
        """Poly Haven model, leaf cut-outs kept (the page alpha-tests them), glass dropped. `collide` adds its
        bounding box as a collider (a number pads it); `walk`: the mochi can stand on its top."""
        obj = hb.import_asset(self.root, mid, alpha_policy="cutout", max_tris=max_tris, keep=keep, caps=caps)
        hb.place(obj, loc, rot, height=height, width=width, depth=depth, scale=scale, anchor=anchor)
        for s in obj.material_slots:
            if s.material:
                s.material["px"] = max(int(s.material.get("px", 0)), px)
        self.add(obj)
        if collide is not None:
            mn, mx = hb.asset_bounds(obj)
            pad = collide if isinstance(collide, (int, float)) and not isinstance(collide, bool) else 0.0
            self.obs(mn.x - pad, mn.y - pad, mx.x + pad, mx.y + pad, z0=mn.z, z1=mx.z, walk=walk)
        return obj

    def transform(self, objs, m):
        for o in objs:
            o.data.transform(m)
            o.data.update()

    def since(self, before):
        return self.rooms[self.cur][before:]


@contextmanager
def stamp(kit, tw=None, part=None, vlit=None):
    """Lightmap texel weight / exported part / vertex lighting for everything added inside the block."""
    old = (kit.tw, kit.part, kit.vlit)
    if tw is not None:
        kit.tw = tw
    if part is not None:
        kit.part = part
    if vlit is not None:
        kit.vlit = vlit
    try:
        yield
    finally:
        kit.tw, kit.part, kit.vlit = old


# --------------------------------------------------------------------------------------------------- materials

BOOK_COLOURS = ["#5e3129", "#2a3447", "#34463b", "#7a6446", "#4f3036", "#262628", "#6b4a33", "#46535a", "#b3a27f", "#d9d0bd", "#8c8577", "#58603f", "#9b4b32", "#e6e1d4"]
HERO_BOOKS = {  # id: cloth colour, title on the spine/cover
    "about": ("#1f3150", "ABOUT ME"),
    "skills": ("#7a2e22", "SKILLS"),
    "education": ("#24493a", "EDUCATION"),
    "contact": ("#9a6a22", "CONTACT"),
}


def pages_texture(path, size=512, seed=3):
    """Page edges seen from the top / fore-edge of a closed book: fine lines of slightly different paper."""
    rng = np.random.default_rng(seed)
    rows = 0.9 + 0.06 * rng.standard_normal(size)
    rows = np.convolve(rows, [0.25, 0.5, 0.25], mode="same")
    img = np.ones((size, size, 3), np.float32) * np.array([0.93, 0.91, 0.86], np.float32)
    img *= rows[:, None, None]
    img *= (1 + 0.015 * rng.standard_normal((size, size, 1))).astype(np.float32)
    img = np.clip(img, 0, 1)
    im = bpy.data.images.new("pages_tex", size, size, alpha=False)
    im.pixels.foreach_set(np.concatenate([img, np.ones((size, size, 1), np.float32)], -1).ravel())
    im.filepath_raw = path
    im.file_format = "JPEG"
    im.save()
    bpy.data.images.remove(im)
    return path


def make_materials(kit, gen_dir):
    t, s = kit.texm, kit.solidm
    # shell
    t("floor", "oak_wood_planks", 2.2, rough=0.45, grain="u", spec=0.06, px=2048)
    t("wall", "painted_plaster_wall", 2.6, color=hexlin("#e8e2d6"), detail=0.45, rough=0.9, px=1024)
    # the outside of the cut walls: flat like the cut, a shade darker (no light reaches it in the bake)
    s("wall_ext", hexlin("#d9d3c7"), 1.0, kind="cap")
    s("cap", hexlin("#ece7dd"), 1.0, kind="cap")
    s("slab", hexlin("#cfc8bb"), 1.0, kind="cap")
    s("window_frame", hexlin("#26272a"), 0.4, spec=0.15)
    t("sill", "white_oak_veneer", 1.2, rough=0.5, grain="v", spec=0.05)
    s("grass", hexlin("#6f8a4e"), 1.0)
    # wood
    t("walnut", "walnut_veneer", 1.1, rough=0.42, grain="v", spec=0.07, px=2048)
    t("walnut_dark", "walnut_veneer", 1.1, color=hexlin("#4a3326"), rough=0.45, grain="v", spec=0.06)
    t("oak", "white_oak_veneer", 1.1, rough=0.5, grain="v", spec=0.05)
    # fabrics
    t("rug_main", "poly_wool_herringbone", 0.7, color=hexlin("#b3a895"), rough=1.0, px=1024)
    t("rug_round", "knitted_fleece", 0.5, color=hexlin("#8f8576"), rough=1.0, px=1024)
    t("chair_fabric", "poly_wool_herringbone", 0.35, color=hexlin("#3b3d42"), rough=1.0, px=1024)
    t("curtain", "rough_linen", 0.6, color=hexlin("#e6dfd1"), detail=0.8, rough=1.0, px=1024)
    t("desk_felt", "knitted_fleece", 0.3, color=hexlin("#3a3b3f"), rough=1.0, px=1024)
    t("leather_tan", "fabric_leather_01", 0.5, rough=0.55, spec=0.05)
    # books: one linen weave, many colours
    for i, c in enumerate(BOOK_COLOURS):
        t(f"cloth_{i}", "rough_linen", 0.14, color=hexlin(c), detail=0.9, rough=0.9, px=1024)
    for bid, (c, _) in HERO_BOOKS.items():
        t(f"cloth_{bid}", "rough_linen", 0.14, color=hexlin(c), detail=0.9, rough=0.9, px=1024)
    t("book_leather", "brown_leather", 0.3, color=hexlin("#5b3a24"), rough=0.6, spec=0.04)
    t("pages", "pages", 0.05, rough=0.9, px=512, src=pages_texture(os.path.join(gen_dir, "pages.jpg")))
    s("gold_foil", hexlin("#c9a15a"), 0.35, spec=0.35)
    # electronics / metals / ceramics
    s("mon_body", hexlin("#161618"), 0.45, spec=0.12)
    s("mon_back", hexlin("#d9d9d6"), 0.5, spec=0.08)
    s("alu", hexlin("#a9abad"), 0.35, spec=0.25)
    s("alu_dark", hexlin("#56585c"), 0.35, spec=0.2)
    s("keycap", hexlin("#e9e8e4"), 0.55, spec=0.05)
    s("keycap_grey", hexlin("#8d8f93"), 0.55, spec=0.05)
    s("black_metal", hexlin("#1c1c1e"), 0.4, spec=0.18)
    s("black_plastic", hexlin("#141416"), 0.45, spec=0.12)
    s("rubber", hexlin("#121212"), 0.9)
    s("screen", hexlin("#060708"), 0.08, spec=1.0, kind="screen")
    s("ceramic_white", hexlin("#ebe8e1"), 0.3, spec=0.12)
    s("ceramic_sand", hexlin("#c9b293"), 0.45, spec=0.08)
    s("coffee", hexlin("#2a170c"), 0.15, spec=0.3)
    s("brass", hexlin("#b08a46"), 0.3, spec=0.3)
    s("bin_mesh", hexlin("#2a2b2d"), 0.5, spec=0.1)
    # lamps: the shade is lit by the lightmap, and glows when its lamp group is on
    for key, group in (("shade_floor", 0), ("shade_table", 1), ("shade_ceiling", 2)):
        m = s(key, hexlin("#efe3cc"), 0.8, kind="shade", group=group, emit=list(hexlin("#ffd9a8")))
        bsdf = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        bsdf.inputs["Emission Color"].default_value = (*hexlin("#ffd9a8"), 1)
        bsdf.inputs["Emission Strength"].default_value = 0.0


# ------------------------------------------------------------------------------------------------------- shell


def _assign(obj, mat, pred):
    """Give the faces matching pred(centre, normal) a second material."""
    me = obj.data
    me.materials.append(mat)
    idx = len(me.materials) - 1
    for p in me.polygons:
        if pred(p.center, p.normal):
            p.material_index = idx


def _wall(kit, x0, y0, x1, y1, z0, z1, hidden=False, outer=None, ends=()):
    """One wall block. The faces on the `outer` side ('+x', '-y'...) get the exterior paint; the top and the
    `ends` (where the dollhouse cut or the door opening exposes the wall's section) get the flat cap colour."""
    o = kit.box(x0, y0, z0, x1, y1, z1, "wall", r=0, seg=1, name="wall", hidden=hidden)
    if hidden:
        return o

    def facing(side):
        ax = "xyz".index(side[1])
        sgn = 1 if side[0] == "+" else -1
        return lambda c, n: n[ax] * sgn > 0.9

    _assign(o, kit.mat("cap"), lambda c, n: n.z > 0.9 or any(facing(e)(c, n) for e in ends))
    if outer:
        _assign(o, kit.mat("wall_ext"), facing(outer))
    return o


def _panel(kit, corners, mat, name):
    """One flat face; it faces the side from which its corners run counter-clockwise."""
    bm = bmesh.new()
    bm.faces.new([bm.verts.new(c) for c in corners])
    return kit.add(kit._obj(name, bm, mat, smooth=False))


def closure_decor(kit, e):
    """A few plain things on the walls and ceiling that only the first-person view sees: a picture over the TV, a
    door in the doorway with a picture beside it, and the two ceiling lights (they glow with the ceiling group)."""
    # east wall, over the TV (faces west: the model faces -y, -90 deg turns it to -x)
    kit.asset2("hanging_picture_frame_02", (X1 - e - 0.016, 7.9, 1.74), rot=-90, width=0.7, max_tris=4000, px=1024, anchor="centre")
    # south wall: a door standing in the opening, in a painted frame (faces north, into the room)
    y = Y0 + e + 0.002
    dx0, dx1, dh = 8.54, 9.46, 2.04
    kit.box(dx0, y, 0.004, dx1, y + 0.04, dh, "oak", r=0.004, seg=2, name="door")
    for a, b, z0, z1 in ((dx0 - 0.065, dx0, 0.004, dh + 0.065), (dx1, dx1 + 0.065, 0.004, dh + 0.065), (dx0, dx1, dh, dh + 0.065)):
        kit.box(a, y, z0, b, y + 0.016, z1, "sill", r=0.003, seg=2, name="door_casing")
    # the handle: a rose on the door and a lever reaching towards its middle
    kit.box(dx1 - 0.125, y + 0.04, 1.0, dx1 - 0.075, y + 0.048, 1.08, "alu", r=0.003, seg=2, name="door_rose")
    kit.box(dx1 - 0.2, y + 0.048, 1.028, dx1 - 0.09, y + 0.07, 1.052, "alu", r=0.006, seg=2, name="door_lever")
    kit.asset2("fancy_picture_frame_01", (7.15, Y0 + e + 0.01, 1.52), rot=180, width=0.55, max_tris=4000, px=1024, anchor="centre")
    kit.asset2("hanging_picture_frame_01", (10.75, Y0 + e + 0.006, 1.5), rot=180, height=0.62, max_tris=4000, px=1024, anchor="centre")
    # ceiling lights, flush, over the two fill lamps of the ceiling group
    for x in (7.9, 10.1):
        kit.cyl(x, 7.5, H - e - 0.025, H - e, 0.19, "shade_ceiling", seg=40, name="ceiling_light")


def build_shell(kit):
    kit.room("office")
    wx0, wx1, wz0, wz1 = WIN
    # The corners where a full wall meets a cut one are separate posts with flat cap faces: the part of the full wall
    # that stands inside the cut-away one (hidden, shading the room) bakes black, so it shows as the cut's section.
    # The same goes for the floor under the south wall, seen in the doorway.
    with stamp(kit, tw=0.7):
        fl = kit.box(X0 - T, Y0, -0.15, X1 + T, Y1 + T, 0.0, "floor", r=0, seg=1, name="floor")
        _assign(fl, kit.mat("slab"), lambda c, n: n.z < 0.9)
        kit.box(X0 - T, Y0 - T, -0.15, X1 + T, Y0, 0.0, "slab", r=0, seg=1, name="floor_edge")
    with stamp(kit, tw=0.45):
        # north wall, full height, window
        for (a, b, z0, z1) in ((X0 - T, wx0, 0, H), (wx0, wx1, 0, wz0), (wx0, wx1, wz1, H), (wx1, X1, 0, H)):
            _wall(kit, a, Y1, b, Y1 + T, z0, z1)
        _wall(kit, X1, Y1, X1 + T, Y1 + T, 0, H, ends=("+x", "-y"))
        # west wall, full height
        _wall(kit, X0 - T, Y0, X0, Y1, 0, H)
        _wall(kit, X0 - T, Y0 - T, X0, Y0, 0, H, ends=("-y", "+x"))
        # east wall: cut low, the rest only shades the room
        _wall(kit, X1, Y0, X1 + T, Y1, 0, CUT_E, outer="+x")
        _wall(kit, X1, Y0 - T, X1 + T, Y0, 0, CUT_E, outer="+x", ends=("-y", "-x"))
        _wall(kit, X1, Y0 - T, X1 + T, Y1 + T, CUT_E, H, hidden=True)
        # south wall with the door gap
        for a, b, jamb in ((X0, DOOR[0], "+x"), (DOOR[1], X1, "-x")):
            _wall(kit, a, Y0 - T, b, Y0, 0, CUT_S, outer="-y", ends=(jamb,))
        _wall(kit, X0 - T, Y0 - T, X1 + T, Y0, CUT_S, H, hidden=True)
        _wall(kit, DOOR[0], Y0 - T, DOOR[1], Y0, 0, CUT_S, hidden=True)  # a closed door, for the light only
    # ceiling and lawn: lighting only
    kit.box(X0 - T, Y0 - T, H, X1 + T, Y1 + T, H + 0.2, "cap", r=0, seg=1, name="ceiling", hidden=True)
    kit.box(X0 - 30, Y0 - 30, -0.36, X1 + 30, Y1 + 30, -0.15, "grass", r=0, seg=1, name="lawn", hidden=True)
    # Seen through the mochi's eyes the room is closed: the cut-away parts of the east and south walls, the shut
    # doorway and the ceiling, as single faces turned into the room, 2 mm in front of the boxes above that shade
    # it. They make their own node ("closure", part CLOSURE) that the page shows only with the camera inside the
    # room; from outside they face away anyway. A coarse lightmap: light changes slowly across them.
    e = 0.002
    with stamp(kit, tw=0.12, part=CLOSURE):
        _panel(kit, ((X1 - e, Y1, CUT_E), (X1 - e, Y0, CUT_E), (X1 - e, Y0, H), (X1 - e, Y1, H)), "wall", "closure_e")
        _panel(kit, ((X1, Y0 + e, CUT_S), (X0, Y0 + e, CUT_S), (X0, Y0 + e, H), (X1, Y0 + e, H)), "wall", "closure_s")
        _panel(kit, ((DOOR[1], Y0 + e, 0), (DOOR[0], Y0 + e, 0), (DOOR[0], Y0 + e, CUT_S), (DOOR[1], Y0 + e, CUT_S)), "wall", "closure_door")
        _panel(kit, ((X0, Y0, H - e), (X0, Y1, H - e), (X1, Y1, H - e), (X1, Y0, H - e)), "wall", "closure_top")
    with stamp(kit, tw=0.6, part=CLOSURE):
        closure_decor(kit, e)
    # window: frame, mullion, transom, sill. No two faces may share a plane where they overlap, or the page's depth
    # test flickers between them: the uprights sit 2 mm behind the rails' faces where they cross, and the sill stands
    # 3 mm proud of the wall it rests on.
    fw, y_mid = 0.05, Y1 + T / 2
    with stamp(kit, tw=0.8):
        def bar(a, b, z0, z1, d=0.045):
            kit.box(a, y_mid - d, z0, b, y_mid + d, z1, "window_frame", r=0.003, seg=2, name="win")
        bar(wx0, wx1, wz0, wz0 + fw)
        bar(wx0, wx1, wz1 - fw, wz1)
        bar(wx0, wx0 + fw, wz0, wz1, d=0.043)
        bar(wx1 - fw, wx1, wz0, wz1, d=0.043)
        for xm in (wx0 + (wx1 - wx0) / 3, wx0 + 2 * (wx1 - wx0) / 3):
            bar(xm - fw / 2, xm + fw / 2, wz0, wz1, d=0.043)
        bar(wx0, wx1, wz0 + 0.9 * (wz1 - wz0) - fw / 2 - 0.25, wz0 + 0.9 * (wz1 - wz0) + fw / 2 - 0.25)
        kit.box(wx0 - 0.05, Y1 - 0.035, wz0 - 0.03, wx1 + 0.05, Y1 + T / 2, wz0 + 0.003, "sill", r=0.004, seg=2, name="sill")
    # walls block walking (the door is closed)
    kit.obs(X0 - T, Y1, X1 + T, Y1 + T, "wall", z1=H)
    kit.obs(X0 - T, Y0 - T, X0, Y1, "wall", z1=H)
    kit.obs(X1, Y0 - T, X1 + T, Y1, "wall", z1=H)
    kit.obs(X0, Y0 - T, X1, Y0, "wall", z1=H)


# ----------------------------------------------------------------------------------------------- furniture


def book(kit, *args, **kwargs):
    """A book carries its light in its vertices, all parts alike (hero books still go to the lightmap)."""
    with stamp(kit, vlit=True):
        return _book(kit, *args, **kwargs)


def _book(kit, origin, u, v, W, Hb, Tb, cloth, title=None, title_on="spine", bands=False, rng=None):
    """A hardcover book: two boards, a rounded spine, a page block. `origin` is the middle of the spine's outer
    surface; u runs from the spine to the fore-edge, v to the top; the front cover faces n = u x v.
    Built in the book's own frame (x=u, y=v, z=n), so its textures follow it."""
    u, v = Vector(u).normalized(), Vector(v).normalized()
    n = u.cross(v)
    before = len(kit.rooms[kit.cur])
    tc, ov, a = 0.0024, 0.0032, 0.007
    kit.box(a * 0.6, -Hb / 2, Tb / 2 - tc, W, Hb / 2, Tb / 2, cloth, r=0.001, seg=1, name="board")
    kit.box(a * 0.6, -Hb / 2, -Tb / 2, W, Hb / 2, -Tb / 2 + tc, cloth, r=0.001, seg=1, name="board")
    sp = kit.ellcyl(a, Tb / 2, -Hb / 2, Hb / 2, cloth, seg=14, name="spine")
    kit.transform([sp], Matrix.Translation((a, 0, 0)))
    kit.box(a * 0.5, -Hb / 2 + ov, -Tb / 2 + tc, W - ov, Hb / 2 - ov, Tb / 2 - tc, "pages", r=0.0006, seg=1, name="pages")
    if title and title_on == "spine":
        # reads top to bottom, letters' tops towards the front cover
        size = min(Tb * 0.42, 0.024)
        frame = Matrix(((0, 0, -1, -0.00015), (-1, 0, 0, Hb * 0.12), (0, 1, 0, 0), (0, 0, 0, 1)))
        kit.text(title, size, "gold_foil", frame)
        for zb in (Hb * 0.12 + Hb * 0.3, Hb * 0.12 - Hb * 0.3):
            kit.box(-0.0006, zb - 0.0008, -Tb * 0.3, 0.0004, zb + 0.0008, Tb * 0.3, "gold_foil", r=0, seg=1, name="band")
    elif title and title_on == "cover":
        frame = Matrix(((1, 0, 0, W * 0.53), (0, 1, 0, Hb * 0.16), (0, 0, 1, Tb / 2), (0, 0, 0, 1)))
        kit.text(title, min(W * 0.11, 0.02), "gold_foil", frame)
        for yb in (Hb * 0.16 + 0.03, Hb * 0.16 - 0.03):
            kit.box(W * 0.53 - W * 0.3, yb - 0.0007, Tb / 2, W * 0.53 + W * 0.3, yb + 0.0007, Tb / 2 + 0.0004, "gold_foil", r=0, seg=1, name="rule")
    elif bands:
        # a generic book: two foil bands and a short title block on the spine
        r = rng or kit.rng
        for zb in (Hb * 0.36, Hb * 0.3, -Hb * 0.33):
            kit.box(-0.0005, zb - 0.0012, -Tb * 0.32, 0.0005, zb + 0.0012, Tb * 0.32, "gold_foil", r=0, seg=1, name="band")
        ln = Hb * r.uniform(0.18, 0.32)
        kit.box(-0.0005, Hb * 0.05 - ln / 2, -Tb * 0.12, 0.0005, Hb * 0.05 + ln / 2, Tb * 0.12, "gold_foil", r=0, seg=1, name="title")
    parts = kit.since(before)
    M = Matrix(((u.x, v.x, n.x, origin[0]), (u.y, v.y, n.y, origin[1]), (u.z, v.z, n.z, origin[2]), (0, 0, 0, 1)))
    kit.transform(parts, M)
    return parts


def hero_book(kit, bid, origin, u, v, W, Hb, Tb, title_on, part):
    colour, title = HERO_BOOKS[bid]
    with stamp(kit, tw=2.2, part=part):
        book(kit, origin, u, v, W, Hb, Tb, f"cloth_{bid}", title=title, title_on=title_on)
    u, v = Vector(u).normalized(), Vector(v).normalized()
    n = u.cross(v)
    centre = Vector(origin) + u * (W / 2)
    kit.books[bid] = {
        "centre": list(centre),
        "u": list(u),
        "v": list(v),
        "n": list(n),
        "size": [W, Hb, Tb],
        "color": colour,
        "title": title,
        "part": part,
    }
    return centre


def keyboard(kit, cx, cy, z, w=0.355, d=0.122):
    with stamp(kit, tw=2.0):
        kit.rslab(cx, cy, z, z + 0.011, w, d, 0.008, "alu", edge=0.002, name="kb_case")
        pitch = 0.0188
        cap = pitch - 0.0024
        rows = [
            [1] * 14 + [1.5],  # esc .. backspace style, 15 keys on a 75% board
            [1.5] + [1] * 12 + [1.5],
            [1.75] + [1] * 11 + [2.25],
            [2.25] + [1] * 10 + [1.75, 1],
            [1.25, 1.25, 1.25, 6.25, 1, 1, 1, 1],
        ]
        top = cy + d / 2 - 0.012
        x_left = cx - w / 2 + 0.01
        for ri, row in enumerate(rows):
            x = x_left
            yk = top - ri * pitch - pitch / 2
            for ki, units in enumerate(row):
                kw = units * pitch - 0.0024
                grey = (ri == 0 and ki == 0) or (ri == 2 and ki == len(row) - 1) or (ri == 4 and units != 6.25)
                kit.box(x, yk - cap / 2, z + 0.011, x + kw, yk + cap / 2, z + 0.019 - 0.0006 * ri, "keycap_grey" if grey else "keycap", r=0.0022, seg=2, name="key")
                x += units * pitch


def monitor(kit, mid, cx, y, z, w=0.62, h=0.36, rot=0.0):
    """Thin-bezel monitor, back at y, screen facing south before turning by rot (radians, about its stand)."""
    before = len(kit.rooms[kit.cur])
    zb = z + 0.115
    with stamp(kit, tw=2.0):
        panel = kit.box(cx - w / 2, y - 0.011, zb, cx + w / 2, y, zb + h, "mon_body", r=0.004, seg=2, name="panel")
        panel["keep"] = 1  # the screen hides most of its front: the build's cull would delete the bezel with it
        sy = y - 0.0122  # 1.2 mm proud of the panel, so the depth test never mixes them up
        scr = kit.quad((cx - w / 2 + 0.006, sy, zb + 0.019), (cx + w / 2 - 0.006, sy, zb + 0.019), (cx + w / 2 - 0.006, sy, zb + h - 0.006), (cx - w / 2 + 0.006, sy, zb + h - 0.006), "screen", "screen")
        kit.box(cx - w * 0.33, y - 0.001, zb + h * 0.18, cx + w * 0.33, y + 0.03, zb + h * 0.82, "mon_back", r=0.012, seg=3, name="back")
        kit.box(cx - 0.03, y + 0.022, z + 0.01, cx + 0.03, y + 0.042, zb + h * 0.58, "alu", r=0.006, seg=2, name="neck")
        kit.rslab(cx, y + 0.02, z, z + 0.011, 0.25, 0.19, 0.035, "alu", name="foot")
    parts = kit.since(before)
    kit._rotate(parts, cx, y, rot)
    kit.screens[mid] = [list(scr.data.vertices[i].co) for i in range(4)]
    kit.obs(cx - w / 2, y - 0.12, cx + w / 2, y + 0.12, z0=z, z1=zb + h)


def tv(kit, tid, cx, cy, z, w=0.82, h=0.47, rot=0.0):
    """Television on a pedestal stand, built facing south, turned by rot about its stand."""
    before = len(kit.rooms[kit.cur])
    zb = z + 0.085
    with stamp(kit, tw=2.0):
        panel = kit.box(cx - w / 2, cy - 0.012, zb, cx + w / 2, cy + 0.006, zb + h, "mon_body", r=0.004, seg=2, name="tv_panel")
        panel["keep"] = 1  # as for the monitors: the cull must not delete the bezel behind the screen
        sy = cy - 0.0132
        scr = kit.quad((cx - w / 2 + 0.008, sy, zb + 0.012), (cx + w / 2 - 0.008, sy, zb + 0.012), (cx + w / 2 - 0.008, sy, zb + h - 0.008), (cx - w / 2 + 0.008, sy, zb + h - 0.008), "screen", "tv_screen")
        kit.box(cx - w * 0.36, cy + 0.005, zb + h * 0.12, cx + w * 0.36, cy + 0.045, zb + h * 0.78, "black_plastic", r=0.012, seg=3, name="tv_back")
        kit.box(cx - 0.035, cy + 0.0, z + 0.01, cx + 0.035, cy + 0.03, zb + 0.14, "alu_dark", r=0.006, seg=2, name="tv_neck")
        kit.rslab(cx, cy + 0.012, z, z + 0.012, 0.26, 0.16, 0.03, "alu_dark", name="tv_foot")
    parts = kit.since(before)
    kit._rotate(parts, cx, cy, rot)
    kit.screens[tid] = [list(scr.data.vertices[i].co) for i in range(4)]
    # the panel and its back only: the foot is lower than a step, so the mochi can stand right in front of it
    kit.box3_local(cx, cy, rot, 0.0, 0.016, w / 2 + 0.01, 0.032, z + 0.012, zb + h)


def desk(kit, x0, y0, w, d, h):
    t = 0.032
    with stamp(kit, tw=1.6):
        kit.box(x0, y0, h - t, x0 + w, y0 + d, h, "walnut", r=0.003, seg=2, name="desk_top")
    foot = 0.02  # stands on the rug (0.012 thick), its top clear of the rug's
    with stamp(kit, tw=0.9):
        for lx in (x0 + 0.07, x0 + w - 0.07):
            for ly in (y0 + 0.06, y0 + d - 0.06):
                kit.box(lx - 0.018, ly - 0.018, foot, lx + 0.018, ly + 0.018, h - t, "black_metal", r=0.003, seg=2, name="leg")
            kit.box(lx - 0.02, y0 + 0.04, 0.0, lx + 0.02, y0 + d - 0.04, foot, "black_metal", r=0.002, seg=1, name="foot")
            kit.box(lx - 0.016, y0 + 0.06, h - t - 0.05, lx + 0.016, y0 + d - 0.06, h - t, "black_metal", r=0.002, seg=1, name="rail")
        kit.box(x0 + 0.09, y0 + d - 0.2, h - t - 0.1, x0 + w - 0.09, y0 + d - 0.07, h - t - 0.005, "black_metal", r=0.004, seg=2, name="cable_tray")
    # the mochi walks under the top between the leg frames, and can jump up onto it
    kit.obs(x0, y0, x0 + w, y0 + d, "desk", z0=h - t, z1=h, walk=True)
    for lx in (x0 + 0.07, x0 + w - 0.07):
        kit.obs(lx - 0.025, y0 + 0.04, lx + 0.025, y0 + d - 0.04, "desk", z0=0.0, z1=h - t)
    kit.obs(x0 + 0.09, y0 + d - 0.2, x0 + w - 0.09, y0 + d - 0.07, "desk", z0=h - t - 0.1, z1=h - t)


def office_chair(kit, cx, cy, rot):
    before = len(kit.rooms[kit.cur])
    with stamp(kit, tw=1.0):
        kit.cyl(cx, cy, 0.06, 0.1, 0.035, "black_plastic", seg=20, name="hub")
        kit.cyl(cx, cy, 0.1, 0.42, 0.024, "alu", seg=20, name="gas")
        kit.cyl(cx, cy, 0.26, 0.36, 0.03, "black_plastic", seg=20, name="gas_cover")
        for i in range(5):
            a = 2 * PI * i / 5 + PI / 10
            ex, ey = cx + 0.31 * math.cos(a), cy + 0.31 * math.sin(a)
            kit.rod((cx, cy, 0.075), (ex, ey, 0.065), 0.019, "black_plastic", seg=12, name="star")
            kit.ellipsoid(ex, ey, 0.03, 0.03, 0.03, 0.028, "rubber", seg=16, rings=10, name="caster")
            kit.cyl(ex, ey, 0.03, 0.065, 0.008, "alu", seg=10, name="caster_stem")
        kit.box(cx - 0.2, cy - 0.15, 0.42, cx + 0.2, cy + 0.15, 0.45, "black_plastic", r=0.006, seg=2, name="seat_plate")
        kit.box(cx - 0.255, cy - 0.245, 0.44, cx + 0.255, cy + 0.235, 0.52, "chair_fabric", r=0.035, seg=4, name="seat")
        kit.box(cx - 0.04, cy + 0.2, 0.45, cx + 0.04, cy + 0.26, 0.62, "black_plastic", r=0.012, seg=2, name="spine")
        back = kit.box(cx - 0.235, cy + 0.215, 0.58, cx + 0.235, cy + 0.285, 1.08, "chair_fabric", r=0.03, seg=4, name="back")
        hb_ = kit.box(cx - 0.17, cy + 0.235, 1.09, cx + 0.17, cy + 0.285, 1.2, "chair_fabric", r=0.022, seg=3, name="headrest")
        for o in (back, hb_):
            m = Matrix.Translation((cx, cy + 0.25, 0.58)) @ Matrix.Rotation(-0.16, 4, "X") @ Matrix.Translation((-cx, -(cy + 0.25), -0.58))
            o.data.transform(m)
        for sx in (-1, 1):
            kit.box(cx + sx * 0.275 - 0.012, cy + 0.02, 0.46, cx + sx * 0.275 + 0.012, cy + 0.08, 0.66, "black_plastic", r=0.006, seg=2, name="arm_post")
            kit.box(cx + sx * 0.275 - 0.035, cy - 0.12, 0.655, cx + sx * 0.275 + 0.035, cy + 0.14, 0.685, "black_plastic", r=0.012, seg=3, name="arm_pad")
    kit._rotate(kit.since(before), cx, cy, rot)
    # the seat (stand on it) over the base, and the back, which leans back as it rises
    kit.box3_local(cx, cy, rot, 0.0, -0.005, 0.255, 0.24, 0.0, 0.52, walk=True, kind="chair")
    # the backrest stands above the seat: below it there is only the base, which the seat's box covers
    kit.box3_local(cx, cy, rot, 0.0, 0.3, 0.235, 0.09, 0.52, 1.2, kind="chair")


def mug(kit, cx, cy, z, mat="ceramic_white"):
    kit.lathe(cx, cy, [(0.0, z), (0.034, z), (0.037, z + 0.004), (0.04, z + 0.02), (0.041, z + 0.092), (0.037, z + 0.093), (0.036, z + 0.02), (0.0, z + 0.015)], mat, seg=32, name="mug")
    kit.cyl(cx, cy, z + 0.07, z + 0.075, 0.0365, "coffee", seg=32, name="coffee")
    pts = [(cx + 0.04 + 0.024 * math.sin(t), cy, z + 0.048 + 0.026 * math.cos(t)) for t in np.linspace(0.15, PI - 0.15, 9)]
    for p0, p1 in zip(pts[:-1], pts[1:]):
        kit.rod(p0, p1, 0.0055, mat, seg=10, name="handle")


def lampshade(kit, cx, cy, z0, z1, r, r_top, mat, seg):
    """A drum shade seen from any side: the outer wall, an inner wall facing in (one-sided faces are culled, so
    without it the far side vanishes and the shade looks like a half shell), and a diffuser closing the top. The
    bottom stays open for the light."""
    kit.cyl(cx, cy, z0, z1, r, mat, r_top=r_top, seg=seg, name="shade", cap=False)
    inner = kit.cyl(cx, cy, z0, z1, r - 0.002, mat, r_top=r_top - 0.002, seg=seg, name="shade_inner", cap=False)
    bm = bmesh.new()
    bm.from_mesh(inner.data)
    bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    bm.to_mesh(inner.data)
    bm.free()
    inner.data.update()
    kit.cyl(cx, cy, z1 - 0.006, z1 - 0.002, r_top - 0.003, mat, seg=seg, name="shade_top")


def lamp_table(kit, cx, cy, z, h=0.42, shade_r=0.14):
    with stamp(kit, tw=1.2):
        kit.lathe(cx, cy, [(0.0, z), (0.075, z), (0.09, z + 0.05), (0.085, z + 0.14), (0.05, z + h * 0.55), (0.016, z + h * 0.62), (0.012, z + h * 0.8)], "ceramic_sand", seg=36, name="lamp_body")
        lampshade(kit, cx, cy, z + h * 0.6, z + h, shade_r, shade_r * 0.82, "shade_table", 40)
    hb.add_light("POINT", "table_lamp", (cx, cy, z + h * 0.78), 32, color=(1.0, 0.8, 0.55), size=0.05)
    kit.obs(cx - shade_r, cy - shade_r, cx + shade_r, cy + shade_r, z0=z, z1=z + h)
    kit.lamps.append({"id": "table", "label": "Table lamp", "group": 1, "pos": [cx, cy, z + h * 0.8], "reach": 1.15})


def lamp_floor(kit, cx, cy, h=1.58, shade_r=0.21):
    with stamp(kit, tw=1.0):
        kit.cyl(cx, cy, 0, 0.022, 0.15, "black_metal", seg=40, name="lamp_base")
        kit.cyl(cx, cy, 0.022, h - 0.3, 0.011, "brass", seg=16, name="lamp_pole")
        lampshade(kit, cx, cy, h - 0.33, h, shade_r, shade_r * 0.78, "shade_floor", 48)
    hb.add_light("POINT", "floor_lamp", (cx, cy, h - 0.16), 75, color=(1.0, 0.78, 0.5), size=0.08)
    kit.obs(cx - 0.17, cy - 0.17, cx + 0.17, cy + 0.17, z1=h)
    kit.lamps.append({"id": "floor", "label": "Floor lamp", "group": 0, "pos": [cx, cy, h - 0.16], "reach": 1.05})


def curtain(kit, x0, x1, y, z0, z1, folds):
    """A pleated linen panel hanging on the room side of the north wall (plane y). The pleats open up a little
    towards the hem; the weave is mapped along the cloth (arc length) and down it, at the fabric's real scale."""
    mat = kit.mat("curtain")
    tile = float(mat.get("tile", 1.0))
    cols, rows = folds * 8, 16
    bm = bmesh.new()
    uvl = bm.loops.layers.uv.new("UVMap")
    grid, uv_of = [], {}
    for j in range(rows + 1):
        t = j / rows  # 0 at the hem
        z = z0 + (z1 - z0) * t
        depth = 0.055 * (1.0 + 0.4 * (1 - t) ** 2)
        row, arc, prev = [], 0.0, None
        for i in range(cols + 1):
            s = i / cols
            p = Vector((x0 + (x1 - x0) * s, y - depth * (0.5 + 0.5 * math.sin(s * folds * 2 * math.pi)), z))
            if prev is not None:
                arc += (p - prev).length
            prev = p
            vert = bm.verts.new(p)
            uv_of[vert] = (arc / tile, z / tile)
            row.append(vert)
        grid.append(row)
    for j in range(rows):
        for i in range(cols):
            f = bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
            f.smooth = True
            for loop in f.loops:
                loop[uvl].uv = uv_of[loop.vert]
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    # the room side must be the front
    if sum(f.normal.y for f in bm.faces) > 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    me = bpy.data.meshes.new("curtain")
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    with stamp(kit, vlit=True):
        kit.add(hb._link(bpy.data.objects.new("curtain", me)))


# --------------------------------------------------------------------------------------------------- bookcase


SHELF = {"x": X0, "d": 0.34, "y0": 6.8, "y1": 9.05, "h": 2.1, "rows": 5, "plinth": 0.06, "t": 0.025}


def bookcase(kit):
    """Walnut bookcase against the west wall, two bays, five rows. Spines face east, into the room."""
    S = SHELF
    xb, xf = S["x"], S["x"] + S["d"]
    y0, y1, hgt, t = S["y0"], S["y1"], S["h"], S["t"]
    ymid = (y0 + y1) / 2
    with stamp(kit, tw=1.0):
        for ya, yb in ((y0, y0 + t), (ymid - t / 2, ymid + t / 2), (y1 - t, y1)):
            kit.box(xb, ya, 0, xf, yb, hgt, "walnut", r=0.002, seg=2, name="side")
        kit.box(xb, y0 + t, 0, xb + 0.012, y1 - t, hgt, "walnut_dark", r=0, seg=1, name="back")
        kit.box(xb + 0.012, y0 + t, 0, xf - 0.02, y1 - t, S["plinth"], "walnut_dark", r=0.002, seg=1, name="plinth")
        inner = (hgt - S["plinth"] - t * (S["rows"] + 1)) / S["rows"]
        zs = []
        for i in range(S["rows"] + 1):
            z = S["plinth"] + i * (inner + t)
            for ya, yb in ((y0 + t, ymid - t / 2), (ymid + t / 2, y1 - t)):
                kit.box(xb + 0.012, ya, z, xf, yb, z + t, "walnut", r=0.002, seg=2, name="plank")
            zs.append(z + t)
    kit.obs(xb, y0, xf, y1, "shelf", z1=hgt)
    return zs[:-1], inner, (y0 + t, ymid - t / 2), (ymid + t / 2, y1 - t)


def shelf_books(kit, ya, yb, z, maxh, plan, rng):
    """Fill one shelf compartment from south (ya) to north (yb) following `plan`: a list of
    ('books', length) | ('hero', id, part) | ('stack', n) | ('lean', ) | ('asset', mid, kwargs, width) | ('gap', length)."""
    S = SHELF
    x_spine = S["x"] + S["d"] - 0.012
    y = ya + 0.008
    u, v = (-1, 0, 0), (0, 0, 1)
    out = {}
    for item in plan:
        kind = item[0]
        if kind == "books":
            end = min(yb - 0.006, y + item[1])
            while True:
                Tb = rng.uniform(0.017, 0.042)
                if y + Tb > end:
                    break
                Hb = rng.uniform(0.62, 0.92) * maxh
                W = min(S["d"] - 0.03, Hb * rng.uniform(0.62, 0.74))
                cloth = "book_leather" if rng.random() < 0.1 else f"cloth_{rng.randrange(len(BOOK_COLOURS))}"
                xs = x_spine - rng.uniform(0.0, 0.012)
                with stamp(kit, tw=0.9):
                    book(kit, (xs, y + Tb / 2, z + Hb / 2), u, v, W, Hb, Tb, cloth, bands=rng.random() < 0.75, rng=rng)
                y += Tb + rng.uniform(0.0006, 0.0025)
        elif kind == "hero":
            bid, part = item[1], item[2]
            Tb, Hb, W = 0.042, min(0.265, maxh - 0.04), 0.19
            out[bid] = hero_book(kit, bid, (x_spine + 0.014, y + Tb / 2, z + Hb / 2), u, v, W, Hb, Tb, "spine", part)
            y += Tb + 0.003
        elif kind == "stack":
            zz = z
            for i in range(item[1]):
                Tb = rng.uniform(0.022, 0.04)
                W, Hb = rng.uniform(0.15, 0.19), rng.uniform(0.2, 0.25)
                cloth = f"cloth_{rng.randrange(len(BOOK_COLOURS))}"
                with stamp(kit, tw=0.9):
                    book(kit, (x_spine - rng.uniform(0, 0.015), y + Hb / 2, zz + Tb / 2), (-1, 0, 0), (0, -1, 0), W, Hb, Tb, cloth, bands=True, rng=rng)
                zz += Tb
            y += 0.26
        elif kind == "lean":
            # a book standing a little apart, its top resting against the row to the south
            Tb, Hb = 0.03, 0.8 * maxh
            W = min(S["d"] - 0.03, Hb * 0.7)
            gap = Hb * math.sin(0.2) + 0.004
            yb0 = y + gap
            before = len(kit.rooms[kit.cur])
            with stamp(kit, tw=0.9):
                book(kit, (x_spine, yb0 + Tb / 2, z + Hb / 2), u, v, W, Hb, Tb, f"cloth_{rng.randrange(len(BOOK_COLOURS))}", bands=True, rng=rng)
            pivot = (0, yb0 + Tb, z)
            m = Matrix.Translation(pivot) @ Matrix.Rotation(0.2, 4, "X") @ Matrix.Translation((0, -pivot[1], -pivot[2]))
            kit.transform(kit.since(before), m)
            y = yb0 + Tb + 0.02
        elif kind == "asset":
            mid, kw, width = item[1], item[2], item[3]
            fit = kw.pop("fit", False)
            obj = kit.asset2(mid, (S["x"] + S["d"] / 2 + kw.pop("dx", 0.0), y + width / 2, z), **kw)
            if fit:
                # take the room the model really needs, so it never pushes into the books beside it
                mn, mx = hb.asset_bounds(obj)
                shift = y + 0.004 - mn.y
                obj.data.transform(Matrix.Translation((0, shift, 0)))
                obj.data.update()
                y = mx.y + shift + 0.006
            else:
                y += width + 0.02
        elif kind == "gap":
            y += item[1]
    return out


def fill_bookcase(kit, zs, inner, south, north):
    rng = random.Random(21)
    maxh = inner - 0.03
    plans = {
        (0, "s"): [("asset", "wicker_basket_02", {"rot": 90, "height": 0.2, "max_tris": 6000, "px": 512}, 0.36), ("gap", 0.04), ("books", 0.5)],
        (0, "n"): [("books", 0.34), ("asset", "book_encyclopedia_set_01", {"rot": 90, "height": 0.27, "max_tris": 16000, "keep": [f"book{i:02d}" for i in range(1, 13)], "dx": -0.02, "fit": True}, 0.34), ("books", 0.3)],
        (1, "s"): [("books", 0.42), ("lean",), ("gap", 0.05), ("asset", "ceramic_vase_01", {"height": 0.26, "max_tris": 6000, "px": 512}, 0.15), ("gap", 0.03), ("stack", 3)],
        (1, "n"): [("stack", 4), ("books", 0.7)],
        (2, "s"): [("books", 0.34), ("gap", 0.06), ("asset", "Camera_01", {"rot": 90, "width": 0.16, "max_tris": 9000, "px": 512}, 0.2), ("gap", 0.04), ("books", 0.3)],
        (2, "n"): [("books", 0.12), ("hero", "contact", 4), ("books", 0.36), ("gap", 0.05), ("asset", "standing_picture_frame_02", {"rot": 90, "height": 0.24, "max_tris": 4000, "px": 512}, 0.12), ("books", 0.2)],
        (3, "s"): [("books", 0.22), ("hero", "education", 3), ("books", 0.38), ("gap", 0.05), ("asset", "ceramic_vase_03", {"height": 0.3, "max_tris": 6000, "px": 512}, 0.1)],
        (3, "n"): [("asset", "potted_plant_04", {"height": 0.21, "max_tris": 6000, "px": 1024}, 0.16), ("gap", 0.05), ("books", 0.2), ("hero", "skills", 2), ("books", 0.5)],
        (4, "s"): [("stack", 5), ("gap", 0.03), ("books", 0.55)],
        (4, "n"): [("books", 0.55), ("lean",), ("gap", 0.06), ("asset", "standing_picture_frame_01", {"rot": -90, "height": 0.22, "max_tris": 4000, "px": 512}, 0.12)],
    }
    for (row, bay), plan in plans.items():
        ya, yb = south if bay == "s" else north
        shelf_books(kit, ya, yb, zs[row], maxh, plan, rng)


def cabinet_decor(kit, cx, cy):
    """The drawer cabinet's open shelves (it stands 0.8 m wide at (cx, cy), facing south). Its boards, measured on
    the model (scale 0.8 / 1.142): the top of the drawer case, a middle shelf and the top board, each with about
    0.2 m of headroom under the next; above the top board there is only a thin rail, nothing to stand things on.
    The boards run x cx +- 0.375 between the posts, y from cy - 0.15 (front) to cy + 0.16 (back)."""
    s = 0.8 / 1.142
    za, zb, zc = 1.130 * s, 1.451 * s, 1.757 * s
    front = cy - 0.15
    rng = random.Random(7)

    def standing_row(x, x_end, z, h0, h1):
        # spines to the front, covers facing along the row (u: spine to fore-edge = +y, v: up, n = +x)
        while True:
            Tb = rng.uniform(0.018, 0.034)
            if x + Tb > x_end:
                return x
            Hb = rng.uniform(h0, h1)
            W = Hb * rng.uniform(0.66, 0.76)
            cloth = f"cloth_{rng.randrange(len(BOOK_COLOURS))}"
            with stamp(kit, tw=0.9):
                book(kit, (x + Tb / 2, front + 0.012 + rng.uniform(0, 0.01), z + Hb / 2), (0, 1, 0), (0, 0, 1), W, Hb, Tb, cloth, bands=rng.random() < 0.7, rng=rng)
            x += Tb + rng.uniform(0.0006, 0.002)

    def flat_stack(x, z, n):
        # lying flat, spines to the front, front covers up
        for _ in range(n):
            Tb = rng.uniform(0.022, 0.034)
            Hb, W = rng.uniform(0.17, 0.2), rng.uniform(0.12, 0.15)
            cloth = f"cloth_{rng.randrange(len(BOOK_COLOURS))}"
            with stamp(kit, tw=0.9):
                book(kit, (x + rng.uniform(-0.008, 0.008), front + 0.015, z + Tb / 2), (0, 1, 0), (-1, 0, 0), W, Hb, Tb, cloth, bands=True, rng=rng)
            z += Tb
        return z

    # bottom shelf: a row of books, an alarm clock, a low wicker basket
    standing_row(cx - 0.365, cx - 0.17, za, 0.15, 0.185)
    kit.asset2("alarm_clock_01", (cx - 0.07, cy - 0.03, za), rot=-12, height=0.13, max_tris=6000, px=512)
    kit.asset2("wicker_basket_01", (cx + 0.225, cy + 0.005, za), width=0.27, max_tris=6000, px=512)
    # middle shelf: a framed picture, a slim brass vase, a stack of books
    kit.asset2("standing_picture_frame_01", (cx - 0.25, cy + 0.01, zb), rot=CAB_FRAME_ROT, height=0.17, max_tris=4000, px=512)
    kit.asset2("brass_vase_01", (cx - 0.03, cy + 0.02, zb), height=0.17, max_tris=6000, px=512)
    flat_stack(cx + 0.22, zb, 3)
    # top board: the mantel clock and a vase (they stood on the rail before, in the air)
    kit.asset2("mantel_clock_01", (cx + 0.13, cy, zc), width=0.3, max_tris=8000, px=512)
    kit.asset2("ceramic_vase_02", (cx - 0.25, cy + 0.01, zc), height=0.26, max_tris=6000, px=512)
    kit.asset2("potted_plant_04", (cx - 0.09, cy - 0.01, zc), height=0.16, max_tris=5000, px=1024)


CAB_FRAME_ROT = -90


# ------------------------------------------------------------------------------------------------------ build


def hotspot(kit, hid, kind, label, topic, pos, size, face, **extra):
    kit.hotspots.append({"id": hid, "kind": kind, "label": label, "topic": topic, "room": "office", "pos": [round(c, 4) for c in pos], "size": [round(size[0], 4), round(size[1], 4)], "face": [round(face[0], 4), round(face[1], 4)], **extra})


def screen_hotspot(kit, sid, label, topic):
    c = [Vector(p) for p in kit.screens[sid]]
    centre = sum(c, Vector()) / 4
    right = (c[1] - c[0])
    up = (c[3] - c[0])
    normal = right.cross(up).normalized()
    hotspot(kit, sid, "screen", label, topic, centre, (right.length, up.length), (normal.x, normal.y), corners=[[round(x, 4) for x in p] for p in c])


def build(kit):
    kit.room("office")
    build_shell(kit)

    # rugs
    with stamp(kit, tw=0.8):
        kit.rslab(8.85, 8.55, 0.0, 0.012, 3.1, 2.3, 0.02, "rug_main", edge=0.004, name="rug")
        kit.cyl(10.25, 6.55, 0.0, 0.014, 1.0, "rug_round", seg=64, name="rug_round")

    # the desk under the window
    desk(kit, 7.55, 9.08, 2.5, 0.78, DESK_Z)
    monitor(kit, "screen-experience", 8.46, 9.6, DESK_Z, rot=0.12)
    monitor(kit, "screen-projects", 9.16, 9.6, DESK_Z, rot=-0.12)
    with stamp(kit, tw=1.6):
        kit.rslab(8.84, 9.3, DESK_Z, DESK_Z + 0.003, 0.95, 0.34, 0.012, "desk_felt", edge=0.0008, name="desk_pad")
    keyboard(kit, 8.78, 9.28, DESK_Z + 0.003)
    with stamp(kit, tw=1.6):
        kit.ellipsoid(9.15, 9.27, DESK_Z + 0.003, 0.032, 0.058, 0.019, "black_plastic", seg=28, rings=14, name="mouse")
        kit.rslab(9.64, 9.62, DESK_Z, DESK_Z + 0.015, 0.31, 0.215, 0.012, "alu", rot=0.04, edge=0.003, name="laptop")
        with stamp(kit, part=20):
            mug(kit, 9.94, 9.25, DESK_Z)
        kit.props["mug_desk"] = {"part": 20, "base": [9.94, 9.25, DESK_Z], "r": 0.041, "h": 0.093}
    kit.asset2("office_notepads", (9.6, 9.25, DESK_Z), rot=-8, width=0.223, keep=["yellow_pad"], max_tris=2000, px=512)
    kit.asset2("stationery_supplies", (7.8, 9.74, DESK_Z), height=0.084, keep=["pencilcup"], max_tris=2000, px=512)
    kit.asset2("stationery_supplies", (9.62, 9.07 + 0.12, DESK_Z + 0.011), rot=-80, width=0.16, keep=["pen_blue"], max_tris=2000, px=512)
    kit.asset2("potted_plant_04", (9.9, 9.7, DESK_Z), height=0.27, max_tris=9000, px=1024)
    # the arm lamp in the back corner, its head reaching out over the desk towards the keyboard (the model's head
    # points +y; this turns it onto the line from its foot to the keyboard at (8.78, 9.28)); its elbow folds back
    # towards the corner
    lamp_rot = math.degrees(math.atan2(-(8.78 - 7.76), 9.28 - 9.66))
    kit.asset2("desk_lamp_arm_01", (7.76, 9.66, DESK_Z), rot=lamp_rot, height=0.6, max_tris=14000, px=1024)
    a_ = math.radians(lamp_rot)
    hx_, hy_ = 0.01, 0.124  # the bulb, from the model's footprint centre (scaled)
    head = (7.76 + hx_ * math.cos(a_) - hy_ * math.sin(a_), 9.66 + hx_ * math.sin(a_) + hy_ * math.cos(a_))
    hb.add_light("POINT", "desk_lamp", (head[0], head[1], DESK_Z + 0.47), 22, color=(1.0, 0.84, 0.62), size=0.04)
    kit.lamps.append({"id": "desk", "label": "Desk lamp", "group": 3, "pos": [head[0], head[1], DESK_Z + 0.45], "reach": 1.05})
    # what stands on the desk top, in the mochi's way up there
    kit.obs(7.6, 9.5, 7.9, 9.85, z0=DESK_Z, z1=DESK_Z + 0.6)  # lamp foot, arm and head
    kit.obs(7.755, 9.695, 7.845, 9.785, z0=DESK_Z, z1=DESK_Z + 0.09)  # pencil cup
    kit.obs(9.81, 9.61, 9.99, 9.79, z0=DESK_Z, z1=DESK_Z + 0.27)  # plant
    # About me: a book on the desk, cover up, its top towards the window
    a_ang = math.radians(10)
    v_ = (-math.sin(a_ang), math.cos(a_ang), 0.0)
    u_ = (math.cos(a_ang), math.sin(a_ang), 0.0)
    W, Hb, Tb = 0.165, 0.235, 0.03
    cx, cy = 8.04, 9.3
    origin = (cx - u_[0] * W / 2, cy - u_[1] * W / 2, DESK_Z + Tb / 2)
    hero_book(kit, "about", origin, u_, v_, W, Hb, Tb, "cover", 1)
    # beside the book, not on it: the book is lifted off the desk to be read. West of the book, between it and the
    # desk's end, well back from the front edge (y 9.08): the open frame takes about 0.18 m square at this angle.
    kit.asset2("round_spectacles", (7.78, 9.28, DESK_Z), rot=40, width=0.13, max_tris=6000, px=512)
    office_chair(kit, 8.8, 8.45, PI)  # square to the desk
    with stamp(kit, tw=0.8):
        # it stands on the rug (0.012 thick): its inside floor must not share the rug's plane
        rz = 0.012
        kit.lathe(10.28, 9.62, [(0.0, rz), (0.12, rz), (0.135, rz + 0.3), (0.128, rz + 0.3), (0.114, rz + 0.012), (0.0, rz + 0.012)], "bin_mesh", seg=40, name="bin")
    kit.obs(10.13, 9.47, 10.43, 9.77, z1=0.32)

    # window wall
    curtain(kit, 6.92, 7.48, Y1 - 0.06, 0.02, 2.45, 7)
    curtain(kit, 10.52, 10.98, Y1 - 0.06, 0.02, 2.45, 6)
    kit.rod((6.85, Y1 - 0.05, 2.47), (11.05, Y1 - 0.05, 2.47), 0.011, "black_metal", seg=14, name="curtain_rod")
    kit.asset2("potted_plant_01", (6.62, 9.45, 0), height=1.3, max_tris=45000, px=1024, caps={"leaves": 30000, "pebbles": 5000}, collide=-0.1)
    kit.asset2("hanging_picture_frame_03", (6.66, Y1 - 0.016, 1.95), height=0.48, max_tris=6000, px=1024, anchor="centre")
    cabinet = kit.asset2("drawer_cabinet", (11.42, Y1 - 0.18, 0), width=0.8, max_tris=14000, px=1024, collide=True)
    cabinet["vlit"] = False  # broad flat panels: shadows fall across them
    cabinet_decor(kit, 11.42, Y1 - 0.18)
    kit.asset2("wall_clock", (11.42, Y1 - 0.025, 2.12), height=0.32, max_tris=5000, px=512, anchor="centre")

    # bookcase on the west wall
    zs, inner, south, north = bookcase(kit)
    fill_bookcase(kit, zs, inner, south, north)

    # east side: sideboard with the TV, a lamp and a plant
    sb_len = 2.0
    sb_depth = 0.52 * sb_len / 2.44
    kit.asset2("modern_wooden_cabinet", (X1 - sb_depth / 2 - 0.005, 8.3, 0), rot=-90, width=sb_len, max_tris=14000, px=1024, collide=True, walk=True)
    sb_top = 0.68 * sb_len / 2.44
    # square on the sideboard, facing into the room (built facing south, turned to face west)
    tv(kit, "tv-certificates", 11.76, 7.9, sb_top, w=0.84, h=0.48, rot=math.radians(-90))
    lamp_table(kit, 11.75, 9.05, sb_top)
    kit.asset2("calathea_orbifolia_01", (11.76, 8.62, sb_top), keep=["_b"], height=0.3, max_tris=8000, px=1024, collide=-0.04)

    # reading corner
    # the chair faces the side table (the model's seat faces -y, so -75 deg turns it west-south-west, onto the table
    # 1.06 m off); its front edge stays about 0.3 m short of the table
    kit.asset2("mid_century_lounge_chair", (10.38, 6.52, 0), rot=-75, height=1.0, max_tris=10000, px=1024)
    # its seat (stand on it) and its back, measured off the model: the seat runs from the front to just behind
    # the middle at about 0.48 m, the back rises behind it to 1 m
    lounge = math.radians(-75)
    kit.box3_local(10.38, 6.52, lounge, 0.0, -0.245, 0.33, 0.265, 0.0, 0.48, walk=True, kind="chair")
    kit.box3_local(10.38, 6.52, lounge, 0.0, 0.28, 0.43, 0.23, 0.0, 1.0, kind="chair")
    kit.asset2("side_table_01", (9.35, 6.25, 0), height=0.5, max_tris=4000, px=1024, collide=True, walk=True)
    with stamp(kit, tw=1.0, part=21):
        mug(kit, 9.42, 6.32, 0.5, mat="ceramic_sand")
    kit.props["mug_side"] = {"part": 21, "base": [9.42, 6.32, 0.5], "r": 0.041, "h": 0.093}
    lamp_floor(kit, 11.35, 5.75)
    kit.asset2("potted_plant_02", (11.4, 5.35 + 0.08, 0), height=0.75, max_tris=20000, px=1024, caps={"dirt": 3000}, collide=-0.05)

    # lights in the (hidden) ceiling, the third lamp group
    for x in (7.9, 10.1):
        hb.add_light("AREA", f"fill_{x:.0f}", (x, 7.5, H - 0.08), 55, color=(1.0, 0.93, 0.84), size=0.9)

    # where you can do things
    screen_hotspot(kit, "screen-experience", "Experience", "experience")
    screen_hotspot(kit, "screen-projects", "Projects", "projects")
    screen_hotspot(kit, "tv-certificates", "Certificates", "certificates")
    for bid, label in (("about", "About me"), ("skills", "Skills"), ("education", "Education"), ("contact", "Contact")):
        b = kit.books[bid]
        face = (-b["u"][0], -b["u"][1]) if bid != "about" else (0.0, -1.0)
        hotspot(kit, f"book-{bid}", "book", label, bid, b["centre"], (b["size"][2] if bid != "about" else b["size"][0], b["size"][1]), face, book=bid, group=None if bid == "about" else "bookshelf")
    kit.spots.append({"id": "desk", "label": "Desk", "prop": [8.8, 9.4], "stand": [8.8, 7.75], "room": "office", "items": ["screen-experience", "screen-projects", "book-about"]})
    kit.spots.append({"id": "shelf", "label": "Bookshelf", "prop": [6.3, 7.95], "stand": [7.05, 7.95], "room": "office", "items": ["book-skills", "book-education", "book-contact"]})
    kit.spots.append({"id": "tv", "label": "TV", "prop": [11.76, 7.9], "stand": [10.7, 7.9], "room": "office", "items": ["tv-certificates"]})
