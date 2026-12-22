// The office as the Blender build exported it (tools/house/build_office.py -> office.json): materials and
// lightmaps for the shader, and the room's interactive layout. Positions are three.js metres (x east, y up,
// z south).

import data from "./office.json"

export const ASSET_BASE = "/house/office/"
export const MATERIALS = data.materials
export const LIGHTMAPS = data.lightmaps
export const EXPOSURE = data.exposure

// Everything under public/house/office is cached for a year (next.config.mjs), so the URL carries a version:
// bump it whenever one of those files changes (a new bake, a new texture), and browsers fetch the new ones.
export const ASSET_VERSION = "2"
export const assetUrl = (file) => `${ASSET_BASE}${file}?v=${ASSET_VERSION}`

// What the room needs before it can show: the model, the baked lightmaps, then each surface's texture. Listed
// here so the page can start the downloads with its HTML and the scene can start them side by side.
export const MODEL_URL = assetUrl("office.glb")
export const LIGHTMAP_URLS = [data.lightmaps.day.file, data.lightmaps.night.file, ...data.lightmaps.lamps.map((l) => l.file)].map((f) => assetUrl(f))
export const MAP_URLS = [...new Set(Object.values(data.materials).map((m) => m.map).filter(Boolean))].map((f) => assetUrl(f))

export const CELL = 0.2 // walking grid resolution
export const RADIUS = 0.28 // how close to a wall or piece of furniture the mochi's centre may get

const [x0, z0, x1, z1] = data.room.rect
export const ROOM = {
  id: "office",
  label: "Office",
  x: x0,
  z: z0,
  w: x1 - x0,
  d: z1 - z0,
  height: data.room.height,
  cutEast: data.room.cutEast,
  cutSouth: data.room.cutSouth,
}

// What the mochi bumps into: oriented boxes (centre, half extents along their own axes, turn about y) with a
// bottom and a top. `walk`: it can stand on the top (the desk, the chairs, the side table, the sideboard).
export const COLLIDERS = data.colliders.map((c) => ({
  x: c.c[0],
  z: c.c[1],
  hx: c.h[0],
  hz: c.h[1],
  cos: Math.cos(c.a),
  sin: Math.sin(c.a),
  y0: c.y[0],
  y1: c.y[1],
  walk: c.walk,
  kind: c.kind,
}))

// Lamps you can switch and dim when you walk up to one. `group` is its lightmap / lighting control.
export const LAMPS = (data.lamps ?? []).map((l) => ({ ...l, id: `lamp-${l.id}`, lamp: l.id }))

// Small things on the furniture the mochi can knock over: their mesh in office.glb, where their base stands.
export const PROPS = Object.entries(data.props ?? {}).map(([id, p]) => ({ id, ...p }))

export const SPOTS = data.spots.map((s) => ({
  id: s.id,
  label: s.label,
  items: s.items,
  prop: { x: s.prop[0], z: s.prop[1] },
  stand: s.stand,
}))
export const SPOT_BY_ID = Object.fromEntries(SPOTS.map((s) => [s.id, s]))

// Things you can open. Screens carry their four corners (bottom-left, bottom-right, top-right, top-left) so the
// camera can face them square on; books carry their pose on the shelf (see BOOKS).
export const HOTSPOTS = data.hotspots.map((h) => ({
  id: h.id,
  kind: h.kind,
  label: h.label,
  topic: h.topic,
  pos: h.pos,
  size: h.size,
  face: h.face,
  corners: h.corners ?? null,
  book: h.book ?? null,
  group: h.group ?? null,
  spot: SPOTS.find((s) => s.items.includes(h.id))?.id ?? null,
}))
export const HOTSPOT_BY_ID = Object.fromEntries(HOTSPOTS.map((h) => [h.id, h]))

// Hero books: centre, axes (u: spine to fore-edge, v: up, n: front cover), size [width, height, thickness],
// cloth colour and the name of their node in office.glb.
export const BOOKS = Object.fromEntries(Object.entries(data.books).map(([id, b]) => [id, { ...b, id }]))

export function mainHotspot(spotId) {
  const spot = SPOT_BY_ID[spotId]
  return spot ? (HOTSPOT_BY_ID[spot.items[0]] ?? null) : null
}

export const SPAWN = { x: data.spawn[0], z: data.spawn[1] }
