// The mochi's body against the furniture, in 3D. Every collider is an oriented box with a bottom and a top
// (office-data.js, COLLIDERS). The mochi is a short upright cylinder: it is blocked by whatever overlaps its
// height, walks under what is higher than its head (the desk top), steps onto what is lower than a small step,
// and stands on the top of whatever it lands on.

import { COLLIDERS } from "./office-data"

export const MOCHI_H = 0.44 // how tall the mochi is (body only, not the hop)
export const BODY_R = 0.24 // how close its centre may come to a collider's edge
export const STEP = 0.07 // it steps up this much without jumping (the rug, the keyboard, a book)
export const SUPPORT = 0.08 // its centre may hang this far past an edge before it falls off
export const GRAVITY = 16 // m/s², a little stronger than real: snappier jumps
export const JUMP_SPEED = 5.3 // m/s: lifts its feet about 0.88 m, enough for the desk top (0.75 m)

// Distance from (x, z) to the box's footprint (0 inside), and the point's coordinates in the box's frame.
export function boxDistance(c, x, z) {
  const dx = x - c.x
  const dz = z - c.z
  const lx = dx * c.cos + dz * c.sin
  const lz = -dx * c.sin + dz * c.cos
  const ox = Math.max(Math.abs(lx) - c.hx, 0)
  const oz = Math.max(Math.abs(lz) - c.hz, 0)
  return Math.hypot(ox, oz)
}

// Does the collider share the mochi's height when its feet are at y?
export const overlapsHeight = (c, y) => c.y1 > y + STEP && c.y0 < y + MOCHI_H - 0.02

// The first collider in the mochi's way at (x, z) with its feet at y, or null.
export function blockerAt(x, z, y) {
  for (const c of COLLIDERS) {
    if (overlapsHeight(c, y) && boxDistance(c, x, z) < BODY_R) return c
  }
  return null
}

export const isFree = (x, z, y) => blockerAt(x, z, y) === null

// How much higher its feet still go on this jump (0 once it is falling).
export const riseLeft = (vy) => (vy > 0 ? (vy * vy) / (2 * GRAVITY) : 0)

// Blocks walking on the floor: used by the click-to-walk grid.
export const blocksFloor = (c) => overlapsHeight(c, 0)

// The highest top under the mochi's centre that its feet can reach from y (at or below, or a step up).
// Returns { y, walk, collider }: y 0 is the floor. Tops that aren't meant to be stood on (a monitor, the bin)
// still catch it, so it never sinks into them; the player slides it off those.
export function groundAt(x, z, y) {
  let best = { y: 0, walk: true, collider: null }
  for (const c of COLLIDERS) {
    if (c.y1 > y + STEP || c.y1 <= best.y) continue
    const d = boxDistance(c, x, z)
    if (d <= (c.walk ? SUPPORT : 0)) best = { y: c.y1, walk: c.walk, collider: c }
  }
  return best
}

// The lowest underside above the mochi's head at (x, z), when it rises from feet at y.
export function ceilingAt(x, z, y) {
  let low = Infinity
  for (const c of COLLIDERS) {
    if (c.y0 < y + MOCHI_H - 0.01 || c.y0 >= low) continue
    if (boxDistance(c, x, z) < 0.04) low = c.y0
  }
  return low
}

// Push the mochi out of anything it overlaps (after a fall, or when furniture appears around it), along the
// shortest way out of each box.
export function depenetrate(p, y) {
  for (let pass = 0; pass < 3; pass++) {
    let moved = false
    for (const c of COLLIDERS) {
      if (!overlapsHeight(c, y)) continue
      const dx = p.x - c.x
      const dz = p.z - c.z
      const lx = dx * c.cos + dz * c.sin
      const lz = -dx * c.sin + dz * c.cos
      const ox = Math.abs(lx) - c.hx
      const oz = Math.abs(lz) - c.hz
      let nx
      let nz
      let push
      if (ox > 0 || oz > 0) {
        // outside the footprint: away from the nearest point on it
        const qx = Math.max(ox, 0) * Math.sign(lx)
        const qz = Math.max(oz, 0) * Math.sign(lz)
        const d = Math.hypot(qx, qz)
        if (d >= BODY_R) continue
        nx = qx / d
        nz = qz / d
        push = BODY_R - d + 0.002
      } else if (ox > oz) {
        // inside: out through the nearer side
        nx = Math.sign(lx) || 1
        nz = 0
        push = BODY_R - ox + 0.002
      } else {
        nx = 0
        nz = Math.sign(lz) || 1
        push = BODY_R - oz + 0.002
      }
      // back to world axes
      p.x += (nx * c.cos - nz * c.sin) * push
      p.z += (nx * c.sin + nz * c.cos) * push
      moved = true
    }
    if (!moved) break
  }
  return p
}

// Which way is off a top the mochi shouldn't stand on (unit vector in world x, z).
export function slideOff(c, x, z) {
  const dx = x - c.x
  const dz = z - c.z
  const lx = dx * c.cos + dz * c.sin
  const lz = -dx * c.sin + dz * c.cos
  const byX = c.hx - Math.abs(lx) < c.hz - Math.abs(lz)
  const nx = byX ? Math.sign(lx) || 1 : 0
  const nz = byX ? 0 : Math.sign(lz) || 1
  return { x: nx * c.cos - nz * c.sin, z: nx * c.sin + nz * c.cos }
}
