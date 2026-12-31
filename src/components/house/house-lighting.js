// Adjustable baked lighting, the way brunosimon/my-room-in-3d does it: the room is baked several times in
// Blender (daylight through the window, moonlight, and one lightmap per lamp group) and the room shader
// (office-material.js) mixes them live. Nothing is lit in real time.

import { Color } from "three"

// One lightmap each, in this order (tools/house/build_office.py, GROUPS).
export const LAMP_GROUPS = [
  { id: "floor", label: "Floor lamp" },
  { id: "table", label: "Table lamp" },
  { id: "ceiling", label: "Ceiling lights" },
  { id: "desk", label: "Desk lamp" },
]

// The room as it opens: night, every lamp on, the ceiling lights warm white (the user's own setting).
export const DEFAULT_LIGHTING = {
  time: 1, // 0 noon, 0.5 sunset, 1 night
  lamps: [
    { on: true, color: "#ffc98f", strength: 1.3 },
    { on: true, color: "#ffd6a0", strength: 1.25 },
    { on: true, color: "#f5e4cc", strength: 1 },
    { on: true, color: "#ffd6a0", strength: 1.25 },
  ],
}

const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

// What the time slider means for the bakes: noon is the day bake as it is, sunset warms and dims it, night
// crossfades to the night bake.
export function timeOfDay(t) {
  const warm = smoothstep(0, 0.5, t)
  const night = smoothstep(0.5, 1, t)
  const dim = 1 - 0.18 * warm
  return {
    night,
    warm,
    tint: [dim * (1 + 0.08 * warm), dim * (1 - 0.12 * warm), dim * (1 - 0.34 * warm)],
    sky: new Color("#cfdde8").lerp(new Color("#e9c7a6"), warm).lerp(new Color("#1a2133"), night),
    // the floor round the room (backdrop.jsx): a studio sweep by day, a dark stage at night
    floorIn: new Color("#e1e5ea").lerp(new Color("#eed2ba"), warm).lerp(new Color("#1c1a2b"), night),
    floorOut: new Color("#b2bac6").lerp(new Color("#c69479"), warm).lerp(new Color("#08070d"), night),
    // How bright unlit things (the mochi) should look with every lamp off; see ambientLevel.
    ambient: 1 - 0.1 * warm - 0.75 * night,
    // Lamps are exposed for the evening; in daylight the eye adapts and they add much less.
    lamps: 0.45 + 0.2 * warm + 0.35 * night,
  }
}

// Brightness for things that are not baked (the mochi, a book in your hands): the time of day, plus whatever
// lamps are on after dark.
export function ambientLevel(lighting) {
  const tod = timeOfDay(lighting.time)
  const lamps = lighting.lamps.reduce((sum, l) => sum + (l.on ? l.strength : 0), 0)
  return tod.ambient + tod.night * 0.38 * Math.min(1, lamps / 2)
}

// Target colour (linear, times strength) of a lamp group; the room eases towards it every frame.
export function lampTarget(lamp, out) {
  if (!lamp.on) return out.setRGB(0, 0, 0)
  return out.setStyle(lamp.color).multiplyScalar(lamp.strength)
}

export const MAX_STRENGTH = 3

// One lamp's switch and dimmer, as a new lighting state.
export function withLamp(lighting, group, patch) {
  return { ...lighting, lamps: lighting.lamps.map((l, i) => (i === group ? { ...l, ...patch } : l)) }
}
