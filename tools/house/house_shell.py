"""House shell: floors, walls with openings, ceilings, windows, ground, plus the shared material set."""

import math
import os

import bmesh
import bpy
import numpy as np

import hb

H = 2.7  # wall height
T_IN, T_EX = 0.14, 0.24  # full wall thickness
CUT_S = 0.45  # south (camera-side) wall remnant
CUT_I = 1.05  # partitions that would hide the room behind them
FLOOR_T = 0.15

ROOMS = {
    "library": (0, 5, 6, 10),
    "office": (6, 5, 12, 10),
    "workshop": (12, 5, 18, 10),
    "balcony": (0, 0, 6, 5),
    "hall": (6, 0, 12, 5),
    "living": (12, 0, 18, 5),
}

# (axis, pos, a0, a1, room on the low side, room on the high side, openings, cut)
# openings: (from, to, z0, z1) along the wall; axis 'x' = wall at x=pos running along y; 'y' = wall at y=pos along x.
WALLS = [
    ("x", 0, 5, 10, None, "library", [], None),
    ("x", 6, 5, 10, "library", "office", [(5.35, 6.65, 0, 2.2)], CUT_I),
    ("x", 12, 5, 10, "office", "workshop", [(5.35, 6.65, 0, 2.2)], CUT_I),
    ("x", 18, 5, 10, "workshop", None, [(6.0, 8.4, 0.95, 2.25)], CUT_I),
    ("x", 6, 0, 5, "balcony", "hall", [(1.4, 3.6, 0, 2.3)], CUT_I),
    ("x", 12, 0, 5, "hall", "living", [(1.5, 3.5, 0, 2.3)], CUT_I),
    ("x", 18, 0, 5, "living", None, [(0.7, 4.3, 0.3, 2.4)], CUT_I),
    ("y", 0, 6, 12, None, "hall", [(7.4, 10.6, 0.3, 2.3)], CUT_S),
    ("y", 0, 12, 18, None, "living", [(12.8, 17.2, 0.3, 2.3)], CUT_S),
    ("y", 5, 0, 6, "balcony", "library", [(2.1, 3.9, 0, 2.3)], CUT_I),
    ("y", 5, 6, 12, "hall", "office", [(8.2, 9.8, 0, 2.2)], CUT_I),
    ("y", 5, 12, 18, "living", "workshop", [(14.2, 15.8, 0, 2.2)], CUT_I),
    ("y", 10, 0, 6, "library", None, [(1.6, 4.4, 0.9, 2.25)], None),
    ("y", 10, 6, 12, "office", None, [(7.5, 10.5, 0.8, 2.3)], None),
    ("y", 10, 12, 18, "workshop", None, [(13.2, 16.6, 0.95, 2.25)], None),
]

# Wall paint per room: (material key)
WALL_PAINT = {
    "library": "wall_green",
    "office": "wall_white",
    "workshop": "wall_grey",
    "balcony": "wall_white",
    "hall": "wall_white",
    "living": "wall_sage",
}
FLOOR_MAT = {
    "library": "floor_oak_dark",
    "office": "floor_oak",
    "workshop": "floor_concrete",
    "balcony": "floor_deck",
    "hall": "floor_herring",
    "living": "floor_oak",
}


def make_screen_image(name, kind, w=1024, h=576, seed=3):
    """Small fake UI screenshots (code editor / browser / dashboard) so monitors are not blank."""
    rng = np.random.default_rng(seed)
    img = np.zeros((h, w, 3), dtype=np.float32)
    if kind == "code":
        img[:] = (0.09, 0.1, 0.13)
        img[:, :70] = (0.07, 0.08, 0.1)  # gutter
        img[:34] = (0.13, 0.14, 0.18)  # title bar
        y = 52
        cols = [(0.45, 0.65, 0.95), (0.9, 0.55, 0.4), (0.55, 0.85, 0.55), (0.85, 0.8, 0.45), (0.8, 0.8, 0.85), (0.7, 0.5, 0.9)]
        while y < h - 20:
            indent = 90 + 28 * int(rng.integers(0, 4))
            x = indent
            for _ in range(int(rng.integers(2, 6))):
                ln = int(rng.integers(30, 130))
                c = cols[int(rng.integers(0, len(cols)))]
                img[y : y + 11, x : min(w - 20, x + ln)] = c
                x += ln + 14
                if x > w - 60:
                    break
            y += 24
    elif kind == "browser":
        img[:] = (0.96, 0.96, 0.97)
        img[:40] = (0.88, 0.89, 0.92)
        img[10:30, 80:700] = (1, 1, 1)
        img[40:120] = (0.12, 0.2, 0.38)
        for i in range(3):
            x0 = 60 + i * 300
            img[170:420, x0 : x0 + 260] = (1, 1, 1)
            img[170:290, x0 : x0 + 260] = [(0.95, 0.7, 0.35), (0.45, 0.72, 0.85), (0.55, 0.8, 0.6)][i]
            img[310:322, x0 + 14 : x0 + 200] = (0.25, 0.25, 0.3)
            img[340:350, x0 + 14 : x0 + 230] = (0.7, 0.7, 0.75)
            img[362:372, x0 + 14 : x0 + 180] = (0.7, 0.7, 0.75)
        img[460:520, 60:300] = (0.1, 0.3, 0.55)
    else:  # dashboard
        img[:] = (0.1, 0.12, 0.16)
        img[:34] = (0.14, 0.16, 0.22)
        for i in range(4):
            x0 = 40 + i * 240
            img[70:170, x0 : x0 + 215] = (0.16, 0.19, 0.26)
            img[90:100, x0 + 14 : x0 + 100] = (0.5, 0.55, 0.65)
            img[120:150, x0 + 14 : x0 + 120] = [(0.4, 0.8, 0.6), (0.95, 0.7, 0.35), (0.45, 0.7, 0.95), (0.85, 0.5, 0.6)][i]
        img[200:520, 40:640] = (0.16, 0.19, 0.26)
        xs = np.linspace(60, 620, 40)
        for k, x in enumerate(xs):
            hh = int(70 + 160 * (0.5 + 0.5 * math.sin(k / 4.0)) + rng.integers(0, 40))
            img[500 - hh : 500, int(x) : int(x) + 8] = (0.4, 0.75, 0.95)
        img[200:520, 670:990] = (0.16, 0.19, 0.26)
        for k in range(8):
            img[230 + k * 34 : 244 + k * 34, 690:960 - int(rng.integers(0, 150))] = (0.45, 0.5, 0.6)
    return _to_image(name, img)


def make_poster(name, seed, w=512, h=640):
    """Flat modern art: arches, circles, stripes in a muted palette."""
    rng = np.random.default_rng(seed)
    palettes = [
        [(0.93, 0.87, 0.78), (0.85, 0.52, 0.36), (0.36, 0.45, 0.38), (0.2, 0.25, 0.33)],
        [(0.95, 0.9, 0.84), (0.9, 0.7, 0.45), (0.55, 0.62, 0.5), (0.35, 0.28, 0.25)],
        [(0.9, 0.92, 0.9), (0.4, 0.55, 0.62), (0.88, 0.62, 0.55), (0.18, 0.22, 0.3)],
        [(0.96, 0.93, 0.86), (0.72, 0.38, 0.3), (0.82, 0.74, 0.5), (0.3, 0.4, 0.35)],
    ]
    pal = palettes[seed % len(palettes)]
    img = np.zeros((h, w, 3), dtype=np.float32)
    img[:] = pal[0]
    yy, xx = np.mgrid[0:h, 0:w]
    style = seed % 4
    if style == 0:  # arches
        for i, c in enumerate(pal[1:]):
            cx, r = 130 + i * 130, 110 - i * 14
            m = ((xx - cx) ** 2 + (yy - (330 + i * 40)) ** 2 < r * r) | ((abs(xx - cx) < r) & (yy > 330 + i * 40) & (yy < 560))
            img[m] = c
    elif style == 1:  # sun over hills
        img[(xx - 256) ** 2 + (yy - 230) ** 2 < 120**2] = pal[1]
        img[yy > 380 + 30 * np.sin(xx / 60.0)] = pal[2]
        img[yy > 470 + 20 * np.sin(xx / 45.0 + 1)] = pal[3]
    elif style == 2:  # stripes + circle
        for i in range(6):
            img[60 + i * 85 : 100 + i * 85] = pal[1 + i % 3] if i % 2 == 0 else pal[0]
        img[(xx - 330) ** 2 + (yy - 300) ** 2 < 90**2] = pal[3]
    else:  # blocks
        img[60:300, 60:300] = pal[1]
        img[300:580, 200:450] = pal[2]
        img[60:200, 330:450] = pal[3]
        img[(xx - 160) ** 2 + (yy - 430) ** 2 < 70**2] = pal[3]
    # a thin border mat
    img[:18] = img[-18:] = img[:, :18] = img[:, -18:] = (0.97, 0.96, 0.93)
    return _to_image(name, img)


def _to_image(name, arr):
    h, w, _ = arr.shape
    image = bpy.data.images.new(name, w, h, alpha=False)
    image.colorspace_settings.name = "sRGB"
    rgba = np.concatenate([np.flipud(arr), np.ones((h, w, 1), dtype=np.float32)], axis=-1)
    image.pixels.foreach_set(rgba.ravel())
    image.pack()
    return image


def image_material(name, image, rough=0.6, emission=0.0, uv="UVMap"):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    uvn = nt.nodes.new("ShaderNodeUVMap")
    uvn.uv_map = uv
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = image
    nt.links.new(uvn.outputs["UV"], tex.inputs["Vector"])
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = rough
    if emission > 0:
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emission
        bsdf.inputs["Base Color"].default_value = (0, 0, 0, 1)
        for l in list(nt.links):
            if l.to_socket == bsdf.inputs["Base Color"]:
                nt.links.remove(l)
    return mat


def make_materials(kit):
    s, t, f = kit.solid, kit.tex, kit.fabric
    # floors
    t("floor_oak", "oak_wood_planks", 1.6, tint=(0.95, 0.93, 0.9))
    t("floor_oak_dark", "oak_wood_planks", 1.6, tint=(0.5, 0.42, 0.38))
    t("floor_herring", "herringbone_parquet", 1.2, tint=(1.0, 0.98, 0.95))
    t("floor_concrete", "plastered_wall", 2.4, tint=(0.8, 0.8, 0.8))
    t("floor_deck", "oak_wood_planks", 1.3, tint=(0.62, 0.55, 0.5))
    # walls: clean painted plaster (flat colour reads cleaner than the noisy plaster scans)
    for key, col in {
        "wall_white": (0.93, 0.91, 0.87),
        "wall_sage": (0.56, 0.67, 0.57),
        "wall_green": (0.15, 0.27, 0.23),
        "wall_grey": (0.74, 0.75, 0.76),
        "wall_terra": (0.78, 0.5, 0.38),
        "wall_navy": (0.2, 0.27, 0.4),
        "ext_render": (0.9, 0.88, 0.84),
    }.items():
        s(key, col, 0.92)
    # cut surfaces of the cutaway are shown unlit: emission only, so they stay clean under the ceiling's shade
    s("cap", (0.02, 0.02, 0.02), 1.0, emit=(0.93, 0.91, 0.87), strength=0.32)
    s("slab_side", (0.02, 0.02, 0.02), 1.0, emit=(0.8, 0.77, 0.72), strength=0.3)
    # wood / fabric
    t("oak", "oak_veneer_01", 1.0)
    t("walnut", "oak_veneer_01", 1.0, tint=(0.5, 0.35, 0.27))
    t("walnut_dark", "oak_veneer_01", 1.0, tint=(0.3, 0.21, 0.16))
    t("ash", "ash_veneer", 1.0)
    t("boucle", "curly_teddy_natural", 0.5, tint=(0.97, 0.95, 0.92))
    t("boucle_sage", "ribbed_corduroy", 0.4)
    f("velvet_green", (0.16, 0.34, 0.29))
    f("velvet_mustard", (0.85, 0.58, 0.16))
    f("velvet_blush", (0.9, 0.62, 0.58))
    f("velvet_navy", (0.14, 0.2, 0.34))
    f("linen", (0.88, 0.83, 0.74))
    s("curtain_linen", (0.93, 0.9, 0.84), 0.9, emit=(1.0, 0.95, 0.85), strength=0.18)
    t("chair_fabric", "knitted_fleece", 0.5, tint=(0.9, 0.9, 0.92))
    t("rug_teddy", "curly_teddy_natural", 0.6)
    t("rug_wool", "curly_teddy_natural", 0.7, tint=(0.85, 0.8, 0.72))
    t("rug_blue", "rough_linen", 0.4, tint=(0.85, 0.88, 0.92))
    t("leather", "fabric_leather_02", 0.7)
    t("leather_brown", "brown_leather", 0.7)
    # metals / plastics
    s("black_metal", (0.02, 0.02, 0.022), 0.38, 0.85)
    s("brass", (0.8, 0.6, 0.28), 0.32, 1.0)
    s("steel", (0.62, 0.64, 0.66), 0.35, 1.0)
    s("black_plastic", (0.015, 0.015, 0.017), 0.35)
    s("rubber", (0.03, 0.03, 0.03), 0.9)
    s("kb_white", (0.82, 0.82, 0.8), 0.5)
    s("kb_keys", (0.93, 0.93, 0.92), 0.45)
    s("white_gloss", (0.93, 0.93, 0.92), 0.25)
    s("frame_black", (0.02, 0.02, 0.02), 0.5)
    s("frame_white", (0.94, 0.93, 0.9), 0.5)
    s("frame_oak", (0.7, 0.52, 0.32), 0.5)
    s("window_frame", (0.08, 0.085, 0.09), 0.45, 0.6)
    s("coffee", (0.07, 0.04, 0.025), 0.2)
    s("soil", (0.1, 0.07, 0.05), 1.0)
    s("bark", (0.32, 0.23, 0.17), 0.9)
    s("leaf_a", (0.1, 0.32, 0.12), 0.6)
    s("leaf_b", (0.15, 0.4, 0.15), 0.6)
    s("leaf_c", (0.08, 0.26, 0.11), 0.6)
    s("ceramic_white", (0.93, 0.92, 0.89), 0.35)
    s("ceramic_terra", (0.72, 0.4, 0.28), 0.5)
    s("ceramic_sage", (0.55, 0.66, 0.56), 0.4)
    s("wicker_mat", (0.7, 0.55, 0.34), 0.8)
    s("box_cream", (0.88, 0.83, 0.74), 0.8)
    s("lampshade", (1.0, 0.93, 0.8), 0.7, emit=(1.0, 0.82, 0.55), strength=1.2)
    s("lamp_led", (1, 0.9, 0.7), 0.5, emit=(1.0, 0.85, 0.6), strength=6.0)
    s("paper", (0.95, 0.94, 0.9), 0.8)
    s("grass", (0.32, 0.48, 0.22), 1.0)
    s("soil_ground", (0.4, 0.34, 0.26), 1.0)
    books = [(0.78, 0.35, 0.25), (0.25, 0.42, 0.55), (0.9, 0.78, 0.45), (0.3, 0.5, 0.4), (0.85, 0.82, 0.74), (0.55, 0.3, 0.38), (0.2, 0.24, 0.32), (0.75, 0.55, 0.35)]
    for i, c in enumerate(books):
        s(f"book_{'abcdefgh'[i]}", c, 0.7)
    # screens + posters (images)
    for key, kind in (("screen_code", "code"), ("screen_browser", "browser"), ("screen_dash", "dashboard")):
        kit.m[key] = image_material(key, make_screen_image(key, kind), 0.3, emission=1.1)
    for i in range(8):
        kit.m[f"poster_{i}"] = image_material(f"poster_{i}", make_poster(f"poster_{i}", i + 1), 0.7)


# ---------------------------------------------------------------------------------------------- shell


def _cap_top(obj, cap_mat, slab_mat=None):
    """Second material slot for the flat top faces of wall boxes (the cut line you see in the cutaway)."""
    mesh = obj.data
    mesh.materials.append(cap_mat)
    idx = len(mesh.materials) - 1
    for p in mesh.polygons:
        if p.normal.z > 0.9:
            p.material_index = idx


def _drop_faces_on_plane(obj, axis, pos, tol=0.002):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    ax = 0 if axis == "x" else 1
    doomed = [f for f in bm.faces if abs(f.normal[ax]) > 0.9 and abs(f.calc_center_median()[ax] - pos) < tol]
    bmesh.ops.delete(bm, geom=doomed, context="FACES")
    bm.to_mesh(obj.data)
    bm.free()


def build_shell(kit, include_ceilings=True):
    # floors (one slab per room, top at z=0)
    for rid, (x0, y0, x1, y1) in ROOMS.items():
        kit.room(rid)
        fm = FLOOR_MAT[rid]
        obj = kit.box(x0, y0, -FLOOR_T, x1, y1, 0, fm, r=0, seg=1, name=f"floor_{rid}")
        _cap_top_inverse(obj, kit.mat("slab_side"))
    # walls
    for axis, pos, a0, a1, lo, hi, openings, cut in WALLS:
        exterior = lo is None or hi is None
        t_total = T_EX if exterior else T_IN
        half = t_total / 2
        for room, side in ((lo, -1), (hi, +1)):
            if room is None:
                continue
            paint = WALL_PAINT[room]
            _slab(kit, room, axis, pos, a0, a1, side, half, paint, openings, cut)
        if exterior:
            room = lo or hi
            side = +1 if lo is None else -1  # outer half is on the open side
            outer = -side  # the room is on `-side`'s opposite
            # inner half belongs to `room`; the outer half is built from the room's side too, with exterior paint
            _slab(kit, room, axis, pos, a0, a1, -1 if lo is None else +1, half, "ext_render", openings, cut, exterior_half=True)
        kit.room(lo or hi)
        for (s0, s1, z0, z1) in _solid_ranges(a0, a1, openings):
            if axis == "x":
                kit.obs(pos - t_total / 2, s0, pos + t_total / 2, s1, "wall")
            else:
                kit.obs(s0, pos - t_total / 2, s1, pos + t_total / 2, "wall")
        if cut is None:
            _frames(kit, lo or hi, axis, pos, openings, t_total)
    # ceilings and ground (lighting only)
    if include_ceilings:
        for rid, (x0, y0, x1, y1) in ROOMS.items():
            if rid == "balcony":
                continue
            kit.box(x0 - 0.1, y0 - 0.1, H, x1 + 0.1, y1 + 0.1, H + 0.2, "cap", r=0, seg=1, name=f"ceiling_{rid}", hidden=True)
    kit.box(-40, -40, -FLOOR_T - 0.3, 58, 50, -FLOOR_T, "grass", r=0, seg=1, name="ground", hidden=True)


def _cap_top_inverse(obj, side_mat):
    """Floor slabs: floor material on top, plain side material on the other faces."""
    mesh = obj.data
    mesh.materials.append(side_mat)
    idx = len(mesh.materials) - 1
    for p in mesh.polygons:
        if p.normal.z < 0.9:
            p.material_index = idx


def _solid_ranges(a0, a1, openings):
    """Stretches of a wall that are solid down to the floor (blocked for walking)."""
    cuts = sorted((o[0], o[1]) for o in openings if o[2] < 0.3)
    out, cur = [], a0
    for s, e in cuts:
        if s > cur:
            out.append((cur, s, 0, H))
        cur = max(cur, e)
    if cur < a1:
        out.append((cur, a1, 0, H))
    # window stretches (sill above floor) block walking too
    for o in openings:
        if o[2] >= 0.3:
            out.append((o[0], o[1], 0, H))
    return sorted(out)


def _slab(kit, room, axis, pos, a0, a1, side, half, paint, openings, cut, exterior_half=False):
    kit.room(room)
    lo_, hi_ = (pos - half, pos) if side < 0 else (pos, pos + half)
    pieces = []  # (u0, u1, z0, z1)
    ops = sorted(openings)
    cur = a0
    for (s, e, z0, z1) in ops:
        if s > cur:
            pieces.append((cur, s, 0, H))
        if z0 > 0:
            pieces.append((s, e, 0, z0))
        if z1 < H:
            pieces.append((s, e, z1, H))
        cur = e
    if cur < a1:
        pieces.append((cur, a1, 0, H))
    for (u0, u1, z0, z1) in pieces:
        parts = [(z0, z1, False)]
        if cut is not None and z1 > cut:
            parts = []
            if z0 < cut:
                parts.append((z0, cut, False))
            if not (axis == "y" and pos == 5):
                parts.append((max(z0, cut), z1, True))  # y=5 partitions are glazed above the pony wall: no light blocker
        for (pz0, pz1, hidden) in parts:
            if pz1 - pz0 < 1e-4:
                continue
            if axis == "x":
                obj = kit.box(lo_, u0, pz0, hi_, u1, pz1, paint, r=0, seg=1, name="wall", hidden=hidden)
            else:
                obj = kit.box(u0, lo_, pz0, u1, hi_, pz1, paint, r=0, seg=1, name="wall", hidden=hidden)
            if not hidden:
                _drop_faces_on_plane(obj, axis, pos)
                _cap_top(obj, kit.mat("cap"))
            # the inner-contact face is dropped, but hidden pieces keep theirs: they only block light


def _frames(kit, room, axis, pos, openings, t_total):
    """Window / door frames: a slim dark frame inside every opening that does not reach the floor."""
    kit.room(room)
    fw, depth = 0.05, 0.1
    for (s, e, z0, z1) in openings:
        if z0 < 0.3:
            continue  # doors and cased openings stay open
        lo, hi = pos - depth / 2, pos + depth / 2
        mats = "window_frame"
        def bx(u0, u1, a, b):
            if axis == "x":
                kit.box(lo, u0, a, hi, u1, b, mats, r=0.003, seg=1, name="frame")
            else:
                kit.box(u0, lo, a, u1, hi, b, mats, r=0.003, seg=1, name="frame")
        bx(s, e, z0, z0 + fw)
        bx(s, e, z1 - fw, z1)
        bx(s, s + fw, z0, z1)
        bx(e - fw, e, z0, z1)
        mid = (s + e) / 2
        bx(mid - fw / 2, mid + fw / 2, z0, z1)
        bx(s, e, (z0 + z1) / 2 - fw / 2, (z0 + z1) / 2 + fw / 2)
