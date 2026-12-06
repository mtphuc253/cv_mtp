"""Download CC0 assets from Poly Haven into a cache folder.

Usage:  python -I fetch_assets.py <cache_dir>

Everything fetched is CC0 (https://polyhaven.com/license). Files are untrusted
data: they are stored in their own folder and only ever read by Blender.
"""
import json
import os
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor

UA = {"User-Agent": "portfolio-house-build"}
API = "https://api.polyhaven.com"

TEXTURES = [
    # floors
    "herringbone_parquet", "laminate_floor_03", "oak_wood_planks", "diagonal_parquet", "terrazzo_tiles",
    "brown_floor_tiles", "concrete_floor_painted", "brushed_concrete", "raw_wooden_floor_01",
    # walls
    "beige_wall_001", "beige_wall_002", "painted_plaster_wall", "white_plaster_02", "plastered_wall",
    "plaster_grey_04", "ceiling_interior",
    # wood / veneer
    "oak_veneer_01", "american_walnut_veneer", "black_walnut_veneer_01", "ash_veneer", "plywood",
    "bamboo_veneer", "grey_oak_veneer_01", "mocha_oak_veneer",
    # fabric / leather
    "rough_linen", "wool_boucle", "velour_velvet", "terry_cloth", "ribbed_corduroy", "curly_teddy_natural",
    "knitted_fleece", "fabric_leather_02", "leather_white", "brown_leather", "gingham_check", "denim_fabric",
    "hessian_230", "tatami_mat_borderless",
    # metal
    "metal_plate",
]

MODELS = [
    "Sofa_01", "sofa_02", "sofa_03", "ArmChair_01", "modern_arm_chair_01", "mid_century_lounge_chair",
    "modern_coffee_table_01", "modern_coffee_table_02", "coffee_table_round_01", "side_table_01",
    "side_table_tall_01", "modern_wooden_cabinet", "drawer_cabinet", "Shelf_01", "Ottoman_01",
    "potted_plant_01", "potted_plant_02", "potted_plant_04", "calathea_orbifolia_01", "pachira_aquatica_01",
    "anthurium_botany_01", "fern_02", "throw_pillows_01", "desk_lamp_arm_01", "modern_ceiling_lamp_01",
    "fancy_picture_frame_01", "fancy_picture_frame_02", "hanging_picture_frame_01", "hanging_picture_frame_02",
    "standing_picture_frame_01", "standing_picture_frame_02", "mantel_clock_01", "ceramic_vase_02",
    "ceramic_vase_03", "ceramic_vase_04", "wicker_basket_01", "wicker_basket_02", "ceramic_pot",
    "dining_chair_02", "WoodenTable_01", "WoodenTable_02", "WoodenTable_03", "gaming_console", "ceiling_fan",
    "wooden_bookshelf_worn", "ornate_mirror_01", "chess_set", "planter_pot_clay", "wooden_display_shelves_01",
    "brass_vase_01", "metal_jug", "lightbulb_01",
    # office build: real books, stationery and desk clutter
    "decorative_book_set_01", "book_encyclopedia_set_01", "stationery_supplies", "office_notepads", "wall_clock",
    "round_spectacles", "alarm_clock_01", "steel_frame_shelves_03", "postcard_set_01", "hanging_picture_frame_03",
    "ceramic_vase_01", "binder_notebook", "Camera_01", "gamepad", "tea_set_01", "lightbulb_led",
]

# Surfaces the camera gets close to: diffuse maps at 2k so the grain and weave stay sharp in close-ups.
TEXTURES_2K = [
    "wood_floor", "laminate_floor_02", "plank_flooring_02", "plank_flooring_04", "wooden_floor_02", "rectangular_parquet",
    "oak_wood_planks", "herringbone_parquet",
    "american_walnut_veneer", "natural_walnut_veneer", "walnut_veneer", "smoked_walnut_veneer", "white_oak_veneer",
    "oak_veneer_03", "teak_veneer", "black_walnut_veneer_01",
    "plastered_wall_04", "white_plaster_02", "painted_plaster_wall", "plaster_grey_04",
    "rough_linen", "wool_boucle", "poly_wool_herringbone", "fabric_pattern_07", "quatrefoil_jacquard_fabric",
    "velour_velvet", "knitted_fleece", "book_pattern", "denim_fabric",
    "brown_leather", "leather_red_02", "fabric_leather_01", "leather_white",
    "metal_plate", "metal_plate_02",
]


def get_json(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
        return json.load(r)


def get_file(url, dest):
    if os.path.exists(dest) and os.path.getsize(dest) > 0:
        return
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r:
        data = r.read()
    with open(dest, "wb") as f:
        f.write(data)


def fetch_texture(root, tid, res="1k"):
    try:
        files = get_json(f"{API}/files/{tid}")
        out = os.path.join(root, "textures", tid)
        got = []
        # 1k gets every map the bake material uses; 2k only the colour map the web page shows
        maps = (("Diffuse", "diff"), ("Rough", "rough"), ("nor_gl", "nor_gl")) if res == "1k" else (("Diffuse", "diff"),)
        if res != "1k":
            fetch_texture(root, tid, "1k")
        for key, tag in maps:
            entry = files.get(key, {}).get(res, {}).get("jpg")
            if entry is None:
                continue
            get_file(entry["url"], os.path.join(out, f"{tid}_{tag}_{res}.jpg"))
            got.append(tag)
        return tid, got
    except Exception as e:  # noqa: BLE001
        return tid, f"ERR {e}"


def fetch_model(root, mid, res="1k"):
    try:
        files = get_json(f"{API}/files/{mid}")
        entry = files["gltf"][res]["gltf"]
        out = os.path.join(root, "models", mid)
        get_file(entry["url"], os.path.join(out, f"{mid}.gltf"))
        total = entry.get("size", 0)
        for rel, inc in entry.get("include", {}).items():
            get_file(inc["url"], os.path.join(out, rel))
            total += inc.get("size", 0)
        return mid, f"{total / 1e6:.1f} MB"
    except Exception as e:  # noqa: BLE001
        return mid, f"ERR {e}"


def main():
    root = sys.argv[1]
    os.makedirs(root, exist_ok=True)
    with ThreadPoolExecutor(8) as ex:
        for tid, res in ex.map(lambda t: fetch_texture(root, t), TEXTURES):
            print("tex", tid, res, flush=True)
        for tid, res in ex.map(lambda t: fetch_texture(root, t, "2k"), TEXTURES_2K):
            print("tex2k", tid, res, flush=True)
        for mid, res in ex.map(lambda m: fetch_model(root, m), MODELS):
            print("model", mid, res, flush=True)


if __name__ == "__main__":
    main()
