"""Shrink the albedo textures the page ships: every PNG in <assets>/tex becomes a WebP (same pixels, about a
tenth of the bytes), and the manifest(s) are rewritten to point at the new names. Safe to run again.

    python tools/house/optimize_textures.py [assets_dir] [manifest.json ...]

Defaults: public/house/office and src/components/house/office.json. Run it after build_office.py's 'bake' mode,
which writes the PNGs (the materials that have an alpha input) and the manifest that names them. Needs Pillow.

An image that carries real transparency keeps its alpha channel; one that is fully opaque is stored as RGB.
Bump ASSET_VERSION in src/components/house/office-data.js afterwards: the files are cached for a year.
"""

import os
import sys

from PIL import Image, ImageChops, ImageStat

QUALITY = 90


def main():
    root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
    assets = sys.argv[1] if len(sys.argv) > 1 else os.path.join(root, "public", "house", "office")
    manifests = sys.argv[2:] or [os.path.join(root, "src", "components", "house", "office.json")]
    tex = os.path.join(assets, "tex")

    renamed = {}
    before = after = 0
    for name in sorted(os.listdir(tex)):
        if not name.lower().endswith(".png"):
            continue
        src = os.path.join(tex, name)
        image = Image.open(src)
        image.load()
        has_alpha = "A" in image.getbands() or "transparency" in image.info
        image = image.convert("RGBA" if has_alpha else "RGB")
        if has_alpha and image.getchannel("A").getextrema()[0] == 255:
            image = image.convert("RGB")  # an alpha channel that is opaque everywhere is dead weight
        out = os.path.splitext(name)[0] + ".webp"
        dst = os.path.join(tex, out)
        image.save(dst, "WEBP", quality=QUALITY, method=6, alpha_quality=100)

        # how far the lossy copy is from the original: root-mean-square error over all channels, out of 255
        error = max(ImageStat.Stat(ImageChops.difference(image, Image.open(dst).convert(image.mode))).rms)
        before += os.path.getsize(src)
        after += os.path.getsize(dst)
        print(f"{name:48s} {image.mode:4s} {os.path.getsize(src) // 1024:5d} KB -> {os.path.getsize(dst) // 1024:4d} KB  rms error {error:.2f}")
        os.remove(src)
        renamed[f"tex/{name}"] = f"tex/{out}"

    for path in manifests:
        with open(path, encoding="utf-8", newline="") as f:
            text = f.read()
        for old, new in renamed.items():
            text = text.replace(f'"{old}"', f'"{new}"')
        with open(path, "w", encoding="utf-8", newline="") as f:
            f.write(text)
    print(f"{len(renamed)} textures: {before / 1048576:.1f} MB -> {after / 1048576:.2f} MB; rewrote {len(manifests)} manifest(s)")


if __name__ == "__main__":
    main()
