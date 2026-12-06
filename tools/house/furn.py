"""Procedural furniture kit for the house build (runs inside Blender, see hb.py for conventions).

Everything is created directly in world coordinates (origin at 0), per room, and joined later. Soft edges come from
small bevels with smooth shading, which is most of what makes a clean 3D render look like real objects.
"""

import math
import os
import random

import bmesh
import bpy
from mathutils import Matrix, Vector

import hb

DEG = math.pi / 180

# Round things get SEG_MUL times the segments they ask for (the office build raises it for smoother silhouettes).
SEG_MUL = 1.0


def _seg(n):
    return max(3, int(round(n * SEG_MUL)))


class Kit:
    def __init__(self, assets_root):
        self.root = assets_root
        self.m = {}
        self.rooms = {}
        self.cur = None
        self.hidden = []  # objects that only matter for lighting (ceilings, upper wall parts, glass panes)
        self.obstacles = []  # (x0, y0, x1, y1, kind)
        self.spots = []
        self.hotspots = []  # things you can hover / click: screens, books, frames, objects
        self.rng = random.Random(11)
        self.lights = []
        # Stamped on every object added: `tw` is how much texture resolution it deserves in the bake atlas
        # (1 = average), `part` which exported mesh it ends up in (0 = the room, others are movable props).
        self.tw = 1.0
        self.part = 0

    # ------------------------------------------------------------------ materials
    def tex(self, key, folder, tile, tint=None, rough=1.0):
        self.m[key] = hb.pbr_material(key, os.path.join(self.root, "textures", folder), tile, tint, rough)
        return self.m[key]

    def solid(self, key, color, rough=0.7, metal=0.0, emit=None, strength=0.0):
        self.m[key] = hb.make_material(key, color, rough, metal, emit, strength)
        return self.m[key]

    def fabric(self, key, color, rough=0.85):
        m = self.solid(key, color, rough)
        bsdf = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        bsdf.inputs["Sheen Weight"].default_value = 0.6
        bsdf.inputs["Sheen Roughness"].default_value = 0.4
        return m

    def mat(self, key):
        return self.m[key] if isinstance(key, str) else key

    # ------------------------------------------------------------------ bookkeeping
    def room(self, rid):
        self.cur = rid
        self.rooms.setdefault(rid, [])

    def add(self, obj, hidden=False):
        # `hb._link` already linked it to the scene collection.
        obj["tw"] = float(self.tw)
        obj["part"] = int(self.part)
        (self.hidden if hidden else self.rooms[self.cur]).append(obj)
        return obj

    def obs(self, x0, y0, x1, y1, kind="prop"):
        self.obstacles.append((round(min(x0, x1), 3), round(min(y0, y1), 3), round(max(x0, x1), 3), round(max(y0, y1), 3), kind))

    # ------------------------------------------------------------------ mesh primitives
    def _obj(self, name, bm, mat, smooth=True, sharp_deg=48):
        if smooth:
            lim = math.radians(sharp_deg)
            for e in bm.edges:
                try:
                    e.smooth = len(e.link_faces) == 2 and e.calc_face_angle(0.0) < lim
                except ValueError:
                    e.smooth = True
            for f in bm.faces:
                f.smooth = True
        mesh = bpy.data.meshes.new(name)
        bm.to_mesh(mesh)
        bm.free()
        mesh.materials.append(self.mat(mat))
        return hb._link(bpy.data.objects.new(name, mesh))

    def box(self, x0, y0, z0, x1, y1, z1, mat, r=0.008, seg=2, name="box", hidden=False):
        cx, cy, cz = (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2
        hx, hy, hz = abs(x1 - x0) / 2, abs(y1 - y0) / 2, abs(z1 - z0) / 2
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=2.0)
        for v in bm.verts:
            v.co = Vector((cx + v.co.x * hx, cy + v.co.y * hy, cz + v.co.z * hz))
        r = min(r, min(hx, hy, hz) * 0.9)
        if r > 0.0015:
            segs = seg + 1 if SEG_MUL > 1 and r >= 0.006 else seg
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=r, offset_type="OFFSET", segments=segs, profile=0.5, affect="EDGES")
        return self.add(self._obj(name, bm, mat, smooth=r > 0.0015), hidden)

    def cyl(self, cx, cy, z0, z1, r, mat, r_top=None, seg=28, name="cyl", cap=True, rot=None, hidden=False):
        """Upright cylinder / cone frustum between z0 and z1."""
        bm = bmesh.new()
        h = z1 - z0
        bmesh.ops.create_cone(bm, cap_ends=cap, cap_tris=False, segments=_seg(seg), radius1=r, radius2=r if r_top is None else r_top, depth=h, calc_uvs=False)
        for v in bm.verts:
            v.co = Vector((cx + v.co.x, cy + v.co.y, z0 + h / 2 + v.co.z))
        return self.add(self._obj(name, bm, mat, sharp_deg=70), hidden)

    def rod(self, p0, p1, r, mat, seg=12, name="rod"):
        """Cylinder between two points."""
        a, b = Vector(p0), Vector(p1)
        d = b - a
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=_seg(seg), radius1=r, radius2=r, depth=d.length, calc_uvs=False)
        rot = d.to_track_quat("Z", "Y").to_matrix().to_4x4()
        m = Matrix.Translation((a + b) / 2) @ rot
        for v in bm.verts:
            v.co = m @ v.co
        return self.add(self._obj(name, bm, mat, sharp_deg=70))

    def ellipsoid(self, cx, cy, cz, rx, ry, rz, mat, seg=20, rings=12, name="blob", rot_z=0.0):
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=_seg(seg), v_segments=_seg(rings), radius=1.0, calc_uvs=False)
        m = Matrix.Translation((cx, cy, cz)) @ Matrix.Rotation(rot_z, 4, "Z")
        for v in bm.verts:
            v.co = m @ Vector((v.co.x * rx, v.co.y * ry, v.co.z * rz))
        return self.add(self._obj(name, bm, mat, sharp_deg=80))

    def lathe(self, cx, cy, profile, mat, seg=32, name="lathe"):
        """Surface of revolution. profile = [(radius, z), ...] bottom to top; radius 0 closes the end."""
        seg = _seg(seg)
        bm = bmesh.new()
        rings = []
        for rad, z in profile:
            if rad <= 1e-6:
                rings.append([bm.verts.new((cx, cy, z))])
            else:
                rings.append([bm.verts.new((cx + rad * math.cos(2 * math.pi * i / seg), cy + rad * math.sin(2 * math.pi * i / seg), z)) for i in range(seg)])
        for a, b in zip(rings[:-1], rings[1:]):
            for i in range(seg):
                j = (i + 1) % seg
                if len(a) == 1:
                    bm.faces.new((a[0], b[j], b[i]))
                elif len(b) == 1:
                    bm.faces.new((a[i], a[j], b[0]))
                else:
                    bm.faces.new((a[i], a[j], b[j], b[i]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        return self.add(self._obj(name, bm, mat, sharp_deg=60))

    def quad(self, p0, p1, p2, p3, mat, name="quad", double=False):
        """Flat quad with a 0..1 UV map (bottom-left, bottom-right, top-right, top-left) for pictures and screens."""
        bm = bmesh.new()
        vs = [bm.verts.new(p) for p in (p0, p1, p2, p3)]
        face = bm.faces.new(vs)
        uv = bm.loops.layers.uv.new("UVMap")
        for loop, (u, v) in zip(face.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
            loop[uv].uv = (u, v)
        return self.add(self._obj(name, bm, mat, smooth=False))

    # ------------------------------------------------------------------ imported assets
    def asset(self, mid, loc, rot=0.0, height=None, width=None, depth=None, scale=None, max_tris=9000, anchor="base", collide=None, tint=None):
        obj = hb.import_asset(self.root, mid, alpha_policy="drop", max_tris=max_tris)
        hb.place(obj, loc, rot, height=height, width=width, depth=depth, scale=scale, anchor=anchor)
        self.add(obj)
        if collide is not None:
            mn, mx = hb.asset_bounds(obj)
            pad = collide if isinstance(collide, (int, float)) and not isinstance(collide, bool) else 0.0
            self.obs(mn.x - pad, mn.y - pad, mx.x + pad, mx.y + pad)
        return obj

    # ------------------------------------------------------------------ small things
    def book_row(self, x, y, z, length, axis="x", hmin=0.17, hmax=0.30, depth=0.20, lean=0.18, palette=None):
        """A run of books standing on a shelf, starting at (x, y), spines facing south (-y) when axis='x'."""
        pal = palette or ["book_a", "book_b", "book_c", "book_d", "book_e", "book_f", "book_g", "book_h"]
        pos = 0.0
        out = []
        while pos < length - 0.03:
            w = self.rng.uniform(0.022, 0.05)
            if pos + w > length:
                break
            h = self.rng.uniform(hmin, hmax)
            d = depth * self.rng.uniform(0.82, 1.0)
            m = self.rng.choice(pal)
            if axis == "x":
                out.append(self.box(x + pos, y, z, x + pos + w, y + d, z + h, m, r=0.002, seg=1, name="book"))
            else:
                out.append(self.box(x, y + pos, z, x + d, y + pos + w, z + h, m, r=0.002, seg=1, name="book"))
            pos += w + 0.002
            if self.rng.random() < lean and pos < length - 0.25:
                # leaning stack end: a few books lying flat
                break
        return pos

    def stack(self, x, y, z, w, d, n, palette=None, hmax=0.04):
        pal = palette or ["book_a", "book_b", "book_c", "book_d", "book_e", "book_f"]
        for i in range(n):
            h = self.rng.uniform(0.02, hmax)
            sw, sd = w * self.rng.uniform(0.88, 1.0), d * self.rng.uniform(0.9, 1.0)
            ox, oy = (w - sw) / 2 + self.rng.uniform(-0.01, 0.01), (d - sd) / 2 + self.rng.uniform(-0.01, 0.01)
            self.box(x + ox, y + oy, z, x + ox + sw, y + oy + sd, z + h, self.rng.choice(pal), r=0.002, seg=1, name="book")
            z += h

    def leaf_cluster(self, cx, cy, cz, n, length, spread, up=0.9, mats=("leaf_a", "leaf_b", "leaf_c"), width=0.45, droop=0.5, seed=None):
        """Plants made of real leaf geometry (alpha-card plants can't live in a baked atlas)."""
        rng = random.Random(seed if seed is not None else self.rng.random())
        bm = bmesh.new()
        mats = list(mats)
        layer_cols = {}
        for _ in range(n):
            az = rng.uniform(0, 2 * math.pi)
            tilt = rng.uniform(0.15, 1.0) * spread  # from vertical
            ln = length * rng.uniform(0.7, 1.15)
            w = ln * width * rng.uniform(0.8, 1.1)
            dirh = Vector((math.cos(az), math.sin(az), 0))
            stem_dir = (dirh * math.sin(tilt) + Vector((0, 0, math.cos(tilt) * up))).normalized()
            base = Vector((cx + rng.uniform(-0.02, 0.02), cy + rng.uniform(-0.02, 0.02), cz + rng.uniform(0, 0.04)))
            side = stem_dir.cross(Vector((0, 0, 1)))
            if side.length < 1e-4:
                side = Vector((1, 0, 0))
            side.normalize()
            # leaf: base, two widest points at ~40%, tip drooping; a fold along the midrib
            mid = base + stem_dir * ln * 0.45
            tip = base + stem_dir * ln + Vector((0, 0, -ln * droop * 0.35)) + dirh * ln * 0.1
            fold = Vector((0, 0, -w * 0.12))
            vb = bm.verts.new(base)
            vl = bm.verts.new(mid + side * w * 0.5 + fold)
            vr = bm.verts.new(mid - side * w * 0.5 + fold)
            vm = bm.verts.new(mid - fold * 0.2)
            vt = bm.verts.new(tip)
            fs = [bm.faces.new((vb, vr, vm)), bm.faces.new((vb, vm, vl)), bm.faces.new((vm, vr, vt)), bm.faces.new((vm, vt, vl))]
            mi = rng.randrange(len(mats))
            for f in fs:
                f.material_index = mi
        mesh = bpy.data.meshes.new("leaves")
        bm.to_mesh(mesh)
        bm.free()
        for k in mats:
            mesh.materials.append(self.mat(k))
        obj = hb._link(bpy.data.objects.new("leaves", mesh))
        return self.add(obj)

    def pot(self, cx, cy, z0, h, r_top, mat="ceramic_white", soil=True):
        prof = [(r_top * 0.62, z0), (r_top * 0.7, z0 + 0.01), (r_top, z0 + h * 0.96), (r_top * 0.97, z0 + h)]
        self.lathe(cx, cy, prof, mat, name="pot")
        if soil:
            self.cyl(cx, cy, z0 + h * 0.8, z0 + h * 0.9, r_top * 0.92, "soil", name="soil")
        # solid inside so light doesn't leak
        self.cyl(cx, cy, z0 + 0.012, z0 + h * 0.8, r_top * 0.72, mat, name="potfill")

    def plant(self, cx, cy, z0=0.0, scale=1.0, kind="ficus", pot_mat="ceramic_white"):
        s = scale
        if kind == "ficus":  # fiddle-leaf fig: bare trunk, crown of big leaves
            self.pot(cx, cy, z0, 0.34 * s, 0.2 * s, pot_mat)
            self.cyl(cx, cy, z0 + 0.3 * s, z0 + 1.35 * s, 0.018 * s, "bark", r_top=0.012 * s, seg=8, name="trunk")
            self.leaf_cluster(cx, cy, z0 + 0.75 * s, int(34 * s), 0.34 * s, 1.5, up=1.0, width=0.62, droop=0.3)
            self.leaf_cluster(cx, cy, z0 + 1.15 * s, int(22 * s), 0.3 * s, 1.2, up=1.0, width=0.62, droop=0.3)
        elif kind == "monstera":
            self.pot(cx, cy, z0, 0.3 * s, 0.22 * s, pot_mat)
            self.leaf_cluster(cx, cy, z0 + 0.3 * s, int(26 * s), 0.52 * s, 1.1, up=1.2, width=0.9, droop=0.8)
        elif kind == "snake":  # upright sword leaves
            self.pot(cx, cy, z0, 0.3 * s, 0.17 * s, pot_mat)
            self.leaf_cluster(cx, cy, z0 + 0.28 * s, int(14 * s), 0.75 * s, 0.35, up=1.4, width=0.2, droop=0.05, mats=("leaf_b", "leaf_c"))
        elif kind == "bush":  # low, bushy
            self.pot(cx, cy, z0, 0.26 * s, 0.2 * s, pot_mat)
            self.leaf_cluster(cx, cy, z0 + 0.25 * s, int(40 * s), 0.28 * s, 1.3, up=0.9, width=0.5, droop=0.5)
        elif kind == "trailing":
            self.pot(cx, cy, z0, 0.2 * s, 0.13 * s, pot_mat)
            self.leaf_cluster(cx, cy, z0 + 0.2 * s, int(30 * s), 0.3 * s, 1.5, up=0.5, width=0.5, droop=1.4)

    def frame(self, cx, cy, cz, w, h, facing, art, depth=0.03, mat_frame="frame_black", mount=0.0):
        """Picture frame on a wall. facing: 'S' (visible from south, mounted on a north-side wall), 'N', 'E', 'W'."""
        t = 0.025
        fw = 0.018
        if facing in ("S", "N"):
            y = cy
            s = -1 if facing == "S" else 1  # direction the frame faces, in y
            y0, y1 = (y, y + depth) if facing == "N" else (y - depth, y)
            self.box(cx - w / 2, y0, cz - h / 2, cx + w / 2, y1, cz + h / 2, mat_frame, r=0.004, name="frame")
            pa = y0 - 0.002 if facing == "S" else y1 + 0.002
            a, b = cx - w / 2 + fw, cx + w / 2 - fw
            z0, z1 = cz - h / 2 + fw, cz + h / 2 - fw
            if facing == "S":
                self.quad((a, pa, z0), (b, pa, z0), (b, pa, z1), (a, pa, z1), art, "art")
            else:
                self.quad((b, pa, z0), (a, pa, z0), (a, pa, z1), (b, pa, z1), art, "art")
        else:
            x = cx
            x0, x1 = (x, x + depth) if facing == "E" else (x - depth, x)
            self.box(x0, cy - w / 2, cz - h / 2, x1, cy + w / 2, cz + h / 2, mat_frame, r=0.004, name="frame")
            pa = x1 + 0.002 if facing == "E" else x0 - 0.002
            a, b = cy - w / 2 + fw, cy + w / 2 - fw
            z0, z1 = cz - h / 2 + fw, cz + h / 2 - fw
            if facing == "E":
                self.quad((pa, a, z0), (pa, b, z0), (pa, b, z1), (pa, a, z1), art, "art")
            else:
                self.quad((pa, b, z0), (pa, a, z0), (pa, a, z1), (pa, b, z1), art, "art")

    # ------------------------------------------------------------------ furniture
    def sofa(self, x0, y0, w, d, mat="boucle", facing="S", seat_h=0.42, back_h=0.86, arm=0.16, cushions=3, legs="oak", obstacle=True):
        """Modern low sofa, `facing` is the direction the sitter looks ('S' => back against the north side).
        Built for facing S at (x0, y0) as the south-west corner, then turned for other directions."""
        before = len(self.rooms[self.cur])
        base = 0.1
        self.box(x0, y0, base, x0 + w, y0 + d, seat_h - 0.1, mat, r=0.05, seg=3, name="sofa_base")
        # back
        self.box(x0 + arm * 0.5, y0 + d - 0.2, base + 0.1, x0 + w - arm * 0.5, y0 + d, back_h, mat, r=0.07, seg=3, name="sofa_back")
        # arms
        for ax in (x0, x0 + w - arm):
            self.box(ax, y0, base, ax + arm, y0 + d, seat_h + 0.2, mat, r=0.07, seg=3, name="sofa_arm")
        # seat cushions + back cushions
        inner0, inner1 = x0 + arm, x0 + w - arm
        cw = (inner1 - inner0) / cushions
        for i in range(cushions):
            cx0 = inner0 + i * cw + 0.005
            self.box(cx0, y0 + 0.02, seat_h - 0.12, cx0 + cw - 0.01, y0 + d - 0.2, seat_h + 0.06, mat, r=0.06, seg=4, name="cushion")
            self.box(cx0 + 0.02, y0 + d - 0.32, seat_h + 0.04, cx0 + cw - 0.03, y0 + d - 0.17, back_h - 0.08, mat, r=0.06, seg=4, name="back_cushion")
        for lx, ly in ((x0 + 0.1, y0 + 0.1), (x0 + w - 0.1, y0 + 0.1), (x0 + 0.1, y0 + d - 0.1), (x0 + w - 0.1, y0 + d - 0.1)):
            self.cyl(lx, ly, 0, base + 0.01, 0.025, legs, r_top=0.018, seg=10, name="leg")
        parts = self.rooms[self.cur][before:]
        return parts

    def chair_office(self, cx, cy, rot=0.0, mat="chair_fabric", frame="black_metal"):
        """Mesh-style task chair with five-star base, built facing south (-y), then turned by rot (radians)."""
        before = len(self.rooms[self.cur])
        self.cyl(cx, cy, 0.0, 0.05, 0.03, frame, seg=12, name="hub")
        self.cyl(cx, cy, 0.05, 0.4, 0.022, frame, seg=12, name="gas")
        for i in range(5):
            a = 2 * math.pi * i / 5 + math.pi / 10
            end = (cx + 0.32 * math.cos(a), cy + 0.32 * math.sin(a))
            self.rod((cx, cy, 0.055), (end[0], end[1], 0.055), 0.018, frame, name="star")
            self.cyl(end[0], end[1], 0.0, 0.05, 0.026, "rubber", seg=10, name="caster")
        self.box(cx - 0.25, cy - 0.24, 0.42, cx + 0.25, cy + 0.24, 0.5, mat, r=0.035, seg=3, name="seat")
        self.box(cx - 0.23, cy + 0.2, 0.52, cx + 0.23, cy + 0.26, 0.98, mat, r=0.03, seg=3, name="back")
        self.box(cx - 0.05, cy + 0.17, 0.44, cx + 0.05, cy + 0.22, 0.56, frame, r=0.01, name="stem")
        for sx in (-1, 1):
            self.box(cx + sx * 0.27 - 0.015, cy - 0.12, 0.62, cx + sx * 0.27 + 0.015, cy + 0.14, 0.645, "rubber", r=0.008, name="armrest")
            self.box(cx + sx * 0.27 - 0.01, cy + 0.1, 0.5, cx + sx * 0.27 + 0.01, cy + 0.14, 0.63, frame, r=0.004, name="armpost")
        parts = self.rooms[self.cur][before:]
        self._rotate(parts, cx, cy, rot)
        return parts

    def _rotate(self, objs, cx, cy, rot):
        if abs(rot) < 1e-6:
            return
        m = Matrix.Translation((cx, cy, 0)) @ Matrix.Rotation(rot, 4, "Z") @ Matrix.Translation((-cx, -cy, 0))
        for o in objs:
            o.data.transform(m)
            o.data.update()

    def monitor(self, cx, y, z, w=0.62, h=0.36, screen_mat="screen_code", rot=0.0, stand_depth=0.18):
        """Monitor with its back at y (screen faces south), on a desk at height z."""
        before = len(self.rooms[self.cur])
        self.box(cx - w / 2, y - 0.025, z + 0.1, cx + w / 2, y + 0.0, z + 0.1 + h, "black_plastic", r=0.006, name="monitor")
        self.quad((cx - w / 2 + 0.008, y - 0.0265, z + 0.108), (cx + w / 2 - 0.008, y - 0.0265, z + 0.108), (cx + w / 2 - 0.008, y - 0.0265, z + 0.092 + h), (cx - w / 2 + 0.008, y - 0.0265, z + 0.092 + h), screen_mat, "screen")
        self.box(cx - 0.02, y + 0.0, z + 0.03, cx + 0.02, y + 0.03, z + 0.1 + h * 0.5, "black_metal", r=0.004, name="neck")
        self.box(cx - 0.12, y - 0.1, z, cx + 0.12, y + 0.08, z + 0.016, "black_metal", r=0.006, name="foot")
        parts = self.rooms[self.cur][before:]
        self._rotate(parts, cx, y, rot)
        return parts

    def keyboard(self, cx, cy, z, w=0.42, d=0.14, mat="kb_white"):
        self.box(cx - w / 2, cy - d / 2, z, cx + w / 2, cy + d / 2, z + 0.016, mat, r=0.005, name="keyboard")
        self.box(cx - w / 2 + 0.01, cy - d / 2 + 0.01, z + 0.014, cx + w / 2 - 0.01, cy + d / 2 - 0.01, z + 0.019, "kb_keys", r=0.002, seg=1, name="keys")

    def desk(self, x0, y0, w, d, h=0.75, top="walnut", frame="black_metal", obstacle=True, drawers=False):
        t = 0.035
        self.box(x0, y0, h - t, x0 + w, y0 + d, h, top, r=0.01, name="desk_top")
        for lx in (x0 + 0.05, x0 + w - 0.05):
            self.box(lx - 0.02, y0 + 0.06, 0, lx + 0.02, y0 + d - 0.06, h - t, frame, r=0.004, name="desk_leg")
            self.box(lx - 0.02, y0 + 0.06, 0, lx + 0.02, y0 + 0.1, 0.04, frame, r=0.004, name="foot")
            self.box(lx - 0.02, y0 + d - 0.1, 0, lx + 0.02, y0 + d - 0.06, 0.04, frame, r=0.004, name="foot")
        self.box(x0 + 0.05, y0 + d - 0.12, h - 0.15, x0 + w - 0.05, y0 + d - 0.1, h - t, frame, r=0.003, name="desk_rail")
        if drawers:
            self.box(x0 + w - 0.5, y0 + 0.05, 0.2, x0 + w - 0.06, y0 + d - 0.05, h - t, top, r=0.01, name="desk_drawers")
            for i in range(3):
                self.box(x0 + w - 0.5, y0 + 0.045, 0.22 + i * 0.165, x0 + w - 0.06, y0 + 0.052, 0.36 + i * 0.165, "walnut_dark", r=0.003, name="drawer_face")
        if obstacle:
            self.obs(x0, y0, x0 + w, y0 + d)

    def table_round(self, cx, cy, r, h, top="oak", base="black_metal", obstacle=True):
        self.cyl(cx, cy, h - 0.03, h, r, top, seg=40, name="table_top")
        self.cyl(cx, cy, 0.0, 0.025, r * 0.5, base, seg=24, name="table_foot")
        self.cyl(cx, cy, 0.025, h - 0.03, 0.035, base, seg=12, name="table_stem")
        if obstacle:
            self.obs(cx - r, cy - r, cx + r, cy + r)

    def rug(self, x0, y0, x1, y1, mat, z=0.012):
        self.box(x0, y0, 0, x1, y1, z, mat, r=0.004, seg=1, name="rug")

    def rug_round(self, cx, cy, r, mat, z=0.012):
        self.cyl(cx, cy, 0, z, r, mat, seg=48, name="rug")

    def curtain(self, x0, x1, y, z0, z1, mat="curtain_linen", folds=14, depth=0.05, facing="S"):
        """Pleated curtain panel along x at wall plane y (hangs on the room side of that wall)."""
        bm = bmesh.new()
        n = folds * 4
        cols = []
        sgn = -1 if facing == "S" else 1  # room side relative to wall: a north wall's room is to the south (-y)
        for i in range(n + 1):
            u = i / n
            x = x0 + (x1 - x0) * u
            yy = y + sgn * depth * (0.5 + 0.5 * math.sin(u * folds * 2 * math.pi))
            cols.append((bm.verts.new((x, yy, z0)), bm.verts.new((x, yy, z1))))
        for a, b in zip(cols[:-1], cols[1:]):
            bm.faces.new((a[0], b[0], b[1], a[1]))
        for e in bm.edges:
            e.smooth = True
        for f in bm.faces:
            f.smooth = True
        mesh = bpy.data.meshes.new("curtain")
        bm.to_mesh(mesh)
        bm.free()
        mesh.materials.append(self.mat(mat))
        return self.add(hb._link(bpy.data.objects.new("curtain", mesh)))

    def lamp_floor(self, cx, cy, h=1.6, shade_r=0.2, color=(1.0, 0.78, 0.5), power=80, shade="lampshade", base="black_metal"):
        self.cyl(cx, cy, 0, 0.025, 0.14, base, seg=24, name="lamp_base")
        self.cyl(cx, cy, 0.025, h - 0.3, 0.013, base, seg=10, name="lamp_pole")
        self.cyl(cx, cy, h - 0.32, h, shade_r, shade, r_top=shade_r * 0.75, seg=32, name="lampshade", cap=False)
        hb.add_light("POINT", "floor_lamp", (cx, cy, h - 0.15), power, color=color, size=0.12)

    def lamp_table(self, cx, cy, z, h=0.38, shade_r=0.13, color=(1.0, 0.78, 0.5), power=40, base_mat="ceramic_white"):
        self.lathe(cx, cy, [(0.0, z), (0.07, z), (0.075, z + 0.04), (0.04, z + h * 0.5), (0.025, z + h * 0.78)], base_mat, name="lamp_body")
        self.cyl(cx, cy, z + h * 0.62, z + h, shade_r, "lampshade", r_top=shade_r * 0.8, seg=28, name="lampshade", cap=False)
        hb.add_light("POINT", "table_lamp", (cx, cy, z + h * 0.8), power, color=color, size=0.08)

    def mug(self, cx, cy, z, mat="ceramic_white"):
        self.lathe(cx, cy, [(0.0, z), (0.035, z), (0.04, z + 0.01), (0.042, z + 0.09), (0.036, z + 0.09)], mat, seg=18, name="mug")
        self.cyl(cx, cy, z + 0.08, z + 0.082, 0.036, "coffee", seg=18, name="coffee")
        self.rod((cx + 0.04, cy, z + 0.025), (cx + 0.075, cy, z + 0.045), 0.006, mat, name="handle")
        self.rod((cx + 0.075, cy, z + 0.045), (cx + 0.04, cy, z + 0.07), 0.006, mat, name="handle")

    def shelf_unit(self, x0, y0, w, d, h, rows, mat="oak", back=True, sides=0.025, books=True, objects=True, plank=0.025, depth_books=None, obstacle=True):
        """Open bookcase against a north wall (back at y0+d): books and objects fill it. Returns shelf top surfaces."""
        self.box(x0, y0, 0, x0 + sides, y0 + d, h, mat, r=0.004, name="shelf_side")
        self.box(x0 + w - sides, y0, 0, x0 + w, y0 + d, h, mat, r=0.004, name="shelf_side")
        if back:
            self.box(x0 + sides, y0 + d - 0.01, 0, x0 + w - sides, y0 + d, h, mat, r=0.002, seg=1, name="shelf_back")
        gap = (h - plank) / rows
        for i in range(rows + 1):
            z = i * gap if i < rows else h - plank
            self.box(x0 + sides, y0, z, x0 + w - sides, y0 + d - 0.01, z + plank, mat, r=0.004, name="shelf_plank")
        for i in range(rows):
            z = i * gap + plank
            avail = gap - plank
            if books and avail > 0.2:
                length = (w - 2 * sides) * self.rng.uniform(0.55, 0.9)
                start = x0 + sides + 0.02 + self.rng.uniform(0, 0.05)
                used = self.book_row(start, y0 + 0.03, z, length - 0.02, hmin=0.17, hmax=min(0.31, avail - 0.03), depth=d - 0.08)
                if objects and used < (w - 2 * sides) - 0.18:
                    ox = start + used + 0.05
                    kind = self.rng.choice(["vase", "plant", "stack", "box"])
                    if kind == "vase" and avail > 0.28:
                        self.lathe(ox + 0.07, y0 + d / 2, [(0, z), (0.05, z), (0.065, z + 0.1), (0.035, z + 0.2), (0.03, z + 0.24), (0.04, z + 0.26)], self.rng.choice(["ceramic_white", "ceramic_terra", "ceramic_sage"]), seg=20, name="vase")
                    elif kind == "plant":
                        self.pot(ox + 0.08, y0 + d / 2, z, 0.1, 0.07, "ceramic_terra")
                        self.leaf_cluster(ox + 0.08, y0 + d / 2, z + 0.1, 12, 0.14, 1.4, up=0.8, width=0.5, droop=1.0)
                    elif kind == "stack":
                        self.stack(ox, y0 + 0.04, z, 0.2, 0.16, 3)
                    else:
                        self.box(ox, y0 + 0.04, z, ox + 0.17, y0 + 0.2, z + 0.14, self.rng.choice(["wicker_mat", "box_cream"]), r=0.01, name="box")
        if obstacle:
            self.obs(x0, y0, x0 + w, y0 + d)

    def shelf_rot(self, cx, cy, w, d, h, rows, rot_deg, **kw):
        """Bookcase centred at (cx, cy), turned about Z: 0 = back to the north wall, 90 = back to the west wall,
        -90 = back to the east wall, 180 = back to the south."""
        before = len(self.rooms[self.cur])
        self.shelf_unit(cx - w / 2, cy - d / 2, w, d, h, rows, obstacle=False, **kw)
        parts = self.rooms[self.cur][before:]
        self._rotate(parts, cx, cy, math.radians(rot_deg))
        if abs(rot_deg) % 180 < 1:
            self.obs(cx - w / 2, cy - d / 2, cx + w / 2, cy + d / 2)
        else:
            self.obs(cx - d / 2, cy - w / 2, cx + d / 2, cy + w / 2)
        return parts
