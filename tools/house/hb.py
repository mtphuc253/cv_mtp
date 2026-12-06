"""House builder helpers, run inside Blender (headless):

    blender -b --factory-startup --python tools/house/<script>.py -- <args>

Conventions: metres, Blender Z-up. The glTF exporter turns Blender (x, y, z) into three.js (x, z, -y), so the
web layout's "z grows south" is Blender's -y. Every piece of static geometry is built with its vertices in world
coordinates and its origin at (0, 0, 0): that makes the Object texture coordinates equal world coordinates, which
is what lets materials tile at a real-world scale without any UV work.
"""

import math
import os
import sys
import time

import bmesh
import bpy
from mathutils import Matrix, Vector


# ----------------------------------------------------------------------------------------------- scene


def new_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    return scene


def log(*a):
    print("[house]", *a, flush=True)


# ------------------------------------------------------------------------------------------- materials


def make_material(name, color=(0.8, 0.8, 0.8), roughness=0.7, metallic=0.0, emission=None, strength=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emission is not None:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = strength
    return mat


def pbr_material(name, folder, tile_m=1.0, tint=None, rough_mult=1.0, uv=None):
    """Principled material from a Poly Haven texture folder (files named *_diff*, *_rough*, *_nor_gl*).
    Mapped with box projection in world space, `tile_m` metres per repeat; or, with `uv`, through that UV map
    (whose coordinates are then already in repeats, see box_uv)."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat["tile"] = float(tile_m)
    nt = mat.node_tree
    nodes, links = nt.nodes, nt.links
    bsdf = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")

    def find(key):
        # highest resolution first: *_2k sorts after *_1k
        for f in sorted(os.listdir(folder), reverse=True):
            if key in f.lower():
                return os.path.join(folder, f)
        return None

    if uv:
        uvn = nodes.new("ShaderNodeUVMap")
        uvn.uv_map = uv
        vec = uvn.outputs["UV"]
    else:
        coord = nodes.new("ShaderNodeTexCoord")
        mapping = nodes.new("ShaderNodeMapping")
        mapping.inputs["Scale"].default_value = (1 / tile_m,) * 3
        links.new(coord.outputs["Object"], mapping.inputs["Vector"])
        vec = mapping.outputs["Vector"]

    def image_node(path, colorspace):
        n = nodes.new("ShaderNodeTexImage")
        n.image = bpy.data.images.load(path, check_existing=True)
        n.image.colorspace_settings.name = colorspace
        if not uv:
            n.projection = "BOX"
            n.projection_blend = 0.25
        links.new(vec, n.inputs["Vector"])
        return n

    diff = find("_diff")
    if diff:
        d = image_node(diff, "sRGB")
        if tint:
            mix = nodes.new("ShaderNodeMix")
            mix.data_type = "RGBA"
            mix.blend_type = "MULTIPLY"
            mix.inputs["Factor"].default_value = 1.0
            mix.inputs["B"].default_value = (*tint, 1.0)
            links.new(d.outputs["Color"], mix.inputs["A"])
            links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
        else:
            links.new(d.outputs["Color"], bsdf.inputs["Base Color"])
    rough = find("_rough")
    if rough:
        r = image_node(rough, "Non-Color")
        if rough_mult != 1.0:
            m = nodes.new("ShaderNodeMath")
            m.operation = "MULTIPLY"
            m.inputs[1].default_value = rough_mult
            links.new(r.outputs["Color"], m.inputs[0])
            links.new(m.outputs["Value"], bsdf.inputs["Roughness"])
        else:
            links.new(r.outputs["Color"], bsdf.inputs["Roughness"])
    nor = find("_nor_gl")
    if nor:
        n = image_node(nor, "Non-Color")
        nm = nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = 0.6
        links.new(n.outputs["Color"], nm.inputs["Color"])
        links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


# ---------------------------------------------------------------------------------------------- geometry


def _link(obj, coll=None):
    (coll or bpy.context.scene.collection).objects.link(obj)
    return obj


def box(name, x0, y0, z0, x1, y1, z1, mat, coll=None):
    """Axis-aligned box from two corners, in world coordinates."""
    cx, cy, cz = (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2
    hx, hy, hz = abs(x1 - x0) / 2, abs(y1 - y0) / 2, abs(z1 - z0) / 2
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2.0)
    for v in bm.verts:
        v.co = Vector((cx + v.co.x * hx, cy + v.co.y * hy, cz + v.co.z * hz))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat)
    return _link(bpy.data.objects.new(name, mesh), coll)


def join(objs, name):
    """Join objects (already in world space) into one."""
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = name
    obj.data.name = name
    return obj


# -------------------------------------------------------------------------------------------------- assets


def _material_has_alpha(mat):
    if not mat or not mat.use_nodes:
        return False
    bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        return False
    a = bsdf.inputs["Alpha"]
    return a.is_linked or a.default_value < 0.999


def _material_is_glass(mat):
    """Glass, clear covers and lenses: blended or transmissive. Alpha-tested leaves are not glass."""
    if not mat or not mat.use_nodes:
        return False
    if "glass" in mat.name.lower() or getattr(mat, "blend_method", "") == "BLEND":
        return True
    bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        return False
    t = bsdf.inputs.get("Transmission Weight")
    if t and (t.is_linked or t.default_value > 0.5):
        return True
    a = bsdf.inputs["Alpha"]
    return not a.is_linked and a.default_value < 0.5


def _decimate(obj, max_tris):
    tris = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    if tris <= max_tris:
        return
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    mod = obj.modifiers.new("dec", "DECIMATE")
    mod.ratio = max_tris / tris
    bpy.ops.object.modifier_apply(modifier=mod.name)


def import_asset(root, mid, alpha_policy="drop", max_tris=None, keep=None, caps=None):
    """Import a Poly Haven glTF as one mesh object whose vertices are in world space (origin at 0).

    The importer's first UV layer becomes 'UVMap' (the others are dropped) and is pinned with explicit UV Map
    nodes so the later 'Bake' layer can't hijack the albedo lookups. alpha_policy 'drop' deletes faces of
    see-through materials (glass, leaf cards); 'cutout' keeps alpha-tested ones (leaves: the web shader cuts them
    out the same way) and drops only glass. `keep` lists object-name suffixes to keep from a set (e.g. ['_c'] for
    the third plant of a collection), everything else is discarded."""
    path = os.path.join(root, "models", mid, mid + ".gltf")
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new if o.type == "MESH"]
    if keep:
        drop = [o for o in meshes if not any(o.name.endswith(k) or k in o.name for k in keep)]
        meshes = [o for o in meshes if o not in drop]
        for o in drop:
            bpy.data.objects.remove(o)
        new = [o for o in new if o not in drop]
    for o in meshes:
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
    for o in new:
        if o.type != "MESH":
            bpy.data.objects.remove(o)
    for o in meshes:
        layers = o.data.uv_layers
        if layers:
            for extra in [l for l in layers[1:]]:
                layers.remove(extra)
            layers[0].name = "UVMap"
        uvname = "UVMap"
        for slot in o.material_slots:
            mat = slot.material
            if not mat or not mat.use_nodes:
                continue
            nt = mat.node_tree
            for n in [n for n in nt.nodes if n.type == "TEX_IMAGE" and not n.inputs["Vector"].is_linked]:
                uv = nt.nodes.new("ShaderNodeUVMap")
                uv.uv_map = uvname
                nt.links.new(uv.outputs["UV"], n.inputs["Vector"])
    # per-part triangle caps first ({'dirt': 3000}), so the parts that matter keep their detail
    for key, cap in (caps or {}).items():
        for o in meshes:
            if key in o.name:
                _decimate(o, cap)
    obj = join(meshes, mid) if len(meshes) > 1 else meshes[0]
    obj.name = mid
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    dropped = 0
    if alpha_policy == "drop":
        see_through = {i for i, s in enumerate(obj.material_slots) if _material_has_alpha(s.material)}
        if see_through:
            dropped = remove_faces(obj, lambda c, n: False, material_indices=see_through)
    elif alpha_policy == "cutout":
        glass = {i for i, s in enumerate(obj.material_slots) if _material_is_glass(s.material)}
        if glass:
            dropped = remove_faces(obj, lambda c, n: False, material_indices=glass)
    if max_tris:
        _decimate(obj, max_tris)
    return obj


def asset_bounds(obj):
    vs = [obj.matrix_world @ v.co for v in obj.data.vertices]
    mn = Vector((min(v.x for v in vs), min(v.y for v in vs), min(v.z for v in vs)))
    mx = Vector((max(v.x for v in vs), max(v.y for v in vs), max(v.z for v in vs)))
    return mn, mx


def place(obj, loc=(0, 0, 0), rot_deg=0.0, height=None, width=None, depth=None, scale=None, anchor="base"):
    """Scale, turn (about Z) and position an imported asset. `loc` is where the footprint centre of its base lands
    (anchor 'base') or its geometric centre ('centre'). Give height/width/depth to scale so that dimension matches
    (x is width, y depth, z height in Blender axes, after import)."""
    mn, mx = asset_bounds(obj)
    size = mx - mn
    s = scale
    if s is None:
        if height:
            s = height / size.z
        elif width:
            s = width / size.x
        elif depth:
            s = depth / size.y
        else:
            s = 1.0
    cx, cy = (mn.x + mx.x) / 2, (mn.y + mx.y) / 2
    cz = mn.z if anchor == "base" else (mn.z + mx.z) / 2
    m = (
        Matrix.Translation(Vector(loc))
        @ Matrix.Rotation(math.radians(rot_deg), 4, "Z")
        @ Matrix.Scale(s, 4)
        @ Matrix.Translation(Vector((-cx, -cy, -cz)))
    )
    obj.data.transform(m)
    obj.data.update()
    return obj


# ----------------------------------------------------------------------------------------- lights/world


def setup_sky(elevation_deg=38, rotation_deg=215, sun_strength=3.2, sky_strength=0.9, sun_color=(1.0, 0.93, 0.82)):
    """Nishita sky for ambient light plus an explicit sun lamp (cleaner, less noisy than the sky's own disc)."""
    scene = bpy.context.scene
    world = bpy.data.worlds.new("Sky")
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    sky = nt.nodes.new("ShaderNodeTexSky")
    # Blender 5 renamed the physical sky types; multiple scattering gives the softest, most natural skylight.
    sky.sky_type = "MULTIPLE_SCATTERING"
    sky.sun_disc = False
    sky.sun_elevation = math.radians(elevation_deg)
    sky.sun_rotation = math.radians(rotation_deg)
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = sky_strength
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(sky.outputs["Color"], bg.inputs["Color"])
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])
    scene.world = world

    sun = bpy.data.lights.new("Sun", "SUN")
    sun.energy = sun_strength
    sun.angle = math.radians(1.5)
    sun.color = sun_color
    obj = bpy.data.objects.new("Sun", sun)
    # Sun lamps point along their local -Z; aim it from the sky direction towards the house.
    el, az = math.radians(elevation_deg), math.radians(rotation_deg)
    direction = Vector((math.cos(el) * math.sin(az), math.cos(el) * math.cos(az), math.sin(el)))
    obj.rotation_euler = direction.to_track_quat("Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(obj)
    return obj


def add_light(kind, name, location, energy, color=(1.0, 0.85, 0.65), size=0.3, rotation=(0, 0, 0), spot_deg=None):
    light = bpy.data.lights.new(name, kind)
    light.energy = energy
    light.color = color
    if kind == "AREA":
        light.size = size
    elif kind in ("POINT", "SPOT"):
        light.shadow_soft_size = size
    if kind == "SPOT" and spot_deg:
        light.spot_size = math.radians(spot_deg)
        light.spot_blend = 0.6
    obj = bpy.data.objects.new(name, light)
    obj.location = location
    obj.rotation_euler = rotation
    bpy.context.scene.collection.objects.link(obj)
    return obj


# -------------------------------------------------------------------------------------------------- bake


def setup_cycles(samples=128, use_cpu=True):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    cy = scene.cycles
    cy.samples = samples
    cy.use_adaptive_sampling = False
    cy.max_bounces = 8
    cy.diffuse_bounces = 6
    cy.glossy_bounces = 2
    cy.transmission_bounces = 4
    cy.transparent_max_bounces = 8
    cy.use_denoising = True
    cy.denoiser = "OPENIMAGEDENOISE"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "CUDA"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == "CUDA" or (use_cpu and d.type == "CPU")
    cy.device = "GPU"
    log("devices:", [(d.name, d.type, d.use) for d in prefs.devices])


def unwrap_bake_uv(obj, margin=0.004, layer="Bake"):
    """One shared atlas for the whole object: smart-project, equalise texel density, pack."""
    mesh = obj.data
    uv = mesh.uv_layers.get(layer) or mesh.uv_layers.new(name=layer)
    mesh.uv_layers.active = uv
    mesh.uv_layers[layer].active_render = True
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=margin, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(margin=margin, rotate=True)
    bpy.ops.object.mode_set(mode="OBJECT")


def bake_combined(obj, size=2048, out_path=None, margin_px=16):
    """Bake the lit result (diffuse colour + direct + indirect light) of `obj` into one float image.
    The float buffer keeps the bright sun patches that an 8-bit bake would clip; `tonemap_to_file` turns it into
    the final JPEG. 'Non-Color' makes Blender store the scene-linear values as they are."""
    image = bpy.data.images.new("bake_" + obj.name, size, size, alpha=False, float_buffer=True)
    image.colorspace_settings.name = "Non-Color"
    for slot in obj.material_slots:
        mat = slot.material
        nodes = mat.node_tree.nodes
        node = nodes.new("ShaderNodeTexImage")
        node.image = image
        node.select = True
        nodes.active = node
    bake = bpy.context.scene.render.bake
    bake.use_pass_direct = True
    bake.use_pass_indirect = True
    bake.use_pass_color = True
    bake.use_pass_diffuse = True
    bake.use_pass_glossy = False
    bake.use_pass_transmission = False
    bake.use_pass_emit = True
    bake.margin = margin_px
    bake.margin_type = "EXTEND"
    bake.use_clear = True
    bake.use_selected_to_active = False
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    t0 = time.time()
    bpy.ops.object.bake(type="COMBINED")
    log(f"baked {obj.name} at {size}px in {time.time() - t0:.0f}s")
    if out_path:
        tonemap_to_file(image, out_path)
    return image


def _neutral_tonemap(rgb):
    """Khronos PBR Neutral (the same curve three.js calls NeutralToneMapping): colours stay true up to 0.76,
    only the brightest highlights are rolled off."""
    import numpy as np

    start, desat = 0.8 - 0.04, 0.15
    x = rgb.min(axis=-1, keepdims=True)
    offset = np.where(x < 0.08, x - 6.25 * x * x, 0.04)
    rgb = rgb - offset
    peak = rgb.max(axis=-1, keepdims=True)
    d = 1.0 - start
    new_peak = 1.0 - d * d / (np.maximum(peak, 1e-6) + d - start)
    squeezed = rgb * (new_peak / np.maximum(peak, 1e-6))
    g = 1.0 - 1.0 / (desat * (peak - new_peak) + 1.0)
    squeezed = squeezed * (1 - g) + new_peak * g
    return np.where(peak < start, rgb, squeezed)


def tonemap_to_file(image, path, exposure=1.0, saturation=1.0, jpeg_quality=92):
    """Tone-map a float bake ourselves (Blender's colour management is unreliable in background mode) and write
    an sRGB-encoded 8-bit file. The web page shows it untouched, so this is the final look of the lighting."""
    import numpy as np

    w, h = image.size
    px = np.empty(w * h * 4, dtype=np.float32)
    image.pixels.foreach_get(px)
    rgb = np.maximum(px.reshape(h, w, 4)[..., :3] * exposure, 0.0)
    rgb = _neutral_tonemap(rgb)
    if saturation != 1.0:
        luma = (rgb * np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)).sum(axis=-1, keepdims=True)
        rgb = np.clip(luma + (rgb - luma) * saturation, 0, 1)
    rgb = np.clip(rgb, 0.0, 1.0)
    srgb = np.where(rgb <= 0.0031308, rgb * 12.92, 1.055 * np.power(np.maximum(rgb, 1e-8), 1 / 2.4) - 0.055)
    out = bpy.data.images.new("tonemapped_" + os.path.basename(path), w, h, alpha=False, float_buffer=False)
    out.colorspace_settings.name = "Non-Color"
    rgba = np.concatenate([srgb, np.ones((h, w, 1), dtype=np.float32)], axis=-1).astype(np.float32)
    out.pixels.foreach_set(rgba.ravel())
    scene = bpy.context.scene
    scene.render.image_settings.file_format = "JPEG" if path.lower().endswith(".jpg") else "PNG"
    scene.render.image_settings.quality = jpeg_quality
    out.save_render(path, scene=scene)
    bpy.data.images.remove(out)
    log("saved", path, f"{os.path.getsize(path) / 1024:.0f} KB")


def luminance(image):
    """Rec.709 luminance of a float bake as an (h, w) array, rows bottom-up like Blender stores them."""
    import numpy as np

    w, h = image.size
    px = np.empty(w * h * 4, dtype=np.float32)
    image.pixels.foreach_get(px)
    rgb = px.reshape(h, w, 4)[..., :3]
    return np.maximum((rgb * np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)).sum(axis=-1), 0.0)


def save_channels(chans, path, exposure=1.0, jpeg_quality=90):
    """Pack three grey lightmaps into one RGB file, each with the same highlight roll-off as the colour bakes."""
    import numpy as np

    h, w = chans[0].shape
    out = np.zeros((h, w, 4), dtype=np.float32)
    out[..., 3] = 1.0
    for i, c in enumerate(chans):
        v = _neutral_tonemap(np.repeat((c * exposure)[..., None], 3, axis=-1))[..., 0]
        v = np.clip(v, 0.0, 1.0)
        out[..., i] = np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(np.maximum(v, 1e-8), 1 / 2.4) - 0.055)
    img = bpy.data.images.new("channels_" + os.path.basename(path), w, h, alpha=False, float_buffer=False)
    img.colorspace_settings.name = "Non-Color"
    img.pixels.foreach_set(out.ravel())
    scene = bpy.context.scene
    scene.render.image_settings.file_format = "JPEG"
    scene.render.image_settings.quality = jpeg_quality
    img.save_render(path, scene=scene)
    bpy.data.images.remove(img)
    log("saved", path, f"{os.path.getsize(path) / 1024:.0f} KB")


def view_transforms():
    return [i.identifier for i in bpy.types.ColorManagedViewSettings.bl_rna.properties["view_transform"].enum_items]


def save_tonemapped(image, path, view_transform="Standard", look="None", exposure=0.0, quality=92):
    """Save a linear bake as an 8-bit file with the chosen tone mapping already applied. The web page shows the
    texture untouched (no tone mapping), so whatever highlight roll-off we want has to be baked into the file."""
    scene = bpy.context.scene
    vs = scene.view_settings
    prev = (vs.view_transform, vs.look, vs.exposure)
    vs.view_transform = view_transform
    try:
        vs.look = look
    except TypeError:
        pass
    vs.exposure = exposure
    scene.render.image_settings.file_format = "JPEG" if path.lower().endswith(".jpg") else "PNG"
    scene.render.image_settings.quality = quality
    image.save_render(path, scene=scene)
    vs.view_transform, vs.exposure = prev[0], prev[2]
    try:
        vs.look = prev[1]
    except TypeError:
        pass


def remove_faces(obj, predicate, material_indices=None):
    """Delete the faces of `obj` for which predicate(centre: Vector, normal: Vector) is true (cutaway for display),
    and any face using one of `material_indices`."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.faces.ensure_lookup_table()
    doomed = [f for f in bm.faces if predicate(f.calc_center_median(), f.normal) or (material_indices and f.material_index in material_indices)]
    bmesh.ops.delete(bm, geom=doomed, context="FACES")
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    return len(doomed)


def emission_material(name, image, uv_layer="Bake"):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    uv = nt.nodes.new("ShaderNodeUVMap")
    uv.uv_map = uv_layer
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = image
    tex.interpolation = "Linear"
    em = nt.nodes.new("ShaderNodeEmission")
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(uv.outputs["UV"], tex.inputs["Vector"])
    nt.links.new(tex.outputs["Color"], em.inputs["Color"])
    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
    return mat


def dollhouse_camera(target, distance=30.0, az_deg=0.0, el_deg=50.0, fov_deg=20.0, res=(1280, 800)):
    scene = bpy.context.scene
    data = bpy.data.cameras.new("DollCam")
    data.angle = math.radians(fov_deg)
    cam = bpy.data.objects.new("DollCam", data)
    scene.collection.objects.link(cam)
    az, el = math.radians(az_deg), math.radians(el_deg)
    t = Vector(target)
    cam.location = t + distance * Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))
    cam.rotation_euler = (t - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam
    scene.render.resolution_x, scene.render.resolution_y = res
    return cam


def preview_render(obj, baked_image_path, out_png, target, distance=30.0, az_deg=0.0, el_deg=50.0, fov_deg=20.0, res=(1280, 800)):
    """Render what the web page will show: the saved bake texture on the display mesh, unlit, no tone mapping."""
    scene = bpy.context.scene
    img = bpy.data.images.load(baked_image_path, check_existing=False)
    img.colorspace_settings.name = "sRGB"
    mat = emission_material("preview_" + obj.name, img)
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    for p in obj.data.polygons:
        p.material_index = 0
    world = bpy.data.worlds.new("PreviewBG")
    world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = (0.012, 0.012, 0.014, 1)
    scene.world = world
    for o in list(scene.objects):
        if o.type == "LIGHT":
            o.hide_render = True
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = 0.0
    scene.cycles.samples = 16
    scene.cycles.use_denoising = False
    dollhouse_camera(target, distance, az_deg, el_deg, fov_deg, res)
    scene.render.filepath = out_png
    scene.render.image_settings.file_format = "PNG"
    bpy.ops.render.render(write_still=True)
    log("preview ->", out_png)


def export_glb(objs, path, draco=False):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_materials="NONE",
        export_texcoords=True,
        export_normals=False,
        export_cameras=False,
        export_lights=False,
        export_draco_mesh_compression_enable=draco,
        export_yup=True,
    )
    log("exported", path, f"{os.path.getsize(path) / 1024:.0f} KB")


def script_args():
    argv = sys.argv
    return argv[argv.index("--") + 1 :] if "--" in argv else []
