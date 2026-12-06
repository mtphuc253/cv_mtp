// Walkable grid and A* pathfinding on the floor. The grid is built once for the room from the colliders that
// stand in the way on the floor (office-data.js; the desk top is above the mochi's head, so the way under the
// desk stays open), inflated by the mochi's radius, so a single cell lookup is enough to test a position.
// Outside the room counts as blocked.

import { CELL, COLLIDERS, RADIUS } from "./office-data"
import { blocksFloor, boxDistance } from "./house-physics"

const SQRT2 = Math.SQRT2

// Tiny binary min-heap of [priority, value].
class Heap {
  constructor() {
    this.a = []
  }
  get size() {
    return this.a.length
  }
  push(p, v) {
    const a = this.a
    a.push([p, v])
    let k = a.length - 1
    while (k > 0) {
      const parent = (k - 1) >> 1
      if (a[parent][0] <= a[k][0]) break
      ;[a[parent], a[k]] = [a[k], a[parent]]
      k = parent
    }
  }
  pop() {
    const a = this.a
    const top = a[0]
    const last = a.pop()
    if (a.length) {
      a[0] = last
      let k = 0
      for (;;) {
        const l = 2 * k + 1
        const r = l + 1
        let m = k
        if (l < a.length && a[l][0] < a[m][0]) m = l
        if (r < a.length && a[r][0] < a[m][0]) m = r
        if (m === k) break
        ;[a[m], a[k]] = [a[k], a[m]]
        k = m
      }
    }
    return top[1]
  }
}

const DIRS = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, SQRT2], [1, -1, SQRT2], [-1, 1, SQRT2], [-1, -1, SQRT2],
]

export function createNav(area) {
  const NX = Math.round(area.w / CELL)
  const NZ = Math.round(area.d / CELL)
  const blocked = new Uint8Array(NX * NZ)
  const floor = COLLIDERS.filter(blocksFloor)
  for (let j = 0; j < NZ; j++) {
    for (let i = 0; i < NX; i++) {
      const cx = area.x + (i + 0.5) * CELL
      const cz = area.z + (j + 0.5) * CELL
      blocked[j * NX + i] = floor.some((c) => boxDistance(c, cx, cz) < RADIUS) ? 1 : 0
    }
  }

  const cellX = (x) => Math.floor((x - area.x) / CELL)
  const cellZ = (z) => Math.floor((z - area.z) / CELL)
  const centreX = (i) => area.x + (i + 0.5) * CELL
  const centreZ = (j) => area.z + (j + 0.5) * CELL
  const inGrid = (i, j) => i >= 0 && j >= 0 && i < NX && j < NZ
  const free = (i, j) => inGrid(i, j) && blocked[j * NX + i] === 0

  function isWalkable(x, z) {
    return free(cellX(x), cellZ(z))
  }

  // Closest free cell to a point, searched in growing square rings.
  function nearestFreeCell(x, z) {
    const ci = cellX(x)
    const cj = cellZ(z)
    let best = null
    for (let r = 0; r < 40; r++) {
      for (let dj = -r; dj <= r; dj++) {
        for (let di = -r; di <= r; di++) {
          if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue
          const i = ci + di
          const j = cj + dj
          if (!free(i, j)) continue
          const d = Math.hypot(centreX(i) - x, centreZ(j) - z)
          if (!best || d < best.d) best = { i, j, d }
        }
      }
      // A free cell found in ring r can still lose to one in ring r+1 by < 1 cell, so look one ring further.
      if (best && r >= Math.ceil(best.d / CELL) + 1) break
    }
    return best
  }

  function nearestFree(x, z) {
    const c = nearestFreeCell(x, z)
    return c ? { x: centreX(c.i), z: centreZ(c.j) } : { x, z }
  }

  function lineClear(a, b) {
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / (CELL * 0.5))
    for (let s = 1; s < steps; s++) {
      const t = s / steps
      if (!isWalkable(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)) return false
    }
    return true
  }

  // Path from `from` to `to` as world points (start excluded), or null when nothing is reachable.
  // The target is snapped to the nearest walkable cell, so clicking a wall still walks you next to it.
  function findPath(from, to) {
    const start = nearestFreeCell(from.x, from.z)
    const goal = nearestFreeCell(to.x, to.z)
    if (!start || !goal) return null

    const idx = (i, j) => j * NX + i
    const g = new Float32Array(NX * NZ).fill(Infinity)
    const parent = new Int32Array(NX * NZ).fill(-1)
    const closed = new Uint8Array(NX * NZ)
    const h = (i, j) => {
      const dx = Math.abs(i - goal.i)
      const dz = Math.abs(j - goal.j)
      return dx + dz + (SQRT2 - 2) * Math.min(dx, dz)
    }

    const open = new Heap()
    g[idx(start.i, start.j)] = 0
    open.push(h(start.i, start.j), idx(start.i, start.j))

    let found = false
    while (open.size) {
      const cur = open.pop()
      if (closed[cur]) continue
      closed[cur] = 1
      const ci = cur % NX
      const cj = (cur / NX) | 0
      if (ci === goal.i && cj === goal.j) {
        found = true
        break
      }
      for (const [di, dj, cost] of DIRS) {
        const ni = ci + di
        const nj = cj + dj
        if (!free(ni, nj)) continue
        // No cutting corners around walls and furniture.
        if (di !== 0 && dj !== 0 && (!free(ci + di, cj) || !free(ci, cj + dj))) continue
        const n = idx(ni, nj)
        const ng = g[cur] + cost
        if (ng < g[n]) {
          g[n] = ng
          parent[n] = cur
          open.push(ng + h(ni, nj), n)
        }
      }
    }
    if (!found) return null

    const cells = []
    for (let c = idx(goal.i, goal.j); c !== -1; c = parent[c]) {
      cells.push({ x: centreX(c % NX), z: centreZ((c / NX) | 0) })
    }
    cells.reverse()

    // String-pulling: drop every point we can walk past in a straight line.
    const pts = [cells[0]]
    let anchor = 0
    for (let k = 2; k < cells.length; k++) {
      if (!lineClear(cells[anchor], cells[k])) {
        pts.push(cells[k - 1])
        anchor = k - 1
      }
    }
    pts.push(cells[cells.length - 1])

    // Finish on the exact requested point when it is itself walkable, instead of its cell centre.
    if (isWalkable(to.x, to.z)) pts[pts.length - 1] = { x: to.x, z: to.z }
    return pts.slice(1)
  }

  return { isWalkable, findPath, nearestFree }
}
