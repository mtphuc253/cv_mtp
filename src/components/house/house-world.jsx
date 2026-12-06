"use client"

import { Suspense, useEffect, useMemo, useRef, useState } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import { useGLTF, useTexture } from "@react-three/drei"
import { CircleGeometry, Color, Group, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Vector3 } from "three"
import { ASSET_BASE, BOOKS, EXPOSURE, HOTSPOTS, HOTSPOT_BY_ID, LAMPS, LIGHTMAPS, MATERIALS, PROPS, ROOM, SPAWN, SPOT_BY_ID } from "./office-data"
import { createNav } from "./house-nav"
import { blockerAt, BODY_R, ceilingAt, depenetrate, GRAVITY, groundAt, JUMP_SPEED, MOCHI_H, riseLeft, slideOff, STEP } from "./house-physics"
import { ambientLevel, lampTarget, timeOfDay } from "./house-lighting"
import { createOfficeMaterial, createSharedLighting, prepareAlbedo } from "./office-material"
import { bookPose, easeInOut, FOV, screenPose, TAN_HALF } from "./focus-camera"
import { HeroBook } from "./hero-book"
import { ScreenPower } from "./screen-power"
import { Mochi } from "./mochi"
import { pageOwnsKey } from "./house-ui"

export { FOV }

const SPEED = 2.6 // metres per second
const BASE_AZ = 0 // the camera looks square into the room from the south, at the north wall and the desk
// how far you can drag it round: from square on to the south-east, never past the full west wall
const AZ_MIN = (-4 * Math.PI) / 180
const AZ_MAX = (56 * Math.PI) / 180
// The view the page opens on (and Reset view returns to), the user's own choice: turned 34° towards the
// south-east corner, a little lower than BASE_EL, the room filling the screen.
const START = { az: (34 * Math.PI) / 180, el: (-5 * Math.PI) / 180, zoom: 0.875 }
const BASE_EL = (48 * Math.PI) / 180
const SCREEN_FILL = 0.92 // how much of the viewport a focused screen takes
const KEYS = {
  KeyW: [0, -1],
  ArrowUp: [0, -1],
  KeyS: [0, 1],
  ArrowDown: [0, 1],
  KeyA: [-1, 0],
  ArrowLeft: [-1, 0],
  KeyD: [1, 0],
  ArrowRight: [1, 0],
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
const angleDiff = (a, b) => ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI

// How far the orbit camera must stand so the whole room fits on screen, with a margin for the labels. The north
// and west walls are full height; the east and south walls are cut low for the cutaway view.
function fitRoom(fx, fy, fz, az, el, tanHalf, aspect) {
  const top = (x, z) => (z === ROOM.z || x === ROOM.x ? ROOM.height : x === ROOM.x + ROOM.w ? ROOM.cutEast : ROOM.cutSouth)
  const [sa, ca, se, ce] = [Math.sin(az), Math.cos(az), Math.sin(el), Math.cos(el)]
  const F = [-sa * ce, -se, -ca * ce]
  const R = [ca, 0, -sa]
  const U = [-sa * se, ce, -ca * se]
  const mx = 0.86 * tanHalf * aspect
  const my = 0.8 * tanHalf
  let need = 0
  for (const x of [ROOM.x, ROOM.x + ROOM.w])
    for (const z of [ROOM.z, ROOM.z + ROOM.d])
      for (const y of [0, top(x, z)]) {
        const d = [x - fx, y - fy, z - fz]
        const dot = (v) => d[0] * v[0] + d[1] * v[1] + d[2] * v[2]
        const ahead = dot(F)
        need = Math.max(need, Math.abs(dot(R)) / mx - ahead, Math.abs(dot(U)) / my - ahead)
      }
  return need
}

// ------------------------------------------------------------------------------------------------- the room

const LIGHTMAP_URLS = [LIGHTMAPS.day.file, LIGHTMAPS.night.file, ...LIGHTMAPS.lamps.map((l) => l.file)].map((f) => ASSET_BASE + f)
const MAP_URLS = [...new Set(Object.values(MATERIALS).map((m) => m.map).filter(Boolean))].map((f) => ASSET_BASE + f)
const LINEN = ASSET_BASE + (MATERIALS.cloth_about?.map ?? MATERIALS.curtain?.map)

// The office as baked in Blender: every surface's real texture times the baked light, mixed live from the
// lighting controls. Also holds the hero books, which leave the bake when they are taken out to be read, and the
// mugs the mochi can knock over.
function OfficeRoom({ lightingRef, openBook, bookView, sim }) {
  const gltf = useGLTF(ASSET_BASE + "office.glb", "/draco/")
  const textures = useTexture([...LIGHTMAP_URLS, ...MAP_URLS])

  const { scene, shared, materials, nodes, linen, closure } = useMemo(() => {
    const shared = createSharedLighting(textures.slice(0, LIGHTMAP_URLS.length), LIGHTMAPS, EXPOSURE)
    const maps = Object.fromEntries(MAP_URLS.map((url, i) => [url, prepareAlbedo(textures[LIGHTMAP_URLS.length + i])]))
    const materials = new Map()
    const scene = gltf.scene.clone(true)
    scene.traverse((o) => {
      if (!o.isMesh) return
      // builds before the export fix could suffix shared materials ("cloth_about__src"): read the base name
      const name = o.material?.name?.replace(/(__src)+$/, "")
      const spec = MATERIALS[name] ?? { kind: "solid", color: [0.6, 0.6, 0.6] }
      const vertexLit = Boolean(o.geometry.attributes._vl_day)
      const lamps2 = Boolean(o.geometry.attributes._vl_lamps2)
      const key = `${name}|${vertexLit}|${lamps2}`
      if (!materials.has(key)) {
        materials.set(key, createOfficeMaterial(spec, shared, spec.map ? maps[ASSET_BASE + spec.map] : null, { vertexLit, lamps2 }))
      }
      o.material = materials.get(key)
      o.matrixAutoUpdate = false
      o.updateMatrix()
    })
    const nodes = Object.fromEntries(Object.values(BOOKS).map((b) => [b.node, scene.getObjectByName(b.node)]))
    // the walls and ceiling the room view cuts away: there with the camera inside the room (first person, a
    // thing opened), so the room is closed round you
    const closure = scene.getObjectByName("closure") ?? plainClosure()
    if (!closure.parent) scene.add(closure)
    closure.visible = false
    return { scene, shared, materials: [...materials.values()], nodes, linen: maps[LINEN], closure }
  }, [gltf, textures])
  useEffect(() => () => materials.forEach((m) => m.dispose()), [materials])

  const target = useRef({ tint: new Color(), lamps: [new Color(), new Color(), new Color(), new Color()], tmp: new Color(), hl: [0, 0, 0, 0] })
  const emitters = useMemo(
    () =>
      materials
        .map((m) => {
          const spec = m.userData.spec
          if (spec.kind === "shade") return { m, group: spec.group, colour: new Color().setRGB(...spec.emit), gain: 0.2 }
          if (spec.glow) return { m, group: spec.glow.group, colour: new Color(1, 0.86, 0.66), gain: 1.4 }
          return null
        })
        .filter(Boolean),
    [materials],
  )

  useEffect(
    () => () => {
      if (closure.userData.plain) closure.traverse((o) => o.isMesh && (o.geometry.dispose(), o.material.dispose()))
    },
    [closure],
  )

  useFrame(({ camera }, delta) => {
    const p = camera.position
    closure.visible = p.x > ROOM.x && p.x < ROOM.x + ROOM.w && p.z > ROOM.z && p.z < ROOM.z + ROOM.d && p.y < ROOM.height
    if (closure.visible && closure.userData.plain) {
      const level = 0.3 + 0.62 * ambientLevel(lightingRef.current)
      closure.children.forEach((m) => m.material.color.copy(m.userData.base).multiplyScalar(level))
    }
    const L = lightingRef.current
    const k = 1 - Math.exp(-delta * 6)
    const tod = timeOfDay(L.time)
    const tg = target.current
    shared.uNightMix.value += (tod.night - shared.uNightMix.value) * k
    tg.tint.setRGB(...tod.tint)
    shared.uDayTint.value.lerp(tg.tint, k)
    L.lamps.forEach((lamp, i) => {
      if (!shared[`uLamp${i}`]) return
      lampTarget(lamp, tg.lamps[i]).multiplyScalar(tod.lamps)
      shared[`uLamp${i}`].value.lerp(tg.lamps[i], k)
    })
    // the lamp the mochi stands by (its switch is in reach): its shade glows a little brighter, even switched off
    const picked = LAMPS.find((l) => l.id === sim.current?.target)
    tg.hl.forEach((h, i) => {
      tg.hl[i] += ((picked?.group === i ? 1 : 0) - h) * (1 - Math.exp(-delta * 7))
    })
    shared.uCapLevel.value += (1 - 0.55 * tod.night - shared.uCapLevel.value) * k
    shared.uEnvUp.value.lerp(tod.sky, k)
    // things held up to the camera: about as bright as the middle of the room
    const amb = ambientLevel(L)
    tg.tmp.setRGB(...tod.tint).multiplyScalar(0.5 * (1 - tod.night) + 0.04)
    tg.tmp.r += 0.24 * amb * tod.night
    tg.tmp.g += 0.2 * amb * tod.night
    tg.tmp.b += 0.15 * amb * tod.night
    shared.uPropLight.value.lerp(tg.tmp, k)
    for (const e of emitters) {
      const lamp = shared[`uLamp${e.group}`]?.value
      if (!lamp) continue
      const hl = tg.hl[e.group] ?? 0
      e.m.uniforms.uEmit.value.copy(e.colour).multiply(lamp).multiplyScalar(e.gain * (1 + 0.8 * hl))
      e.m.uniforms.uEmit.value.r += e.colour.r * 0.05 * hl
      e.m.uniforms.uEmit.value.g += e.colour.g * 0.05 * hl
      e.m.uniforms.uEmit.value.b += e.colour.b * 0.05 * hl
    }
  })

  return (
    <>
      <primitive object={scene} />
      {Object.values(BOOKS).map((b) => (
        <HeroBook key={b.id} book={b} linen={linen} shared={shared} open={openBook === b.id} bookView={bookView} roomNodes={nodes} sim={sim} />
      ))}
      <KnockProps scene={scene} sim={sim} />
    </>
  )
}

// A build from before the closing walls were baked: plain painted planes in their place, the colour of the
// walls, dimmed with the room's light.
const DOOR = [8.3, 9.7]
function plainClosure() {
  const g = new Group()
  g.userData.plain = true
  const { x, z, w, d, height: H, cutEast, cutSouth } = ROOM
  const e = 0.002
  const panel = (pw, ph, px, py, pz, rx, ry, tone) => {
    const m = new Mesh(new PlaneGeometry(pw, ph), new MeshBasicMaterial({ color: tone }))
    m.userData.base = new Color(tone)
    m.position.set(px, py, pz)
    m.rotation.set(rx, ry, 0)
    g.add(m)
  }
  panel(d, H - cutEast, x + w - e, (H + cutEast) / 2, z + d / 2, 0, -Math.PI / 2, "#e3dccf") // east, above the cut
  panel(w, H - cutSouth, x + w / 2, (H + cutSouth) / 2, z + d - e, 0, Math.PI, "#e3dccf") // south, above the cut
  panel(DOOR[1] - DOOR[0], cutSouth, (DOOR[0] + DOOR[1]) / 2, cutSouth / 2, z + d - e, 0, Math.PI, "#e3dccf") // the doorway
  panel(w, d, x + w / 2, H - e, z + d / 2, Math.PI / 2, 0, "#f1ece3") // ceiling
  return g
}

// ------------------------------------------------------------------------------------------- knock-overs

const UP = new Vector3(0, 1, 0)
const TIP_SECONDS = 0.42
const BACK_AFTER = 4 // seconds with the mochi gone before the mug rights itself

// The mugs on the desk and the side table: bump into one (up on its surface) and it tips over away from you and
// spills its coffee; walk away and, a few seconds later, it is standing again.
function KnockProps({ scene, sim }) {
  const items = useMemo(
    () =>
      PROPS.map((p) => {
        const node = scene.getObjectByName(p.node)
        if (!node) return null
        const puddle = new Mesh(
          new CircleGeometry(1, 40),
          new MeshBasicMaterial({ color: "#2b170b", transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
        )
        puddle.rotation.x = -Math.PI / 2
        puddle.visible = false
        return { ...p, node, puddle, state: "up", t: 0, away: 0, dir: new Vector3(1, 0, 0), spill: 0 }
      }).filter(Boolean),
    [scene],
  )
  useEffect(
    () => () =>
      items.forEach((it) => {
        it.puddle.geometry.dispose()
        it.puddle.material.dispose()
      }),
    [items],
  )
  const tmp = useMemo(() => ({ m: new Matrix4(), r: new Matrix4(), axis: new Vector3(), p: new Vector3() }), [])

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05)
    const s = sim.current
    if (!s) return
    for (const it of items) {
      const [bx, by, bz] = it.base
      const dist = Math.hypot(s.x - bx, s.z - bz)
      const level = s.y < by + it.h && s.y + MOCHI_H > by + 0.01 // the mochi is up where the mug is
      if (it.state === "up" && level && dist < BODY_R + it.r + 0.02) {
        it.state = "falling"
        it.t = 0
        it.dir.set(bx - s.x, 0, bz - s.z)
        if (it.dir.lengthSq() < 1e-6) it.dir.set(Math.sin(s.heading), 0, Math.cos(s.heading))
        it.dir.normalize()
      } else if (it.state === "falling") {
        it.t = Math.min(1, it.t + dt / TIP_SECONDS)
        if (it.t >= 1) it.state = "down"
      } else if (it.state === "down") {
        it.away = dist > 1.0 ? it.away + dt : 0
        if (it.away > BACK_AFTER) {
          it.state = "rising"
          it.away = 0
        }
      } else if (it.state === "rising") {
        it.t = Math.max(0, it.t - dt / 0.5)
        if (it.t <= 0) it.state = "up"
      }
      // tip about the bottom rim on the far side, a little bounce at the end, and a short slide
      const k = it.t
      const fall = it.state === "rising" ? k * k * (3 - 2 * k) : k * k
      const bounce = it.state === "falling" || it.state === "down" ? Math.sin(Math.min(1, Math.max(0, (k - 0.85) / 0.15)) * Math.PI) * 0.12 : 0
      const angle = (Math.PI / 2) * fall - bounce
      tmp.p.set(bx, by, bz).addScaledVector(it.dir, it.r)
      tmp.axis.crossVectors(UP, it.dir).normalize()
      tmp.m.makeTranslation(tmp.p.x + it.dir.x * 0.03 * fall, tmp.p.y, tmp.p.z + it.dir.z * 0.03 * fall)
      tmp.m.multiply(tmp.r.makeRotationAxis(tmp.axis, angle))
      tmp.m.multiply(tmp.r.makeTranslation(-tmp.p.x, -tmp.p.y, -tmp.p.z))
      it.node.matrix.copy(tmp.m)
      it.node.matrixWorldNeedsUpdate = true
      // the coffee runs out of the mouth once it is down, and dries up as it stands again
      const target = it.state === "down" ? 1 : it.state === "falling" ? Math.max(0, (k - 0.7) / 0.3) * 0.3 : 0
      it.spill += (target - it.spill) * (1 - Math.exp(-dt * (target > it.spill ? 1.6 : 4)))
      it.puddle.visible = it.spill > 0.01
      if (it.puddle.visible) {
        const reach = it.h + 0.05
        it.puddle.position.set(bx + it.dir.x * (it.r + reach * 0.75), by + 0.0015, bz + it.dir.z * (it.r + reach * 0.75))
        it.puddle.rotation.z = Math.atan2(it.dir.z, it.dir.x) * -1
        it.puddle.scale.set(0.11 * it.spill + 0.01, 0.07 * it.spill + 0.01, 1)
        it.puddle.material.opacity = 0.88 * Math.min(1, it.spill * 3)
      }
    }
  })

  return items.map((it) => <primitive key={it.id} object={it.puddle} />)
}

// Sky colour and lawn follow the time of day.
function Atmosphere({ lightingRef, groundRef }) {
  const { scene } = useThree()
  const bg = useRef(new Color("#cfe0ee"))
  useEffect(() => {
    scene.background = bg.current
    return () => {
      scene.background = null
    }
  }, [scene])
  useFrame((_, delta) => {
    const k = 1 - Math.exp(-delta * 4)
    const tod = timeOfDay(lightingRef.current.time)
    bg.current.lerp(tod.sky, k)
    if (groundRef.current) groundRef.current.color.lerp(tod.ground, k)
  })
  return null
}

// Lawn under the room plus an invisible floor plane that receives clicks (walk here).
function Ground({ commandsRef, enabled, groundRef }) {
  const cx = ROOM.x + ROOM.w / 2
  const cz = ROOM.z + ROOM.d / 2
  return (
    <>
      <mesh rotation-x={-Math.PI / 2} position={[cx, -0.16, cz]}>
        <planeGeometry args={[220, 220]} />
        <meshBasicMaterial ref={groundRef} color="#b9cfa1" />
      </mesh>
      <mesh
        rotation-x={-Math.PI / 2}
        position={[cx, 0.01, cz]}
        onClick={(e) => {
          if (!enabled || e.delta > 6) return
          commandsRef.current?.goToPoint(e.point.x, e.point.z)
        }}
      >
        <planeGeometry args={[ROOM.w, ROOM.d]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </>
  )
}

// ------------------------------------------------------------------------------------------------ hotspots

// The two monitors stand side by side, so their labels lean outwards to keep clear of each other.
const LABEL_NUDGE = { "screen-experience": -0.2, "screen-projects": 0.2 }

function labelPosition(h) {
  const [x, y, z] = h.pos
  if (h.kind === "screen") return [x + (LABEL_NUDGE[h.id] ?? 0), y + h.size[1] / 2 + 0.12, z]
  if (h.group === "bookshelf") return [x + 0.06, y + h.size[1] / 2 + 0.07, z]
  return [x, y + 0.16, z]
}

// The box round a thing you can open: width, height, depth (along its face).
function hotspotBox(h) {
  if (h.kind === "book" && h.group) return [h.size[0] + 0.03, h.size[1] + 0.03, 0.2]
  return [h.size[0] + 0.08, h.size[1] + 0.08, h.kind === "book" ? 0.08 : 0.2]
}

// An invisible box on each thing you can open, so clicking the object works as well as clicking its label.
function Hotspots({ interactive, onFocus }) {
  const [hover, setHover] = useState(null)
  useEffect(() => {
    document.body.style.cursor = hover && interactive ? "pointer" : ""
    return () => {
      document.body.style.cursor = ""
    }
  }, [hover, interactive])

  return HOTSPOTS.map((h) => {
    const [x, y, z] = h.pos
    const yaw = Math.atan2(h.face[0], h.face[1])
    const box = hotspotBox(h)
    return (
      <mesh
        key={h.id}
        position={[x, y, z]}
        rotation-y={yaw}
        onPointerOver={(e) => {
          e.stopPropagation()
          setHover(h.id)
        }}
        onPointerOut={() => setHover((cur) => (cur === h.id ? null : cur))}
        onClick={(e) => {
          if (!interactive || e.delta > 6 || document.pointerLockElement) return
          e.stopPropagation()
          onFocus(h.id)
        }}
      >
        <boxGeometry args={box} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    )
  })
}

// Where each label goes on the page, every frame: the things you can open, the lamps (their switch and dimmer
// appear there) and the mochi (it says hello when it arrives). The labels themselves are plain DOM drawn by the
// page (house-overlay.jsx), which reads these positions.
const LABEL_POINTS = [
  ...HOTSPOTS.map((h) => ({ id: h.id, p: new Vector3(...labelPosition(h)) })),
  ...LAMPS.map((l) => ({ id: l.id, p: new Vector3(l.pos[0], l.pos[1] + 0.32, l.pos[2]) })),
]
function LabelTracker({ labelView, sim }) {
  const { camera, size } = useThree()
  const v = useMemo(() => new Vector3(), [])
  useFrame(() => {
    const out = labelView.current
    const put = (id, p) => {
      v.copy(p).project(camera)
      const o = (out[id] ??= { x: 0, y: 0, on: false })
      o.x = ((v.x + 1) / 2) * size.width
      o.y = ((1 - v.y) / 2) * size.height
      o.on = v.z < 1
      return o
    }
    for (const { id, p } of LABEL_POINTS) put(id, p)
    const s = sim.current
    const m = put("mochi", v.set(s.x, s.y + MOCHI_H + 0.22, s.z).clone())
    m.hello = Boolean(s.hello) && s.view !== "first"
    m.say = s.say
  })
  return null
}

// ------------------------------------------------------------------------------------------------ the player

// Expanding ring where you last clicked.
function Marker({ sim }) {
  const ring = useRef(null)
  useFrame((_, delta) => {
    const m = sim.current.marker
    const r = ring.current
    if (!m) {
      r.visible = false
      return
    }
    m.age += delta
    if (m.age > 0.9) {
      sim.current.marker = null
      r.visible = false
      return
    }
    const k = m.age / 0.9
    r.visible = true
    r.position.set(m.x, 0.03, m.z)
    r.scale.setScalar(0.35 + k * 0.5)
    r.material.opacity = 0.85 * (1 - k)
  })
  return (
    <mesh ref={ring} rotation-x={-Math.PI / 2} visible={false}>
      <ringGeometry args={[0.5, 0.7, 32]} />
      <meshBasicMaterial color="#ffffff" transparent depthWrite={false} />
    </mesh>
  )
}

// What you can walk up to and use: the screens and books (E opens them) and the lamps (E switches them; their
// dimmer shows). `reach` is how close the mochi must be, horizontally.
const REACH = { monitor: 1.3, tv: 1.5, deskBook: 0.95, shelfBook: 1.05 }
const TARGETS = [
  ...HOTSPOTS.map((h) => ({
    id: h.id,
    x: h.pos[0],
    z: h.pos[2],
    reach: h.kind === "screen" ? (h.id.startsWith("tv") ? REACH.tv : REACH.monitor) : h.group ? REACH.shelfBook : REACH.deskBook,
  })),
  ...LAMPS.map((l) => ({ id: l.id, x: l.pos[0], z: l.pos[2], reach: l.reach })),
]

// The closest thing in reach, measured against its reach. The current one wins ties (no flicker on a border).
// (In first person the target is what you aim at instead: CameraRig, aimAt.)
function pickTarget(s) {
  let best = null
  let bestScore = 1
  for (const t of TARGETS) {
    let score = Math.hypot(t.x - s.x, t.z - s.z) / t.reach
    if (t.id === s.target) score *= 0.85
    if (score < bestScore) {
      bestScore = score
      best = t.id
    }
  }
  return best
}

const JUMP_BUFFER = 0.15 // a jump pressed this long before landing still happens
const AIR_JUMP_SPEED = 4.6 // the second jump, pressed in the air: about 0.66 m more
const COYOTE = 0.1 // and one pressed just after walking off an edge
const SLIDE = 1.4 // m/s: sliding off a top that isn't for standing on
export const INTRO_SECONDS = 2.6
export const DANCE_SECONDS = 2.1 // the arrival's bounce, spin and bobs, without the drop
const IDLE_DANCE = 7 // seconds standing still before it dances
const KNOCK_SPEED = 2.3 // m/s backwards after hitting something head first
const KNOCK_SECONDS = 0.34
export const DIZZY_SECONDS = 1.9
const DIZZY_PACE = 0.55 // it walks slower while its head spins
const TURN_SPEED = 2.2 // rad/s: the arrow keys turn the view in first person
const FP_TURN = { ArrowLeft: 1, ArrowRight: -1 }
const IDLE_LINES = ["♪ ♫ ♪", "Walk me to a screen!", "Space to jump!", "Press E by a lamp", "Up on the desk?"]

// The mochi: WASD / arrows (with sliding along what it bumps into), Space to jump onto the furniture, or click to
// walk along an A* path on the floor. Gravity, landing on tops, bumping its head under the desk. Jumping head
// first into a wall or anything it can't get on top of bounces it back, dizzy for a moment. Left standing, it
// dances. In first person the keys follow the view (W ahead) and the arrows left and right turn it.
function Player({ sim, nav, commandsRef, callbacks, locked, lightingRef, ready }) {
  const group = useRef(null)
  const motion = useRef({ speed: 0, air: 0, vy: 0, grounded: true, land: 0, intro: null, dance: null, dizzy: 0, bonk: 0, flip: null, hidden: false })
  const keys = useRef(new Set())
  const cb = useRef(callbacks)
  const lockedRef = useRef(locked)
  useEffect(() => {
    cb.current = callbacks
    lockedRef.current = locked
  })

  // It arrives once the room is up: drops in, bounces, spins round once and says hello.
  useEffect(() => {
    if (ready && motion.current.intro === null) motion.current.intro = 0
  }, [ready])

  useEffect(() => {
    const s = sim.current

    commandsRef.current = {
      goToPoint(x, z) {
        if (lockedRef.current) return
        const path = nav.findPath({ x: s.x, z: s.z }, { x, z })
        s.path = path?.length ? path : null
        s.pending = null
        s.faceHeading = null
        s.marker = { x, z, age: 0 }
      },
      goToSpot(id, open = true) {
        const spot = SPOT_BY_ID[id]
        if (!spot || lockedRef.current) return
        const [sx, sz] = spot.stand
        s.faceHeading = null
        if (Math.hypot(sx - s.x, sz - s.z) < 0.25) {
          s.path = null
          s.faceHeading = Math.atan2(spot.prop.x - s.x, spot.prop.z - s.z)
          if (open) s.arriveNow = id
          return
        }
        const path = nav.findPath({ x: s.x, z: s.z }, { x: sx, z: sz })
        s.path = path?.length ? path : null
        s.pending = s.path && open ? id : null
        s.marker = { x: sx, z: sz, age: 0 }
      },
      jump() {
        if (!lockedRef.current) s.jumpQueued = JUMP_BUFFER
      },
    }

    const onKeyDown = (e) => {
      // something open (a screen, a book): the keys are the page's
      if (lockedRef.current || e.ctrlKey || e.metaKey || e.altKey || pageOwnsKey(e)) return
      if (e.code === "Space") {
        e.preventDefault()
        // a button that was just clicked would take the Space as a click too
        if (e.target instanceof HTMLElement && e.target !== document.body) e.target.blur()
        s.jumpQueued = JUMP_BUFFER
        return
      }
      if (!KEYS[e.code]) return
      keys.current.add(e.code)
      e.preventDefault()
    }
    const onKeyUp = (e) => keys.current.delete(e.code)
    const onBlur = () => keys.current.clear()
    window.addEventListener("keydown", onKeyDown)
    window.addEventListener("keyup", onKeyUp)
    window.addEventListener("blur", onBlur)
    return () => {
      commandsRef.current = null
      window.removeEventListener("keydown", onKeyDown)
      window.removeEventListener("keyup", onKeyUp)
      window.removeEventListener("blur", onBlur)
    }
  }, [sim, nav, commandsRef])

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05)
    const s = sim.current
    const m = motion.current
    const fp = s.view === "first"
    let vx = 0
    let vz = 0
    let moving = false
    let arrived = s.arriveNow
    s.arriveNow = null
    if (lockedRef.current) {
      keys.current.clear()
      s.path = null
      s.pending = null
      s.jumpQueued = 0
    }

    let kx = 0
    let kz = 0
    let turn = 0
    for (const code of keys.current) {
      if (fp && FP_TURN[code]) turn += FP_TURN[code]
      else {
        kx += KEYS[code][0]
        kz += KEYS[code][1]
      }
    }
    if (fp && turn) s.look.yaw += turn * TURN_SPEED * dt

    // one axis at a time, so it slides along what it bumps into; `hit` is what stopped it
    let hit = null
    const step = (dx, dz) => {
      let ok = false
      if (dx) {
        const b = blockerAt(s.x + dx, s.z, s.y)
        if (b) hit = b
        else {
          s.x += dx
          vx = dx
          ok = true
        }
      }
      if (dz) {
        const b = blockerAt(s.x, s.z + dz, s.y)
        if (b) hit = b
        else {
          s.z += dz
          vz = dz
          ok = true
        }
      }
      return ok
    }

    const pace = SPEED * (m.dizzy > 0 ? DIZZY_PACE : 1)
    let want = null // the way it tried to go
    if (s.knock) {
      // bounced off something: it flies back, still facing it, and gets control back as it comes down
      s.knock.t -= dt
      step(s.knock.vx * dt, s.knock.vz * dt)
      vx = 0
      vz = 0
      hit = null
      if (s.knock.t <= 0) s.knock = null
    } else if (kx || kz) {
      const len = Math.hypot(kx, kz)
      let wx
      let wz
      if (fp) {
        // W ahead along the view, A and D sideways
        const sy = Math.sin(s.look.yaw)
        const cy = Math.cos(s.look.yaw)
        wx = (-kz * sy - kx * cy) / len
        wz = (-kz * cy + kx * sy) / len
      } else {
        // relative to the screen, which is turned a little from the world axes by the camera azimuth
        const sa = Math.sin(s.camAz ?? 0)
        const ca = Math.cos(s.camAz ?? 0)
        wx = (kx * ca + kz * sa) / len
        wz = (-kx * sa + kz * ca) / len
      }
      s.path = null
      s.pending = null
      s.faceHeading = null
      want = { x: wx, z: wz }
      step(wx * pace * dt, wz * pace * dt)
      moving = vx !== 0 || vz !== 0
      s.hello = false
    } else if (s.path) {
      const target = s.path[0]
      const dx = target.x - s.x
      const dz = target.z - s.z
      const dist = Math.hypot(dx, dz)
      const stepLen = pace * dt
      const last = dist <= stepLen
      const ok = last ? step(dx, dz) : step((dx / dist) * stepLen, (dz / dist) * stepLen)
      if (!ok) {
        s.path = null // something in the way up here (it was planned on the floor)
        s.pending = null
      } else if (last) {
        s.path.shift()
        if (!s.path.length) {
          s.path = null
          if (s.pending) {
            arrived = s.pending
            s.pending = null
            const spot = SPOT_BY_ID[arrived]
            s.faceHeading = Math.atan2(spot.prop.x - s.x, spot.prop.z - s.z)
          }
        }
      }
      moving = true
      s.hello = false
    }

    // Head first into something big it can't get on top of (a wall, the bookcase, the cabinet, the floor lamp),
    // still on the way up and well off the ground: it bounces back off and its head spins for a moment. Smaller
    // things (a monitor, the TV, a chair's back) only stop it, so it still lands on the desk or the sideboard
    // beside them.
    const big = hit && !hit.walk && (hit.kind === "wall" || hit.kind === "shelf" || (hit.y0 < 0.1 && hit.y1 > 1.25))
    if (big && want && !s.grounded && s.vy > 0.5 && s.y - groundAt(s.x, s.z, s.y).y > 0.2 && hit.y1 > s.y + riseLeft(s.vy) + STEP) {
      s.knock = { vx: -want.x * KNOCK_SPEED, vz: -want.z * KNOCK_SPEED, t: KNOCK_SECONDS }
      s.vy = Math.max(s.vy * 0.25, 1.6)
      s.path = null
      s.pending = null
      s.hello = false
      m.dizzy = DIZZY_SECONDS
      m.bonk = 1
      m.dance = null
    }

    // Up and down: jump, gravity, landing on whatever top is under it, its head against the desk's underside.
    s.jumpQueued = Math.max(0, (s.jumpQueued ?? 0) - dt)
    s.coyote = s.grounded ? COYOTE : Math.max(0, (s.coyote ?? 0) - dt)
    if (s.grounded) s.airJumps = 1
    if (s.jumpQueued > 0 && s.coyote > 0 && m.intro === Infinity && !s.knock) {
      s.vy = JUMP_SPEED
      s.grounded = false
      s.coyote = 0
      s.jumpQueued = 0
      s.hello = false
      m.dance = null
    } else if (s.jumpQueued > 0 && s.airJumps > 0 && !s.grounded && !s.knock && (s.vy > 0 || s.y - groundAt(s.x, s.z, s.y).y > 0.15)) {
      // Space again in the air: a second jump, with a spin
      s.vy = AIR_JUMP_SPEED
      s.airJumps = 0
      s.jumpQueued = 0
      m.flip = 0
    }
    s.vy -= GRAVITY * dt
    let ny = s.y + s.vy * dt
    if (s.vy > 0) {
      const ceil = ceilingAt(s.x, s.z, s.y)
      if (ny + MOCHI_H > ceil) {
        ny = ceil - MOCHI_H
        // a hard knock on the head (jumping under the desk): a little dizzy too
        if (s.vy > 2.5) {
          m.dizzy = Math.max(m.dizzy, DIZZY_SECONDS * 0.6)
          m.bonk = 0.8
        }
        s.vy = 0
      }
    }
    const ground = groundAt(s.x, s.z, Math.max(s.y, ny))
    if (ny <= ground.y) {
      if (!s.grounded && s.vy < -1.5) m.land = Math.min(1, -s.vy / 6)
      ny = ground.y
      s.vy = 0
      s.grounded = true
    } else {
      s.grounded = false
    }
    s.y = ny
    // a top that isn't for standing on (a monitor, the bin): it slides off
    if (s.grounded && ground.collider && !ground.walk) {
      const d = slideOff(ground.collider, s.x, s.z)
      s.x += d.x * SLIDE * dt
      s.z += d.z * SLIDE * dt
    }
    depenetrate(s, s.y)

    // Walk-cycle strength eases in and out instead of snapping.
    m.speed += ((moving && s.grounded ? 1 : 0) - m.speed) * (1 - Math.exp(-dt * 10))
    m.vy = s.vy
    m.grounded = s.grounded
    m.air = s.y - groundAt(s.x, s.z, s.y).y
    m.land = Math.max(0, m.land - dt * 4)
    m.dizzy = Math.max(0, m.dizzy - dt)
    m.bonk = Math.max(0, m.bonk - dt * 5)
    if (m.flip !== null) m.flip = m.flip >= 1 ? null : m.flip + dt / 0.45
    m.hidden = Boolean(s.hideBody)
    if (m.intro !== null && m.intro !== Infinity) {
      m.intro += dt
      s.hello = m.intro > 0.7 && m.intro < INTRO_SECONDS + 3.5 && s.hello !== false
      if (m.intro > INTRO_SECONDS) m.intro = Infinity
    }
    if (m.intro === Infinity && s.hello && (s.helloT = (s.helloT ?? 0) + dt) > 3.5) s.hello = false

    // Left standing a while, it dances (the hop and spin it arrived with) and says something.
    const still = !moving && s.grounded && !s.knock && !s.path && !lockedRef.current && m.intro === Infinity && m.dizzy === 0 && !fp
    s.idle = still ? (s.idle ?? 0) + dt : 0
    if (m.dance === null && s.idle > IDLE_DANCE) {
      m.dance = 0
      s.idle = -DANCE_SECONDS - Math.random() * 5
      s.say = IDLE_LINES[Math.floor(Math.random() * IDLE_LINES.length)]
      s.hello = true
      s.helloT = 0
    }
    if (m.dance !== null) {
      m.dance += dt
      if (m.dance > DANCE_SECONDS || moving) m.dance = null
    }

    if (fp) s.heading = s.look.yaw
    else {
      const desired = moving ? Math.atan2(vx, vz) : s.faceHeading
      if (desired != null) {
        const diff = angleDiff(s.heading, desired)
        s.heading += diff * (1 - Math.exp(-dt * (moving ? 14 : 8)))
      }
    }
    if (s.heading > Math.PI) s.heading -= Math.PI * 2
    else if (s.heading <= -Math.PI) s.heading += Math.PI * 2

    group.current.position.set(s.x, s.y, s.z)
    group.current.rotation.y = s.heading

    const target = lockedRef.current ? null : fp ? (s.aim ?? null) : pickTarget(s)
    if (target !== s.target) {
      s.target = target
      cb.current.onTarget(target)
    }
    if (arrived) cb.current.onArrive(arrived)
  })

  return (
    <group ref={group}>
      <Mochi motion={motion} lightingRef={lightingRef} />
    </group>
  )
}

// ------------------------------------------------------------------------------------------------ camera

// Capture the mouse for the first-person view (needs a click or a key press just before; quietly does nothing
// where it isn't allowed).
function capture(el) {
  try {
    el.requestPointerLock()?.catch?.(() => {})
  } catch {
    // not supported (some phones): moving or dragging still looks around
  }
}

// What you can aim at in first person: each screen and book as the box you can click (Hotspots), each lamp as a
// ball round its shade. Within AIM_REACH of the eye.
const AIM_REACH = 3.2
const AIM_BOXES = HOTSPOTS.map((h) => {
  const [w, hgt, dep] = hotspotBox(h)
  const yaw = Math.atan2(h.face[0], h.face[1])
  return { id: h.id, c: h.pos, cos: Math.cos(yaw), sin: Math.sin(yaw), h: [w / 2 + 0.04, hgt / 2 + 0.04, dep / 2 + 0.04] }
})
const AIM_BALLS = LAMPS.map((l) => ({ id: l.id, c: l.pos, r: 0.24 }))

// The nearest thing the ray from `o` along unit `d` meets, or null.
function aimAt(o, d) {
  let best = null
  let bestT = AIM_REACH
  for (const b of AIM_BOXES) {
    // into the box's frame (turned by yaw about y)
    const px = o.x - b.c[0]
    const py = o.y - b.c[1]
    const pz = o.z - b.c[2]
    const lo = [px * b.cos - pz * b.sin, py, px * b.sin + pz * b.cos]
    const ld = [d.x * b.cos - d.z * b.sin, d.y, d.x * b.sin + d.z * b.cos]
    let t0 = 0
    let t1 = bestT
    for (let i = 0; i < 3 && t0 <= t1; i++) {
      if (Math.abs(ld[i]) < 1e-9) {
        if (Math.abs(lo[i]) > b.h[i]) t0 = Infinity
        continue
      }
      const a = (-b.h[i] - lo[i]) / ld[i]
      const c = (b.h[i] - lo[i]) / ld[i]
      t0 = Math.max(t0, Math.min(a, c))
      t1 = Math.min(t1, Math.max(a, c))
    }
    if (t0 <= t1 && t0 < bestT) {
      bestT = t0
      best = b.id
    }
  }
  for (const b of AIM_BALLS) {
    const px = b.c[0] - o.x
    const py = b.c[1] - o.y
    const pz = b.c[2] - o.z
    const t = px * d.x + py * d.y + pz * d.z
    if (t <= 0 || t >= bestT) continue
    const miss = Math.hypot(px - d.x * t, py - d.y * t, pz - d.z * t)
    if (miss < b.r) {
      bestT = t
      best = b.id
    }
  }
  return best
}

const FP_FOV = 62 // seen through the mochi's eyes: a wide, natural view (the room view uses the narrow FOV)
const FP_EYE = 0.34 // eye height above its feet
const LOOK = 0.0026 // radians per pixel of mouse movement
const EDGE = 0.08 // the outer 8% of the screen on each side keeps turning the view
const EDGE_TURN = 1.6 // rad/s at the very edge

const pose = () => ({ pos: new Vector3(), target: new Vector3(), up: new Vector3(0, 1, 0), fov: FOV })
const copyPose = (a, b) => {
  a.pos.copy(b.pos)
  a.target.copy(b.target)
  a.up.copy(b.up)
  a.fov = b.fov ?? FOV
  return a
}

// Dollhouse camera that follows the mochi (drag to turn, wheel to zoom), the mochi's own eyes in first person
// (the view follows the mouse as it moves; held at a side edge it keeps turning), and flights to a thing when it
// is opened: square on to a screen, or in front of a book. Each move is an eased flight from wherever the camera
// is. `screenView` receives where the focused screen lands on the page, so the page can lay the website over it.
function CameraRig({ sim, focusId, view, screenView, resetRef, onUse }) {
  const { camera, size, gl } = useThree()
  const orbit = useRef({ fx: ROOM.x + ROOM.w / 2, fy: 1, fz: ROOM.z + ROOM.d / 2, az: BASE_AZ, el: BASE_EL, dist: 16, ready: false })
  const user = useRef({ ...START })
  const cur = useRef(pose())
  const from = useRef(pose())
  const live = useRef(pose())
  const eyes = useRef(pose())
  const flight = useRef(null)
  const key = useRef(undefined)
  const tmp = useRef(new Vector3())
  const state = useRef({ view, focusId, onUse })
  useEffect(() => {
    state.current = { view, focusId, onUse }
  })

  // The mouse: drag turns the room (limited so the cutaway never shows the wrong side), wheel zooms. In first
  // person it is captured, so the centre of the view is where you aim (the crosshair) and moving the mouse turns
  // it; a click uses what you aim at. Freed (Esc), moving it over the room still looks around, and a click
  // captures it again.
  const pointer = useRef(null) // where the mouse is over the canvas, 0..1 across
  useEffect(() => {
    const el = gl.domElement
    let last = null
    const firstPerson = () => state.current.view === "first" && !state.current.focusId
    const down = (e) => {
      last = { x: e.clientX, y: e.clientY }
    }
    const move = (e) => {
      if (firstPerson()) return
      if (!last || !(e.buttons & 1)) return
      const dx = e.clientX - last.x
      const dy = e.clientY - last.y
      last = { x: e.clientX, y: e.clientY }
      const u = user.current
      u.az = clamp(u.az - dx * 0.004, AZ_MIN - BASE_AZ, AZ_MAX - BASE_AZ)
      u.el = clamp(u.el + dy * 0.003, -0.25, 0.3)
    }
    const up = () => {
      last = null
    }
    const hover = (e) => {
      const locked = document.pointerLockElement === el
      const r = el.getBoundingClientRect()
      pointer.current = locked ? null : { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }
      if (!firstPerson() || !sim.current.look) return
      const L = sim.current.look
      L.yaw -= e.movementX * LOOK
      L.pitch = clamp(L.pitch - e.movementY * LOOK, -1.25, 1.25)
    }
    const leave = () => {
      pointer.current = null
    }
    const click = () => {
      if (!firstPerson()) return
      if (document.pointerLockElement === el) state.current.onUse?.()
      else capture(el)
    }
    const wheel = (e) => {
      if (state.current.view === "first") return
      const u = user.current
      u.zoom = clamp(u.zoom * Math.exp(e.deltaY * 0.0012), 0.55, 1.35)
    }
    el.addEventListener("pointerdown", down)
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
    el.addEventListener("pointermove", hover)
    el.addEventListener("pointerleave", leave)
    el.addEventListener("click", click)
    el.addEventListener("wheel", wheel, { passive: true })
    return () => {
      el.removeEventListener("pointerdown", down)
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      el.removeEventListener("pointermove", hover)
      el.removeEventListener("pointerleave", leave)
      el.removeEventListener("click", click)
      el.removeEventListener("wheel", wheel)
    }
  }, [gl, sim])

  // Into first person (or back to it from something opened): capture the mouse; out of it: let it go.
  useEffect(() => {
    const el = gl.domElement
    if (view === "first" && !focusId) capture(el)
    else if (document.pointerLockElement === el) document.exitPointerLock()
  }, [gl, view, focusId])
  useEffect(
    () => () => {
      if (document.pointerLockElement) document.exitPointerLock()
    },
    [],
  )

  useEffect(() => {
    resetRef.current = () => {
      user.current = { ...START }
      if (sim.current.look) sim.current.look.pitch = 0
    }
  }, [resetRef, sim])

  useFrame((_, delta) => {
    const s = sim.current
    const aspect = size.width / size.height
    const hs = focusId ? HOTSPOT_BY_ID[focusId] : null

    // The room view, always kept up to date: framed whole, leaning a little towards the mochi.
    const o = orbit.current
    const cx = ROOM.x + ROOM.w / 2
    const cz = ROOM.z + ROOM.d / 2
    const tx = cx + (s.x - cx) * 0.2
    const tz = cz + (s.z - cz) * 0.2
    const az = BASE_AZ + user.current.az
    const el = BASE_EL + user.current.el
    // A phone held upright can't show the whole room, so frame closer there.
    const fit = aspect < 0.9 ? 6.2 / (2 * TAN_HALF * aspect) : fitRoom(tx, 0.8, tz, az, el, TAN_HALF, aspect)
    const dist = clamp(fit * user.current.zoom, 5, 40)
    const k = o.ready ? 1 - Math.exp(-delta * 3) : 1
    o.ready = true
    o.fx += (tx - o.fx) * k
    o.fy += (0.8 - o.fy) * k
    o.fz += (tz - o.fz) * k
    o.az += angleDiff(o.az, az) * k
    o.el += (el - o.el) * k
    o.dist += (dist - o.dist) * k
    s.camAz = o.az
    const room = live.current
    room.target.set(o.fx, o.fy, o.fz)
    room.pos.set(o.fx + Math.sin(o.az) * Math.cos(o.el) * o.dist, o.fy + Math.sin(o.el) * o.dist, o.fz + Math.cos(o.az) * Math.cos(o.el) * o.dist)
    room.up.set(0, 1, 0)
    room.fov = FOV

    // Through its eyes: where it stands, looking where the mouse turned it. The mouse held near a side edge
    // keeps turning that way, so it can look all the way round.
    const fp = eyes.current
    if (s.look) {
      const L = s.look
      const ptr = pointer.current
      if (view === "first" && !focusId && ptr) {
        const edge = ptr.x < EDGE ? (EDGE - ptr.x) / EDGE : ptr.x > 1 - EDGE ? -(ptr.x - 1 + EDGE) / EDGE : 0
        L.yaw += edge * EDGE_TURN * delta
      }
      const eye = s.y + FP_EYE
      const cp = Math.cos(L.pitch)
      fp.pos.set(s.x, eye, s.z)
      fp.target.set(s.x + Math.sin(L.yaw) * cp, eye + Math.sin(L.pitch), s.z + Math.cos(L.yaw) * cp)
      fp.up.set(0, 1, 0)
      fp.fov = FP_FOV
    }

    let dest = view === "first" && s.look ? fp : room
    if (hs?.kind === "screen") dest = { ...screenPose(hs.corners, aspect, SCREEN_FILL), fov: FOV }
    else if (hs?.kind === "book") dest = { ...bookPose(BOOKS[hs.book]), fov: FOV }

    // A new destination: fly there from wherever the camera is now.
    const k2 = focusId ?? view
    if (key.current !== k2) {
      if (key.current === undefined) copyPose(cur.current, dest)
      else {
        copyPose(from.current, cur.current)
        const far = from.current.pos.distanceTo(dest.pos)
        flight.current = { t: 0, dur: clamp(0.7 + far * 0.06, 0.9, 1.5) }
      }
      key.current = k2
    }
    const c = cur.current
    if (flight.current) {
      const f = flight.current
      f.t += delta / f.dur
      const e = easeInOut(Math.min(1, f.t))
      c.pos.lerpVectors(from.current.pos, dest.pos, e)
      c.target.lerpVectors(from.current.target, dest.target, e)
      c.up.lerpVectors(from.current.up, dest.up, e).normalize()
      c.fov = from.current.fov + (dest.fov - from.current.fov) * e
      if (f.t >= 1) flight.current = null
    } else copyPose(c, dest)

    camera.position.copy(c.pos)
    camera.up.copy(c.up)
    camera.lookAt(c.target)
    if (Math.abs(camera.fov - c.fov) > 1e-3) {
      camera.fov = c.fov
      camera.updateProjectionMatrix()
    }
    // the camera inside the mochi: hide its body
    s.hideBody = Math.hypot(c.pos.x - s.x, c.pos.y - (s.y + 0.22), c.pos.z - s.z) < 0.6
    // first person: what the centre of the view rests on (the player picks that as the target)
    s.aim = view === "first" && !focusId && !flight.current ? aimAt(c.pos, tmp.current.subVectors(c.target, c.pos).normalize()) : null

    // Where is the focused screen on the page? Only meaningful once the camera has arrived in front of it.
    const out = screenView.current
    if (hs?.kind === "screen") {
      camera.updateMatrixWorld()
      let x0 = Infinity
      let y0 = Infinity
      let x1 = -Infinity
      let y1 = -Infinity
      for (const p of hs.corners) {
        tmp.current.set(p[0], p[1], p[2]).project(camera)
        const sx = ((tmp.current.x + 1) / 2) * size.width
        const sy = ((1 - tmp.current.y) / 2) * size.height
        x0 = Math.min(x0, sx)
        x1 = Math.max(x1, sx)
        y0 = Math.min(y0, sy)
        y1 = Math.max(y1, sy)
      }
      out.left = x0
      out.top = y0
      out.width = x1 - x0
      out.height = y1 - y0
      out.settled = !flight.current
    } else {
      out.settled = false
    }
  })
  return null
}

// -------------------------------------------------------------------------------------------------- world

export default function HouseWorld({ commandsRef, resetRef, lightingRef, focusId, view = "room", screenView, bookView, labelView, onTarget, onArrive, onFocus, onUse, ready }) {
  const nav = useMemo(() => createNav(ROOM), [])
  const sim = useRef(null)
  if (sim.current === null) {
    const start = nav.nearestFree(SPAWN.x, SPAWN.z)
    sim.current = {
      x: start.x,
      y: 0,
      z: start.z,
      vy: 0,
      grounded: true,
      heading: 0, // facing the camera
      path: null,
      pending: null,
      faceHeading: null,
      arriveNow: null,
      target: null, // what E would open or switch now
      hello: null, // its speech bubble: while it arrives, and when it dances
      say: null,
      marker: null,
      camAz: BASE_AZ,
      view: "room",
      look: null, // first person: { yaw, pitch }
    }
  }
  // Into first person: it looks the way it faces.
  useEffect(() => {
    const s = sim.current
    if (view === "first" && s.view !== "first") s.look = { yaw: s.heading, pitch: -0.12 }
    s.view = view
  }, [view])
  const callbacks = useMemo(() => ({ onTarget, onArrive }), [onTarget, onArrive])
  const interactive = !focusId
  const groundRef = useRef(null)
  const focus = focusId ? HOTSPOT_BY_ID[focusId] : null

  return (
    <>
      <Atmosphere lightingRef={lightingRef} groundRef={groundRef} />
      <Suspense fallback={null}>
        <OfficeRoom lightingRef={lightingRef} openBook={focus?.kind === "book" ? focus.book : null} bookView={bookView} sim={sim} />
        <ScreenPower focusId={focusId} screenView={screenView} sim={sim} />
      </Suspense>
      <Ground commandsRef={commandsRef} enabled={interactive && view !== "first"} groundRef={groundRef} />
      <Hotspots interactive={interactive} onFocus={onFocus} />
      <Marker sim={sim} />
      <Player sim={sim} nav={nav} commandsRef={commandsRef} callbacks={callbacks} locked={!interactive} lightingRef={lightingRef} ready={ready} />
      <CameraRig sim={sim} focusId={focusId} view={view} screenView={screenView} resetRef={resetRef} onUse={onUse} />
      {/* after the camera has moved this frame, so the labels never trail behind it */}
      <LabelTracker labelView={labelView} sim={sim} />
    </>
  )
}
