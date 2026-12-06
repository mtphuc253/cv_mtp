"""Contact sheet of Poly Haven diffuse maps: blender -b --python texture_sheet.py -- <assets_root> <out_png> <cols> <ids...>"""
import os, sys, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, hb, numpy as np
a = hb.script_args(); root, out, cols, ids = a[0], a[1], int(a[2]), a[3:]
C = 220
cells = []
for i in ids:
    d = os.path.join(root, "textures", i)
    f = next(x for x in os.listdir(d) if "_diff" in x)
    img = bpy.data.images.load(os.path.join(d, f)); img.scale(C, C)
    px = np.empty(C * C * 4, dtype=np.float32); img.pixels.foreach_get(px); cells.append(px.reshape(C, C, 4))
rows = math.ceil(len(cells) / cols)
sheet = np.ones((rows * C, cols * C, 4), dtype=np.float32)
for k, c in enumerate(cells):
    r, q = divmod(k, cols); top = (rows - 1 - r) * C; sheet[top:top + C, q * C:(q + 1) * C] = c
o = bpy.data.images.new("s", cols * C, rows * C, alpha=False); o.colorspace_settings.name = "sRGB"
o.pixels.foreach_set(sheet.ravel()); o.filepath_raw = out; o.file_format = "PNG"; o.save(); print("ok", ids)
