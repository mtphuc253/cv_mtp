"use client"

import { useEffect, useMemo, useRef } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import { BoxGeometry, CanvasTexture, CylinderGeometry, DoubleSide, Group, Mesh, PlaneGeometry, Quaternion, RepeatWrapping, SRGBColorSpace, Vector3 } from "three"
import { MATERIALS } from "./office-data"
import { clamp01, easeInOut, easeOut, readingPose, shelfPose } from "./focus-camera"
import { createPropMaterial } from "./office-material"

// A hero book taken off the shelf (or picked up from the desk) and opened in front of the camera, the way you'd
// take a book down to read it:
//
//   0.00-0.55 s  the camera walks up to it
//   0.55-1.15 s  it slides out of the shelf along its spine (on the desk: lifts off)
//   1.15-2.05 s  it comes up to the camera, turning to face it
//   2.05-2.80 s  the cover opens, half the pages with it, until the spread lies flat
//
// Closing plays the same path backwards, a little faster. The baked copy of the book in the room is hidden while
// this one is out. The open spread's place on the page is reported through `bookView` so the page content can be
// laid over it.
//
// Before that, when the mochi walks up to it (it is the thing E would open), the book says so: a shelf book slides
// a third of the way out and lights up, and slides back when the mochi walks on; the desk book floats up and
// bobs. Opening it then carries on from there.

const T_PULL = [0.55, 1.15]
const T_FLY = [1.15, 2.05]
const T_OPEN = [2.05, 2.8]
export const BOOK_READY = T_OPEN[1]

const between = (t, [a, b]) => clamp01((t - a) / (b - a))

// Box with texture coordinates in metres / tile, so cloth keeps its real weave size on every face.
function clothBox(w, h, d, tile) {
  const g = new BoxGeometry(w, h, d)
  const uv = g.attributes.uv
  const dims = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ]
  for (let f = 0; f < 6; f++) {
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k
      uv.setXY(i, (uv.getX(i) * dims[f][0]) / tile, (uv.getY(i) * dims[f][1]) / tile)
    }
  }
  return g
}

// Fine stacked-paper lines for the page block's edges. `across`: lines run along u (else along v).
function pageEdgeTexture(across) {
  const c = document.createElement("canvas")
  c.width = c.height = 256
  const ctx = c.getContext("2d")
  ctx.fillStyle = "#f3efe4"
  ctx.fillRect(0, 0, 256, 256)
  for (let i = 0; i < 256; i += 2) {
    const a = 0.05 + Math.random() * 0.09
    ctx.fillStyle = `rgba(120,105,80,${a})`
    if (across) ctx.fillRect(0, i, 256, 1)
    else ctx.fillRect(i, 0, 1, 256)
  }
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.wrapS = t.wrapT = RepeatWrapping
  return t
}

// Gold foil, as baked (office.py: gold_foil, linear 0.584 0.356 0.102), with a little sheen across it.
function goldFill(ctx, w, h) {
  const g = ctx.createLinearGradient(0, 0, w, h)
  g.addColorStop(0, "#b8904d")
  g.addColorStop(0.45, "#d9b46c")
  g.addColorStop(0.55, "#d2ab62")
  g.addColorStop(1, "#a97f3c")
  return g
}

const PX = 4200 // canvas pixels per metre of cover
const SERIF = "Georgia, 'Times New Roman', serif"

function canvasTexture(c) {
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 8
  return t
}

// The front cover's title, laid out exactly as the baked book's (office.py, _book, title_on="cover"): the title
// at 53% of the width from the spine and 16% of the height above the middle, set at min(11% of the width, 2 cm),
// between two rules 3 cm above and below it, 60% of the width long. The texture covers the whole board.
function coverTexture(title, W, H) {
  const c = document.createElement("canvas")
  c.width = Math.round((W - 0.002) * PX)
  c.height = Math.round(H * PX)
  const ctx = c.getContext("2d")
  const x = (W * 0.53 - 0.001) * PX
  const y = (H / 2 - H * 0.16) * PX
  ctx.fillStyle = goldFill(ctx, c.width, c.height)
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  ctx.font = `700 ${Math.min(W * 0.11, 0.02) * PX}px ${SERIF}`
  ctx.fillText(title, x, y)
  for (const d of [0.03, -0.03]) ctx.fillRect(x - W * 0.3 * PX, y - (d + 0.0007) * PX, W * 0.6 * PX, 0.0014 * PX)
  return canvasTexture(c)
}

// The spine's title, as baked (title_on="spine"): reading top to bottom, centred 12% of the height above the
// middle, set at min(42% of the thickness, 2.4 cm), with a foil band 30% of the height above and below it.
// The texture runs the full height of the spine (canvas x: top to bottom) and 72% of its thickness.
function spineTexture(title, H, T) {
  const c = document.createElement("canvas")
  c.width = Math.round(H * PX)
  c.height = Math.round(T * 0.72 * PX)
  const ctx = c.getContext("2d")
  const at = (v) => (H / 2 - v) * PX
  ctx.fillStyle = goldFill(ctx, c.width, c.height)
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  ctx.font = `700 ${Math.min(T * 0.42, 0.024) * PX}px ${SERIF}`
  ctx.fillText(title, at(H * 0.12), c.height / 2)
  const across = (T * 0.6 * PX)
  for (const v of [H * 0.12 + H * 0.3, H * 0.12 - H * 0.3]) ctx.fillRect(at(v) - 0.0008 * PX, (c.height - across) / 2, 0.0016 * PX, across)
  return canvasTexture(c)
}

function buildBook(book, linen, shared) {
  const [W, H, T] = book.size
  const glow = { value: 0 } // shared by all its materials: lit up while it is the one you'd open
  const tc = 0.0026 // board
  const ov = 0.0032 // boards overhang the pages
  const a = 0.006 // how far the rounded spine bulges
  const cloth = MATERIALS[`cloth_${book.id}`] ?? { mul: [0.2, 0.2, 0.2], add: [0, 0, 0] }
  const clothMat = createPropMaterial({ map: linen, mul: cloth.mul, add: cloth.add, shared, glow })
  const paper = createPropMaterial({ color: [0.92, 0.9, 0.85], shared, glow })
  const edgeU = createPropMaterial({ map: pageEdgeTexture(true), shared, glow })
  const edgeV = createPropMaterial({ map: pageEdgeTexture(false), shared, glow })
  // page block faces: +x fore-edge, -x gutter, +y top, -y bottom, +z / -z the page surfaces
  const pageMats = [edgeV, edgeV, edgeU, edgeU, paper, paper]
  const tile = 0.14
  const textures = []
  const disposables = [clothMat, paper, edgeU, edgeV]

  const root = new Group() // origin on the hinge: the spine, mid-thickness
  const back = new Mesh(clothBox(W - 0.002, H, tc, tile), clothMat)
  back.position.set(0.001 + (W - 0.002) / 2, 0, -T / 2 + tc / 2)
  const backPages = new Mesh(new BoxGeometry(W - ov - 0.004, H - 2 * ov, T / 2 - tc), pageMats)
  backPages.position.set(0.004 + (W - ov - 0.004) / 2, 0, -(T / 2 - tc) / 2)

  // the front half swings open around the spine
  const front = new Group()
  const frontBoard = new Mesh(clothBox(W - 0.002, H, tc, tile), clothMat)
  frontBoard.position.set(0.001 + (W - 0.002) / 2, 0, T / 2 - tc / 2)
  const frontPages = new Mesh(new BoxGeometry(W - ov - 0.004, H - 2 * ov, T / 2 - tc), pageMats)
  frontPages.position.set(0.004 + (W - ov - 0.004) / 2, 0, (T / 2 - tc) / 2)
  front.add(frontBoard, frontPages)

  // rounded spine (half an elliptic tube) that turns half as far as the cover, like a real hinge
  const spineGeo = new CylinderGeometry(T / 2, T / 2, H, 24, 1, true, Math.PI, Math.PI)
  spineGeo.scale(a / (T / 2), 1, 1)
  const spineUv = spineGeo.attributes.uv
  for (let i = 0; i < spineUv.count; i++) spineUv.setXY(i, (spineUv.getX(i) * Math.PI * T) / 2 / tile, (spineUv.getY(i) * H) / tile)
  const spine = new Group()
  const spineMat = createPropMaterial({ map: linen, mul: cloth.mul, add: cloth.add, shared, glow })
  spineMat.side = DoubleSide
  disposables.push(spineMat)
  spine.add(new Mesh(spineGeo, spineMat))

  // titles, in the same place as on the baked book: the desk book carries its title on the cover, the shelf
  // books on the spine (their covers, never seen on the shelf, get the desk book's cover design)
  const coverTex = coverTexture(book.title, W, H)
  textures.push(coverTex)
  const coverTitle = new Mesh(new PlaneGeometry(W - 0.002, H), createPropMaterial({ map: coverTex, alpha: true, shared, glow }))
  coverTitle.position.set(W / 2, 0, T / 2 + 0.0004)
  front.add(coverTitle)
  disposables.push(coverTitle.material)
  // the manifest doesn't say which: the desk book lies flat (its cover faces up), the shelf books stand
  const titleOnCover = Math.abs(book.n[1]) > 0.7
  if (!titleOnCover) {
    const spineTex = spineTexture(book.title, H, T)
    textures.push(spineTex)
    const spineTitle = new Mesh(new PlaneGeometry(H, T * 0.72), createPropMaterial({ map: spineTex, alpha: true, shared, glow }))
    // facing out of the spine, reading top to bottom, letters' tops towards the front cover
    spineTitle.rotation.set(0, -Math.PI / 2, -Math.PI / 2)
    spineTitle.position.set(-a - 0.0004, 0, 0)
    spine.add(spineTitle)
    disposables.push(spineTitle.material)
  }

  root.add(back, backPages, front, spine)
  root.visible = false
  const dispose = () => {
    root.traverse((o) => o.geometry?.dispose())
    disposables.forEach((m) => m.dispose())
    textures.forEach((t) => t.dispose())
    edgeU.uniforms.map.value.dispose()
    edgeV.uniforms.map.value.dispose()
  }
  return { root, front, spine, glow, dispose }
}

const PEEK_SHELF = 0.34 // of its width: how far a shelf book slides out to say "this one"
const PEEK_DESK = 0.09 // metres the desk book floats up
const KEEP_CLEAR = 0.38 // the desk book stays down while the mochi stands on the desk right over it

export function HeroBook({ book, linen, shared, open, bookView, roomNodes, sim }) {
  const { camera, size } = useThree()
  const parts = useMemo(() => buildBook(book, linen, shared), [book, linen, shared])
  useEffect(() => () => parts.dispose(), [parts])
  const t = useRef(0)
  const peek = useRef({ p: 0, glow: 0, clock: 0 })
  const tmp = useMemo(() => ({ p: new Vector3(), q: new Quaternion(), v: new Vector3(), tilt: new Quaternion(), axis: new Vector3() }), [])
  const onDesk = Math.abs(book.n[1]) > 0.7
  const hotspotId = `book-${book.id}`

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05)
    t.current = open ? Math.min(BOOK_READY, t.current + dt) : Math.max(0, t.current - dt * 1.5)
    const time = t.current

    // Picked out by the mochi walking up? (Held as it is while the book opens, so the opening carries on from it.)
    const pk = peek.current
    pk.clock += dt
    const s = sim?.current
    const chosen = Boolean(s && s.target === hotspotId)
    let want = chosen ? 1 : 0
    if (onDesk && s && s.y > 0.5 && Math.hypot(s.x - book.centre[0], s.z - book.centre[2]) < KEEP_CLEAR) want = 0
    if (!open) pk.p += (want - pk.p) * (1 - Math.exp(-dt * 7))
    pk.glow += ((chosen && !open ? 1 : 0) - pk.glow) * (1 - Math.exp(-dt * 8))
    parts.glow.value = pk.glow

    const root = parts.root
    const baked = roomNodes?.[book.node]
    const out = time > T_PULL[0] - 0.001 || pk.p > 0.003 || pk.glow > 0.01
    root.visible = out
    if (baked) baked.visible = !out
    if (!out) {
      if (bookView.current.id === book.id) bookView.current.ready = false
      return
    }

    const [W, H] = book.size
    const home = shelfPose(book)
    const read = readingPose(book, size.width / size.height)

    // 1. out of the shelf along the spine, or up off the desk: as far as the peek or the pull has it
    const pull = easeInOut(between(time, T_PULL))
    const peekAmount = easeOut(clamp01(pk.p))
    const dist = onDesk ? Math.max(0.06 * pull, PEEK_DESK * peekAmount) : Math.max(W * 0.92 * pull, W * PEEK_SHELF * peekAmount)
    const away = onDesk ? tmp.v.set(...book.n).multiplyScalar(dist) : tmp.v.set(...book.u).multiplyScalar(-dist)
    const pulled = home.origin.clone().add(away)

    // 2. up to the camera; the closed book is centred on the screen, then slides so the spine is
    const fly = easeInOut(between(time, T_FLY))
    const opening = easeInOut(between(time, T_OPEN))
    const closedAt = read.spine.clone().addScaledVector(read.right, -(W / 2) * (1 - opening))
    tmp.p.lerpVectors(pulled, closedAt, fly)
    tmp.p.y += Math.sin(Math.PI * fly) * 0.06
    tmp.q.slerpQuaternions(home.quaternion, read.quaternion, fly)
    if (onDesk && peekAmount > 0) {
      // floating: a gentle bob, and a slight tip towards the viewer
      const still = peekAmount * (1 - fly)
      tmp.p.y += Math.sin(pk.clock * 2.6) * 0.008 * still
      tmp.tilt.setFromAxisAngle(tmp.axis.set(...book.u), (0.1 + 0.03 * Math.sin(pk.clock * 1.7)) * still)
      tmp.q.premultiply(tmp.tilt)
    }
    root.position.copy(tmp.p)
    root.quaternion.copy(tmp.q)

    // 3. open: cover and the front half of the pages turn 180 degrees about the spine, towards the reader
    const angle = -Math.PI * easeOut(opening)
    parts.front.rotation.y = angle
    parts.spine.rotation.y = angle / 2

    // Where the pages are on the page, once the spread lies flat.
    const view = bookView.current
    if (time >= BOOK_READY - 0.001) {
      root.updateMatrixWorld()
      camera.updateMatrixWorld()
      const ov = 0.0032
      const corner = (x, y) => {
        tmp.v.set(x, y, 0).applyMatrix4(root.matrixWorld).project(camera)
        return [((tmp.v.x + 1) / 2) * size.width, ((1 - tmp.v.y) / 2) * size.height]
      }
      const [x0, y0] = corner(-(W - ov), H / 2 - ov)
      const [x1, y1] = corner(W - ov, -(H / 2 - ov))
      view.id = book.id
      view.ready = true
      view.single = read.single
      view.left = x0
      view.top = y0
      view.width = x1 - x0
      view.height = y1 - y0
    } else if (view.id === book.id) {
      view.ready = false
    }
  })

  return <primitive object={parts.root} />
}
