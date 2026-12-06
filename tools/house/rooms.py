"""Room contents. Coordinates are Blender world metres: x east, y north (the camera looks from the south-east).

Rules that follow from the cutaway camera: walls between rooms and on the south/east sides are low, so only the
north and west exterior walls carry art; everything tall elsewhere is free-standing furniture.
Every builder registers walking obstacles through the kit and adds portfolio 'spots'.
"""

import math

import numpy as np
from mathutils import Matrix, Vector

import hb
import house_shell as shell

PI = math.pi


# ---------------------------------------------------------------------------------------------- helpers


def spot(kit, sid, label, prop, stand, room, items=None):
    kit.spots.append({"id": sid, "label": label, "prop": [round(prop[0], 2), round(prop[1], 2)], "stand": [round(stand[0], 2), round(stand[1], 2)], "room": room, "items": items or []})


def hotspot(kit, hid, kind, label, topic, room, pos, size=(0.4, 0.3), face=None, item=None):
    """Something the visitor can point at. pos is the centre in Blender metres (x, y, z); face is the horizontal
    direction it looks towards as (dx, dy) so the close-up camera knows where to stand."""
    kit.hotspots.append({"id": hid, "kind": kind, "label": label, "topic": topic, "room": room, "pos": [round(v, 3) for v in pos], "size": [round(size[0], 3), round(size[1], 3)], "face": list(face) if face else None, "item": item})


def block(kit, x0, y0, x1, y1, h, mat, z0=0.0, r=0.01, name="block", obstacle=True):
    o = kit.box(x0, y0, z0, x1, y1, h, mat, r=r, name=name)
    if obstacle:
        kit.obs(x0, y0, x1, y1)
    return o


def tilt(obj, pivot, ang, axis="X"):
    m = Matrix.Translation(Vector(pivot)) @ Matrix.Rotation(ang, 4, axis) @ Matrix.Translation(-Vector(pivot))
    obj.data.transform(m)
    obj.data.update()


def dining_chair(kit, cx, cy, face=0.0, mat="leather_brown", wood="walnut"):
    """Simple chair; face = direction the sitter looks: 0 south, PI north, PI/2 east, -PI/2 west."""
    before = len(kit.rooms[kit.cur])
    kit.box(cx - 0.2, cy - 0.2, 0.43, cx + 0.2, cy + 0.2, 0.48, mat, r=0.02, name="seat")
    for sx in (-1, 1):
        for sy in (-1, 1):
            kit.cyl(cx + sx * 0.17, cy + sy * 0.17, 0, 0.43, 0.016, wood, r_top=0.012, seg=8, name="leg")
    kit.box(cx - 0.19, cy + 0.17, 0.5, cx + 0.19, cy + 0.2, 0.88, mat, r=0.02, name="back")
    for sx in (-1, 1):
        kit.box(cx + sx * 0.17 - 0.012, cy + 0.17, 0.48, cx + sx * 0.17 + 0.012, cy + 0.2, 0.88, wood, r=0.004, name="back_post")
    kit._rotate(kit.rooms[kit.cur][before:], cx, cy, face)
    kit.obs(cx - 0.24, cy - 0.24, cx + 0.24, cy + 0.24)


def stool(kit, cx, cy, h=0.65, r=0.17, mat="leather_brown", frame="black_metal"):
    kit.cyl(cx, cy, h - 0.05, h, r, mat, seg=28, name="stool_seat")
    for i in range(4):
        a = PI / 4 + i * PI / 2
        kit.rod((cx + 0.09 * math.cos(a), cy + 0.09 * math.sin(a), h - 0.05), (cx + 0.15 * math.cos(a), cy + 0.15 * math.sin(a), 0.0), 0.012, frame, name="stool_leg")
    kit.cyl(cx, cy, 0.25, 0.265, 0.13, frame, seg=20, name="stool_ring")
    kit.obs(cx - r, cy - r, cx + r, cy + r)


def bowl(kit, cx, cy, z, r=0.11, mat="ceramic_white"):
    kit.lathe(cx, cy, [(0.0, z), (r * 0.5, z), (r, z + r * 0.55), (r * 0.95, z + r * 0.6)], mat, seg=24, name="bowl")


def fruit(kit, cx, cy, z):
    for i, (dx, dy, c) in enumerate(((0, 0, "ceramic_terra"), (0.05, 0.03, "leaf_b"), (-0.04, 0.04, "book_c"))):
        kit.ellipsoid(cx + dx, cy + dy, z + 0.05 + 0.01 * i, 0.04, 0.04, 0.04, c, seg=12, rings=8, name="fruit")


def tv(kit, cx, y, z, w=1.1, rot=0.0, screen="screen_dash"):
    h = w * 0.56
    kit.box(cx - w / 2, y - 0.03, z + 0.05, cx + w / 2, y, z + 0.05 + h, "black_plastic", r=0.006, name="tv")
    kit.quad((cx - w / 2 + 0.01, y - 0.031, z + 0.06), (cx + w / 2 - 0.01, y - 0.031, z + 0.06), (cx + w / 2 - 0.01, y - 0.031, z + 0.04 + h), (cx - w / 2 + 0.01, y - 0.031, z + 0.04 + h), screen, "tv_screen")
    kit.box(cx - 0.18, y - 0.14, z, cx + 0.18, y - 0.0, z + 0.015, "black_metal", r=0.004, name="tv_foot")


def make_image(name, painter, w=512, h=512, seed=1):
    rng = np.random.default_rng(seed)
    img = np.zeros((h, w, 3), dtype=np.float32)
    painter(img, rng, w, h)
    return shell._to_image(name, img)


def _pegboard(img, rng, w, h):
    img[:] = (0.86, 0.8, 0.68)
    img[::24, :] *= 0.92
    img[:, ::24] *= 0.92
    cols = [(0.75, 0.2, 0.18), (0.2, 0.35, 0.6), (0.9, 0.7, 0.2), (0.25, 0.25, 0.28), (0.3, 0.55, 0.4)]
    for _ in range(14):
        x, y = int(rng.integers(30, w - 100)), int(rng.integers(30, h - 120))
        c = cols[int(rng.integers(0, len(cols)))]
        if rng.random() < 0.5:
            img[y : y + 90, x : x + 14] = c
            img[y : y + 22, x - 14 : x + 28] = c
        else:
            img[y : y + 16, x : x + 90] = c
            img[y - 10 : y + 26, x + 74 : x + 98] = c


def _whiteboard(img, rng, w, h):
    img[:] = (0.97, 0.97, 0.96)
    cols = [(0.2, 0.35, 0.75), (0.8, 0.25, 0.2), (0.2, 0.6, 0.35)]
    for i in range(4):
        x0, y0 = 40 + i * 120, 60 + (i % 2) * 140
        c = cols[i % 3]
        img[y0 : y0 + 80, x0 : x0 + 90] = (0.9, 0.93, 0.98)
        img[y0 : y0 + 4, x0 : x0 + 90] = c
        img[y0 + 76 : y0 + 80, x0 : x0 + 90] = c
        img[y0 : y0 + 80, x0 : x0 + 4] = c
        img[y0 : y0 + 80, x0 + 86 : x0 + 90] = c
        if i < 3:
            img[y0 + 38 : y0 + 42, x0 + 90 : x0 + 120] = c
    for k in range(5):
        img[330 + k * 24 : 336 + k * 24, 40 : 40 + int(rng.integers(150, 420))] = (0.25, 0.3, 0.45)


def _certificate(img, rng, w, h):
    img[:] = (0.96, 0.93, 0.85)
    img[14:20, 14:-14] = img[-20:-14, 14:-14] = (0.7, 0.55, 0.25)
    img[14:-14, 14:20] = img[14:-14, -20:-14] = (0.7, 0.55, 0.25)
    img[70:90, 120:-120] = (0.25, 0.25, 0.3)
    for k in range(5):
        img[140 + k * 28 : 150 + k * 28, 80 : w - 80 - int(rng.integers(0, 100))] = (0.5, 0.5, 0.55)
    yy, xx = np.mgrid[0:h, 0:w]
    img[(xx - w // 2) ** 2 + (yy - 400) ** 2 < 50**2] = (0.75, 0.2, 0.2)


def make_extra_materials(kit):
    kit.m["pegboard"] = shell.image_material("pegboard", make_image("pegboard", _pegboard, seed=4), 0.8)
    kit.m["whiteboard"] = shell.image_material("whiteboard", make_image("whiteboard", _whiteboard, seed=5), 0.3)
    for i in range(4):
        kit.m[f"cert_{i}"] = shell.image_material(f"cert_{i}", make_image(f"cert_{i}", _certificate, 512, 400, seed=10 + i), 0.5)
    kit.solid("cork", (0.62, 0.46, 0.3), 0.95)
    kit.solid("globe", (0.25, 0.48, 0.62), 0.5)
    kit.solid("tool_red", (0.75, 0.15, 0.12), 0.5)
    kit.solid("marble", (0.9, 0.9, 0.9), 0.2)
    kit.solid("cushion_white", (0.93, 0.92, 0.88), 0.9)
    kit.solid("deck_wood", (0.55, 0.42, 0.3), 0.8)
    kit.solid("orange_print", (0.95, 0.45, 0.12), 0.5)
    kit.solid("cyan_print", (0.2, 0.65, 0.8), 0.5)


# ----------------------------------------------------------------------------------------------- OFFICE


def build_office(kit):
    """Experience: the desk where the work happens. Room cell x 6..12, y 5..10; window on the north wall."""
    kit.room("office")
    kit.rug(7.2, 7.5, 10.4, 9.55, "rug_wool")
    kit.rug_round(10.45, 6.85, 0.95, "rug_blue")
    kit.desk(7.6, 9.1, 2.4, 0.78, h=0.75, top="walnut", drawers=True)
    for cx, rot, scr in ((8.42, 0.1, "screen_code"), (9.1, -0.1, "screen_dash")):
        kit.monitor(cx, 9.62, 0.75, w=0.62, h=0.36, screen_mat=scr, rot=rot)
    hotspot(kit, "office-screen", "screen", "Work experience", "experience", "office", (8.42, 9.585, 1.03), (0.6, 0.34), face=(0.0, -1.0))
    hotspot(kit, "office-dashboard", "screen", "Impact dashboard", "experience", "office", (9.1, 9.585, 1.03), (0.6, 0.34), face=(0.0, -1.0), item="impact")
    kit.box(8.2, 9.18, 0.75, 9.45, 9.48, 0.753, "black_plastic", r=0.002, seg=1, name="deskmat")
    kit.keyboard(8.78, 9.3, 0.753)
    kit.box(9.18, 9.26, 0.753, 9.25, 9.36, 0.785, "kb_white", r=0.015, seg=2, name="mouse")
    kit.box(9.52, 9.34, 0.75, 9.84, 9.56, 0.768, "steel", r=0.006, name="laptop")
    kit.box(7.95, 9.12, 0.75, 8.15, 9.38, 0.764, "paper", r=0.003, seg=1, name="notebook")
    kit.rod((8.06, 9.13, 0.768), (8.06, 9.35, 0.768), 0.004, "black_metal", name="pen")
    kit.mug(9.9, 9.2, 0.75)
    kit.asset("desk_lamp_arm_01", (7.82, 9.6, 0.75), rot=-20, height=0.62, max_tris=6000)
    hb.add_light("POINT", "desk_lamp", (7.95, 9.45, 1.25), 25, color=(1.0, 0.82, 0.58), size=0.06)
    kit.asset("potted_plant_04", (9.8, 9.7, 0.75), height=0.28, max_tris=5000)
    kit.stack(9.95, 9.5, 0.75, 0.2, 0.15, 4)
    kit.chair_office(8.85, 8.35, rot=PI + 0.35)
    kit.obs(8.45, 8.0, 9.25, 8.75)
    kit.curtain(6.85, 7.5, 9.8, 0.03, 2.5, facing="S")
    kit.curtain(10.5, 11.2, 9.8, 0.03, 2.5, facing="S")
    kit.rod((6.7, 9.84, 2.5), (11.35, 9.84, 2.5), 0.012, "black_metal", name="curtain_rod")
    kit.plant(6.5, 9.45, kind="ficus", scale=1.15, pot_mat="ceramic_terra")
    kit.obs(6.2, 9.15, 6.8, 9.75)
    kit.frame(6.5, 9.88, 1.75, 0.42, 0.58, "S", "poster_0")
    kit.frame(7.05, 9.88, 1.55, 0.36, 0.48, "S", "poster_2", mat_frame="frame_oak")
    kit.asset("drawer_cabinet", (11.5, 9.69, 0), rot=0, width=0.85, max_tris=8000, collide=True)
    kit.asset("ceramic_vase_02", (11.2, 9.68, 1.4), height=0.28, max_tris=3000)
    kit.asset("mantel_clock_01", (11.58, 9.7, 1.4), width=0.26, max_tris=4000)
    kit.frame(11.45, 9.88, 2.05, 0.4, 0.5, "S", "poster_3")
    kit.shelf_rot(6.07 + 0.17, 7.95, 2.1, 0.34, 2.05, 5, 90, mat="oak")
    kit.plant(6.3, 8.3, z0=2.05, kind="trailing", scale=0.9, pot_mat="ceramic_white")
    kit.asset("modern_wooden_cabinet", (11.71, 8.55, 0), rot=-90, width=1.9, max_tris=9000, collide=True)
    kit.box(11.55, 8.2, 0.54, 11.88, 8.62, 0.6, "black_plastic", r=0.01, name="record_player")
    kit.cyl(11.7, 8.41, 0.6, 0.605, 0.12, "black_metal", seg=28, name="record")
    kit.asset("ceramic_vase_03", (11.7, 9.2, 0.535), height=0.36, max_tris=3000)
    kit.lamp_table(11.7, 7.75, 0.535, h=0.4, power=35)
    kit.asset("mid_century_lounge_chair", (10.35, 6.85, 0), rot=-40, height=1.05, max_tris=9000, collide=-0.1)
    kit.asset("side_table_01", (9.4, 7.1, 0), height=0.5, max_tris=3000, collide=True)
    kit.stack(9.28, 7.0, 0.5, 0.2, 0.16, 3)
    kit.mug(9.58, 7.22, 0.5, mat="ceramic_terra")
    kit.lamp_floor(11.5, 6.55, h=1.55, power=90)
    kit.obs(11.4, 6.45, 11.6, 6.65)
    kit.asset("wicker_basket_02", (10.1, 5.6, 0), height=0.28, max_tris=3000)
    kit.cyl(10.35, 8.95, 0, 0.3, 0.13, "steel", r_top=0.15, seg=24, name="bin")
    kit.obs(10.2, 8.8, 10.5, 9.1)
    spot(kit, "experience", "Work desk", (8.8, 9.4), (8.8, 7.5), "office")


# ----------------------------------------------------------------------------------------------- LIBRARY


def build_library(kit):
    """Skills (shelves), education (reading table), certificates (board). Cell x 0..6, y 5..10."""
    kit.room("library")
    hb.add_light("AREA", "fill_library", (3.0, 7.4, 2.62), 90, color=(1.0, 0.9, 0.75), size=2.5)
    kit.rug(1.4, 5.9, 4.4, 8.0, "rug_wool")
    # north wall: bookcases either side of the window, window seat between
    kit.shelf_unit(0.12, 9.54, 1.4, 0.34, 2.4, 6, mat="walnut_dark")
    kit.shelf_unit(4.48, 9.54, 1.4, 0.34, 2.4, 6, mat="walnut_dark")
    block(kit, 1.65, 9.4, 4.35, 9.88, 0.42, "walnut_dark", name="window_seat")
    kit.box(1.67, 9.42, 0.42, 4.33, 9.86, 0.5, "velvet_mustard", r=0.035, seg=3, name="seat_cushion")
    for cx, m in ((2.0, "velvet_blush"), (2.6, "velvet_green"), (3.9, "velvet_navy")):
        kit.box(cx - 0.2, 9.52, 0.5, cx + 0.2, 9.66, 0.84, m, r=0.05, seg=3, name="pillow")
    kit.curtain(1.3, 1.6, 9.8, 0.03, 2.5, facing="S", mat="curtain_linen")
    kit.curtain(4.4, 4.7, 9.8, 0.03, 2.5, facing="S", mat="curtain_linen")
    # west wall: one tall case, then the certificate gallery (framed, hung on the tall exterior wall)
    kit.shelf_rot(0.12 + 0.17, 8.55, 1.9, 0.34, 2.4, 6, 90, mat="walnut_dark")
    certs = ((5.7, 1.62, "cert_0", "frame_oak"), (6.4, 1.62, "cert_1", "frame_black"), (7.1, 1.62, "cert_2", "frame_oak"), (5.7, 1.1, "cert_3", "frame_black"), (6.4, 1.1, "cert_1", "frame_oak"), (7.1, 1.1, "cert_0", "frame_black"))
    for n, (cy, cz, m, fm) in enumerate(certs):
        kit.frame(0.12, cy, cz, 0.55, 0.42, "E", m, mat_frame=fm, depth=0.035)
        hotspot(kit, f"cert-{n}", "frame", f"Certificate {n + 1}", "certificates", "library", (0.155, cy, cz), (0.55, 0.42), face=(1.0, 0.0), item=str(n))
    kit.lamp_floor(0.7, 5.4, h=1.6, power=70, shade_r=0.15)
    kit.obs(0.6, 5.3, 0.8, 5.5)
    # reading table and chairs
    kit.box(1.9, 6.3, 0.72, 3.9, 7.25, 0.76, "oak", r=0.012, name="table_top")
    for lx in (2.0, 3.8):
        for ly in (6.4, 7.15):
            kit.cyl(lx, ly, 0, 0.72, 0.035, "walnut_dark", r_top=0.028, seg=10, name="table_leg")
    kit.obs(1.9, 6.3, 3.9, 7.25)
    for cx in (2.4, 3.4):
        dining_chair(kit, cx, 7.7, face=0.0, mat="velvet_green")
    dining_chair(kit, 2.9, 5.85, face=PI, mat="velvet_green")
    kit.cyl(2.2, 6.8, 0.76, 0.8, 0.07, "brass", seg=24, name="lamp_base")
    kit.box(2.1, 6.72, 0.8, 2.3, 6.88, 1.02, "wall_green", r=0.02, name="banker_shade")
    hb.add_light("POINT", "banker_lamp", (2.2, 6.8, 0.98), 28, color=(1.0, 0.85, 0.55), size=0.05)
    kit.stack(3.1, 6.55, 0.76, 0.24, 0.32, 4)
    hotspot(kit, "book", "book", "Skills & education", "skills", "library", (3.55, 6.78, 0.77), (0.46, 0.32), face=(0.0, -1.0))
    kit.mug(2.7, 6.45, 0.76, mat="ceramic_terra")
    # reading nook
    kit.asset("modern_arm_chair_01", (4.95, 7.9, 0), rot=60, height=0.95, max_tris=9000, collide=-0.05)
    kit.asset("side_table_tall_01", (5.55, 7.15, 0), height=0.6, max_tris=3000, collide=True)
    kit.lamp_floor(5.6, 8.7, h=1.6, power=80)
    kit.obs(5.5, 8.6, 5.7, 8.8)
    kit.plant(5.55, 5.5, kind="monstera", scale=1.0, pot_mat="ceramic_sage")
    kit.obs(5.25, 5.2, 5.85, 5.8)
    # globe
    kit.cyl(1.0, 5.55, 0, 0.9, 0.025, "brass", r_top=0.02, seg=10, name="globe_stand")
    kit.cyl(1.0, 5.55, 0, 0.03, 0.17, "brass", seg=24, name="globe_foot")
    kit.ellipsoid(1.0, 5.55, 1.1, 0.22, 0.22, 0.22, "globe", seg=28, rings=18, name="globe")
    kit.obs(0.8, 5.35, 1.2, 5.75)
    spot(kit, "skills", "Bookshelves", (5.2, 9.7), (5.2, 8.95), "library", items=["Frontend", "Backend", "Tools"])
    spot(kit, "education", "Reading table", (2.9, 6.8), (2.9, 7.0), "library")
    spot(kit, "certificates", "Certificate wall", (0.15, 6.4), (1.3, 6.4), "library")
    hotspot(kit, "shelves", "object", "Skills shelves", "skills", "library", (5.18, 9.5, 1.3), (1.2, 1.6), face=(0.0, -1.0), item="shelves")


# ----------------------------------------------------------------------------------------------- WORKSHOP


def build_workshop(kit):
    """Projects: a maker bench full of prototypes. Cell x 12..18, y 5..10."""
    kit.room("workshop")
    hb.add_light("AREA", "fill_workshop", (15.0, 7.4, 2.62), 150, color=(0.95, 0.96, 1.0), size=3.0)
    kit.rug(13.3, 6.4, 16.8, 8.3, "rug_blue")
    # bench under the north window
    kit.desk(13.1, 9.12, 3.4, 0.76, h=0.9, top="ash", frame="black_metal")
    kit.monitor(13.9, 9.62, 0.9, w=0.6, h=0.34, screen_mat="screen_browser", rot=0.12)
    kit.keyboard(13.9, 9.35, 0.903, w=0.38)
    kit.box(14.9, 9.3, 0.9, 15.3, 9.7, 1.3, "black_plastic", r=0.01, name="printer_body")
    kit.box(14.95, 9.35, 0.9, 15.25, 9.65, 0.92, "steel", r=0.004, name="printer_bed")
    kit.box(15.03, 9.45, 0.92, 15.17, 9.55, 1.02, "orange_print", r=0.01, name="printed_part")
    kit.box(14.9, 9.3, 1.28, 15.3, 9.7, 1.3, "black_metal", r=0.004, name="printer_top")
    kit.mug(16.2, 9.3, 0.9)
    kit.box(16.0, 9.45, 0.9, 16.4, 9.8, 0.98, "tool_red", r=0.012, name="toolbox_small")
    kit.asset("desk_lamp_arm_01", (13.35, 9.62, 0.9), rot=25, height=0.62, max_tris=6000)
    hb.add_light("POINT", "bench_lamp", (13.45, 9.5, 1.4), 25, color=(1.0, 0.85, 0.6), size=0.06)
    stool(kit, 14.2, 8.55, h=0.7)
    stool(kit, 15.4, 8.5, h=0.7, mat="leather")
    # tall shelves left of the window, pegboard on the right
    kit.shelf_unit(12.15, 9.46, 0.9, 0.42, 2.1, 5, mat="steel", back=True, objects=True)
    kit.quad((16.75, 9.87, 1.0), (17.85, 9.87, 1.0), (17.85, 9.87, 2.25), (16.75, 9.87, 2.25), "pegboard", "pegboard")
    kit.box(16.7, 9.84, 0.95, 17.9, 9.87, 2.3, "wall_grey", r=0.004, name="peg_backing")
    for i in range(3):
        kit.box(16.9 + i * 0.35, 9.3, 0, 17.2 + i * 0.35, 9.8, 0.4 + 0.12 * i, ["box_cream", "wicker_mat", "box_cream"][i], r=0.01, name="crate")
    kit.obs(16.85, 9.25, 17.95, 9.85)
    # central table with prototypes
    kit.box(14.0, 6.7, 0.74, 16.4, 7.7, 0.78, "ash", r=0.012, name="proto_table")
    for lx in (14.1, 16.3):
        for ly in (6.8, 7.6):
            kit.box(lx - 0.025, ly - 0.025, 0, lx + 0.025, ly + 0.025, 0.74, "black_metal", r=0.004, name="table_leg")
    kit.obs(14.0, 6.7, 16.4, 7.7)
    kit.box(14.2, 7.0, 0.78, 14.7, 7.4, 0.8, "steel", r=0.006, name="laptop_base")
    kit.quad((14.2, 7.4, 0.8), (14.7, 7.4, 0.8), (14.7, 7.4, 1.07), (14.2, 7.4, 1.07), "screen_browser", "laptop_screen")
    kit.box(14.9, 7.0, 0.78, 15.1, 7.35, 0.793, "black_plastic", r=0.01, name="phone_mock")
    kit.box(15.25, 7.0, 0.78, 15.55, 7.3, 0.98, "cyan_print", r=0.012, name="proto_cube")
    kit.ellipsoid(15.85, 7.15, 0.86, 0.1, 0.1, 0.08, "orange_print", name="proto_blob")
    kit.box(15.95, 7.45, 0.78, 16.3, 7.6, 0.84, "kb_white", r=0.01, name="pcb")
    kit.stack(14.25, 6.8, 0.78, 0.22, 0.16, 3)
    # robot on the table
    kit.box(15.5, 6.8, 0.78, 15.7, 6.95, 0.92, "white_gloss", r=0.02, name="robot_body")
    kit.box(15.53, 6.82, 0.92, 15.67, 6.93, 1.02, "white_gloss", r=0.03, name="robot_head")
    kit.quad((15.55, 6.8, 0.95), (15.65, 6.8, 0.95), (15.65, 6.8, 1.0), (15.55, 6.8, 1.0), "lamp_led", "robot_eyes")
    # easel whiteboard
    kit.box(12.9, 6.96, 0.55, 14.0, 7.0, 1.7, "frame_white", r=0.006, name="board_frame")
    kit.quad((12.93, 6.95, 0.58), (13.97, 6.95, 0.58), (13.97, 6.95, 1.67), (12.93, 6.95, 1.67), "whiteboard", "whiteboard_face")
    for lx in (13.0, 13.9):
        kit.rod((lx, 7.1, 0.0), (lx, 7.0, 1.0), 0.015, "black_metal", name="easel_leg")
    kit.obs(12.9, 6.9, 14.0, 7.2)
    # east side: rolling toolbox, boxes, ladder
    block(kit, 17.1, 8.2, 17.7, 8.7, 0.8, "tool_red", name="tool_chest")
    kit.box(17.1, 8.2, 0.8, 17.7, 8.7, 0.83, "steel", r=0.004, name="chest_top")
    block(kit, 17.2, 5.5, 17.8, 6.1, 0.45, "box_cream", name="box_a")
    kit.box(17.25, 5.55, 0.45, 17.75, 6.0, 0.8, "box_cream", r=0.01, name="box_b")
    kit.plant(12.5, 5.5, kind="snake", scale=1.1, pot_mat="ceramic_terra")
    kit.obs(12.3, 5.3, 12.7, 5.7)
    kit.lamp_floor(17.5, 7.3, h=1.7, power=70, shade_r=0.15)
    kit.obs(17.4, 7.2, 17.6, 7.4)
    for n, (px, py, pz, lab) in enumerate(((14.45, 7.2, 0.95, "Project: laptop app"), (15.4, 7.15, 0.9, "Project: hardware cube"), (15.85, 7.15, 0.88, "Project: orange blob"), (15.6, 6.88, 0.92, "Project: robot"))):
        hotspot(kit, f"project-{n}", "object", lab, "projects", "workshop", (px, py, pz), (0.35, 0.35), face=(0.0, -1.0), item=str(n))
    spot(kit, "projects", "Prototype bench", (15.2, 7.2), (15.2, 6.0), "workshop", items=["Prototype 1", "Prototype 2", "Prototype 3"])


# ----------------------------------------------------------------------------------------------- HALL


def build_hall(kit):
    """Entry and the AI chat. Cell x 6..12, y 0..5; glazed partition at y=5."""
    kit.room("hall")
    hb.add_light("AREA", "fill_hall", (9.0, 2.4, 2.62), 160, color=(1.0, 0.92, 0.8), size=2.8)
    kit.rug(7.1, 1.1, 10.9, 3.2, "rug_wool")
    # console under the partition (left of the opening to the office)
    kit.desk(6.4, 4.45, 1.6, 0.42, h=0.82, top="walnut", frame="black_metal")
    kit.lamp_table(6.75, 4.66, 0.82, h=0.42, power=35)
    kit.asset("ceramic_vase_04", (7.45, 4.66, 0.82), height=0.34, max_tris=3000)
    bowl(kit, 7.8, 4.62, 0.82)
    kit.asset("ornate_mirror_01", (7.1, 4.9, 0), height=1.35, rot=0, max_tris=6000)
    tilt(kit.rooms["hall"][-1], (7.1, 4.9, 0), 0.0)
    # bench with cushions on the other side of the opening
    block(kit, 10.2, 4.45, 11.7, 4.9, 0.45, "oak", name="bench")
    kit.box(10.22, 4.47, 0.45, 11.68, 4.88, 0.52, "velvet_blush", r=0.03, seg=3, name="bench_cushion")
    kit.asset("throw_pillows_01", (11.2, 4.65, 0.52), width=0.5, max_tris=4000)
    kit.asset("wicker_basket_01", (10.5, 4.1, 0), width=0.4, max_tris=3000)
    kit.plant(11.55, 3.9, kind="monstera", scale=1.1, pot_mat="ceramic_terra")
    kit.obs(11.25, 3.6, 11.85, 4.2)
    # guest corner = the chat
    kit.asset("ArmChair_01", (8.1, 2.4, 0), rot=60, height=1.0, max_tris=7000, collide=-0.05)
    kit.asset("ArmChair_01", (9.9, 2.4, 0), rot=-60, height=1.0, max_tris=7000, collide=-0.05)
    kit.asset("coffee_table_round_01", (9.0, 2.35, 0), width=0.95, max_tris=4000, collide=True)
    kit.box(8.85, 2.2, 0.455, 9.15, 2.5, 0.47, "white_gloss", r=0.01, name="tablet")
    kit.quad((8.86, 2.21, 0.472), (9.14, 2.21, 0.472), (9.14, 2.49, 0.472), (8.86, 2.49, 0.472), "screen_dash", "tablet_screen")
    kit.asset("potted_plant_04", (9.25, 2.55, 0.455), height=0.22, max_tris=4000)
    kit.lamp_floor(7.2, 3.3, h=1.55, power=85)
    kit.obs(7.1, 3.2, 7.3, 3.4)
    # entry side (west door to the balcony)
    kit.cyl(6.55, 4.1, 0, 1.75, 0.02, "black_metal", seg=10, name="coat_pole")
    kit.cyl(6.55, 4.1, 0, 0.03, 0.2, "black_metal", seg=20, name="coat_foot")
    for a in (0, 2.1, 4.2):
        kit.rod((6.55, 4.1, 1.7), (6.55 + 0.17 * math.cos(a), 4.1 + 0.17 * math.sin(a), 1.82), 0.01, "black_metal", name="coat_hook")
    kit.box(6.38, 3.9, 1.0, 6.74, 4.3, 1.55, "chair_fabric", r=0.05, name="coat")
    kit.obs(6.3, 3.9, 6.8, 4.3)
    block(kit, 6.3, 0.5, 6.9, 1.2, 0.35, "walnut", name="shoe_rack")
    kit.box(6.38, 0.58, 0.35, 6.58, 0.76, 0.43, "leather_brown", r=0.03, name="shoe")
    kit.box(6.6, 0.8, 0.35, 6.8, 0.98, 0.43, "velvet_green", r=0.03, name="shoe")
    kit.plant(11.4, 1.0, kind="bush", scale=1.1, pot_mat="ceramic_white")
    kit.obs(11.15, 0.75, 11.65, 1.25)
    hotspot(kit, "chat-tablet", "screen", "Ask the AI", "chat", "hall", (9.0, 2.35, 0.475), (0.3, 0.3), face=(0.0, -1.0))
    spot(kit, "chat", "Guest corner", (9.0, 2.35), (9.0, 3.55), "hall")


# ----------------------------------------------------------------------------------------------- LIVING


def build_living(kit):
    """About: lounge + kitchen. Cell x 12..18, y 0..5."""
    kit.room("living")
    hb.add_light("AREA", "fill_living", (14.5, 2.4, 2.62), 170, color=(1.0, 0.92, 0.8), size=3.0)
    kit.rug(12.5, 1.7, 15.5, 3.8, "rug_teddy")
    kit.sofa(12.55, 3.95, 2.5, 0.92, mat="boucle_sage", legs="walnut")
    kit.obs(12.55, 3.95, 15.05, 4.87)
    kit.box(12.75, 4.1, 0.55, 13.15, 4.25, 0.9, "velvet_mustard", r=0.05, seg=3, name="sofa_pillow")
    kit.box(14.4, 4.1, 0.55, 14.8, 4.25, 0.9, "velvet_blush", r=0.05, seg=3, name="sofa_pillow")
    kit.asset("throw_pillows_01", (13.9, 4.35, 0.5), width=0.45, max_tris=4000)
    kit.asset("coffee_table_round_01", (13.8, 2.7, 0), width=1.0, max_tris=4000, collide=True)
    kit.asset("potted_plant_04", (13.6, 2.75, 0.45), height=0.22, max_tris=4000)
    bowl(kit, 14.05, 2.7, 0.45, r=0.09, mat="ceramic_terra")
    kit.asset("modern_arm_chair_01", (12.7, 2.5, 0), rot=80, height=0.95, max_tris=8000, collide=-0.05)
    kit.asset("modern_arm_chair_01", (15.0, 2.4, 0), rot=-80, height=0.95, max_tris=8000, collide=-0.05)
    kit.asset("side_table_tall_01", (15.2, 3.5, 0), height=0.6, max_tris=3000, collide=True)
    kit.lamp_table(15.2, 3.5, 0.6, h=0.35, power=30)
    kit.lamp_floor(12.3, 4.5, h=1.6, power=85)
    kit.obs(12.2, 4.4, 12.4, 4.6)
    kit.plant(15.35, 4.55, kind="ficus", scale=1.1, pot_mat="ceramic_white")
    kit.obs(15.1, 4.3, 15.6, 4.8)
    # low shelf with hobbies: guitar, records, photos
    kit.asset("modern_wooden_cabinet", (13.4, 0.75, 0), rot=180, width=1.6, max_tris=8000, collide=True)
    kit.cyl(12.5, 1.1, 0.0, 0.03, 0.2, "black_metal", seg=20, name="guitar_stand")
    kit.ellipsoid(12.5, 1.1, 0.42, 0.17, 0.05, 0.22, "ceramic_terra", seg=24, rings=14, name="guitar_body")
    kit.ellipsoid(12.5, 1.1, 0.7, 0.13, 0.045, 0.14, "ceramic_terra", seg=24, rings=14, name="guitar_body_top")
    kit.box(12.485, 1.08, 0.78, 12.515, 1.12, 1.4, "walnut_dark", r=0.004, name="guitar_neck")
    kit.obs(12.25, 0.9, 12.75, 1.3)
    for i, (cx, m) in enumerate(((13.0, "frame_black"), (13.4, "frame_white"), (13.8, "frame_oak"))):
        kit.box(cx - 0.11, 0.9, 0.53, cx + 0.11, 0.93, 0.82, m, r=0.004, name="photo_frame")
        kit.quad((cx - 0.09, 0.899, 0.55), (cx + 0.09, 0.899, 0.55), (cx + 0.09, 0.899, 0.8), (cx - 0.09, 0.899, 0.8), f"poster_{i + 3}", "photo")
    kit.box(14.05, 0.82, 0.53, 14.45, 1.12, 0.6, "black_plastic", r=0.01, name="record_player")
    # kitchen along the east wall + island with stools
    block(kit, 17.3, 0.45, 17.93, 4.0, 0.88, "wall_white", name="kitchen_base", r=0.008)
    kit.box(17.25, 0.45, 0.88, 17.93, 4.0, 0.92, "oak", r=0.006, name="kitchen_top")
    block(kit, 17.3, 4.1, 17.93, 4.88, 1.85, "white_gloss", name="fridge", r=0.02)
    kit.box(17.35, 1.0, 0.92, 17.8, 1.7, 0.935, "black_plastic", r=0.004, name="cooktop")
    for hx, hy in ((17.5, 1.2), (17.65, 1.2), (17.5, 1.5), (17.65, 1.5)):
        kit.cyl(hx, hy, 0.935, 0.94, 0.05, "black_metal", seg=18, name="burner")
    kit.box(17.35, 2.3, 0.92, 17.85, 3.1, 0.925, "steel", r=0.004, name="sink")
    kit.rod((17.78, 2.7, 0.93), (17.78, 2.7, 1.1), 0.012, "steel", name="tap")
    block(kit, 15.85, 1.25, 16.75, 3.3, 0.9, "wall_sage", name="island", r=0.01)
    kit.box(15.8, 1.2, 0.9, 16.8, 3.35, 0.94, "marble", r=0.006, name="island_top")
    for sy in (1.6, 2.25, 2.9):
        stool(kit, 15.4, sy, h=0.68, mat="velvet_mustard")
    bowl(kit, 16.3, 2.7, 0.94, r=0.13)
    fruit(kit, 16.3, 2.7, 0.97)
    kit.mug(16.2, 1.8, 0.94)
    kit.box(16.0, 2.0, 0.94, 16.45, 2.3, 0.955, "oak", r=0.006, name="cutting_board")
    kit.box(17.4, 3.4, 0.92, 17.55, 3.55, 1.1, "steel", r=0.015, name="kettle")
    kit.plant(17.5, 0.62, z0=0.92, kind="trailing", scale=0.8, pot_mat="ceramic_white")
    hotspot(kit, "about-photos", "object", "Who is Phuc?", "about", "living", (13.4, 0.93, 0.7), (0.9, 0.3), face=(0.0, -1.0))
    spot(kit, "about", "Living room", (13.4, 0.95), (13.4, 2.0), "living")


# ----------------------------------------------------------------------------------------------- BALCONY


def build_balcony(kit):
    """Contact: an outdoor deck with a mailbox and a bistro table. Cell x 0..6, y 0..5 (no walls, a railing)."""
    kit.room("balcony")
    # railing (south and west)
    for x in np.arange(0.1, 6.0, 1.2):
        kit.box(x - 0.02, 0.06, 0, x + 0.02, 0.1, 1.0, "black_metal", r=0.004, name="post")
    for y in np.arange(0.1, 5.0, 1.2):
        kit.box(0.06, y - 0.02, 0, 0.1, y + 0.02, 1.0, "black_metal", r=0.004, name="post")
    kit.rod((0.08, 0.08, 1.0), (5.95, 0.08, 1.0), 0.016, "black_metal", name="rail")
    kit.rod((0.08, 0.08, 1.0), (0.08, 4.95, 1.0), 0.016, "black_metal", name="rail")
    kit.rod((0.08, 0.08, 0.5), (5.95, 0.08, 0.5), 0.008, "black_metal", name="rail_low")
    kit.rod((0.08, 0.08, 0.5), (0.08, 4.95, 0.5), 0.008, "black_metal", name="rail_low")
    kit.obs(0.0, 0.0, 6.0, 0.14, "wall")
    kit.obs(0.0, 0.0, 0.14, 5.0, "wall")
    # loungers along the west railing
    for y0 in (1.0, 2.8):
        kit.box(0.5, y0, 0.18, 1.2, y0 + 1.7, 0.3, "deck_wood", r=0.02, name="lounger_frame")
        kit.box(0.52, y0 + 0.02, 0.3, 1.18, y0 + 1.1, 0.4, "cushion_white", r=0.03, seg=3, name="lounger_seat")
        back = kit.box(0.52, y0 + 1.1, 0.3, 1.18, y0 + 1.68, 0.4, "cushion_white", r=0.03, seg=3, name="lounger_back")
        tilt(back, (0.85, y0 + 1.1, 0.35), -0.75, "X")
        for lx in (0.55, 1.15):
            for ly in (y0 + 0.08, y0 + 1.6):
                kit.box(lx - 0.03, ly - 0.03, 0, lx + 0.03, ly + 0.03, 0.18, "deck_wood", r=0.004, name="lounger_leg")
        kit.obs(0.45, y0, 1.25, y0 + 1.75)
    kit.table_round(0.85, 2.3, 0.3, 0.42, top="deck_wood", base="black_metal")
    kit.box(0.5, 2.9, 0.4, 0.55, 2.95, 0.4, "paper", r=0, seg=1)
    # bistro set + mailbox = contact
    kit.table_round(4.4, 1.9, 0.4, 0.74, top="oak", base="black_metal")
    kit.mug(4.3, 1.8, 0.74)
    kit.box(4.45, 1.95, 0.74, 4.7, 2.15, 0.76, "paper", r=0.002, seg=1, name="letter")
    kit.asset("brass_vase_01", (4.3, 2.05, 0.74), height=0.2, max_tris=3000)
    dining_chair(kit, 3.6, 1.9, face=PI / 2, mat="deck_wood", wood="black_metal")
    dining_chair(kit, 5.2, 1.9, face=-PI / 2, mat="deck_wood", wood="black_metal")
    kit.box(5.35, 3.8, 0, 5.4, 3.85, 1.2, "black_metal", r=0.004, name="mailbox_post")
    kit.box(5.15, 3.68, 1.2, 5.6, 4.0, 1.4, "tool_red", r=0.03, name="mailbox")
    kit.obs(5.1, 3.65, 5.65, 4.05)
    # planters
    for cx, k in ((3.0, "bush"), (5.55, "snake"), (2.3, "monstera")):
        kit.box(cx - 0.3, 4.45, 0, cx + 0.3, 4.85, 0.4, "wall_white", r=0.02, name="planter")
        kit.plant(cx, 4.65, z0=0.4, kind=k, scale=0.7, pot_mat="ceramic_white")
    kit.obs(2.0, 4.4, 5.9, 4.9)
    kit.plant(1.5, 0.6, kind="bush", scale=0.9, pot_mat="ceramic_terra")
    kit.obs(1.25, 0.35, 1.75, 0.85)
    # string lights along the library wall
    pts = []
    for i in range(9):
        t = i / 8
        x = 0.3 + t * 5.4
        z = 2.3 - 0.35 * math.sin(math.pi * t)
        pts.append((x, 4.88, z))
        kit.ellipsoid(x, 4.88, z, 0.03, 0.03, 0.03, "lamp_led", seg=8, rings=6, name="bulb")
    for p0, p1 in zip(pts[:-1], pts[1:]):
        kit.rod(p0, p1, 0.003, "black_metal", seg=4, name="wire")
    for i in (1, 4, 7):
        hb.add_light("POINT", "string_light", pts[i], 12, color=(1.0, 0.8, 0.5), size=0.05)
    hotspot(kit, "contact-mailbox", "object", "Get in touch", "contact", "balcony", (5.38, 3.84, 1.3), (0.45, 0.3), face=(0.0, -1.0))
    spot(kit, "contact", "Mailbox & table", (4.6, 2.0), (4.6, 3.1), "balcony")
