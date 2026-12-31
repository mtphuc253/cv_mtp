// The stage above the conversation: a few thousand dots that regroup into the part of the CV being read, plus the
// solid things that stand among them (screenshots, certificates, skill tiles, a paper plane). Plain three.js, built
// into `host` and driven through the object createStage() returns; stage-canvas.jsx is its React face.
import * as THREE from "three"
import { carouselRadius, FIGURE_SPOTS, FLOOR, rand, shapeOf, skillRows, towersOf } from "./shapes"
import { themeOf } from "./themes"

// how each scene is turned (yaw, pitch), and the height and width it needs in stage units: the camera backs off
// until both fit in the strip
const POSE = { home: [0, 0], about: [0, 0.1], experience: [-0.18, 0.1], projects: [0, 0.05], skills: [0, 0.05], education: [0, 0.2], certificates: [0, 0], contact: [-0.3, 0.06] }
const FIT = { home: [2.5, 7.8], about: [2.7, 10.5], experience: [3.15, 10.5], projects: [2.25, 4.4], skills: [2.3, 11.6], education: [2.3, 8.6], certificates: [2.85, 4.6], contact: [3.9, 7] }

const VERTEX = `
  attribute vec3 aFrom; attribute vec3 aTo; attribute vec3 aColFrom; attribute vec3 aColTo;
  attribute float aSizeFrom; attribute float aSizeTo; attribute float aRand; attribute vec3 aPivot; attribute float aSpin;
  uniform float uMix; uniform float uTime; uniform vec3 uMouse; uniform float uPush; uniform float uScale;
  varying vec3 vColor;
  void main() {
    float t = clamp(uMix * 1.5 - aRand * 0.5, 0.0, 1.0);
    t = t * t * (3.0 - 2.0 * t);
    vec3 p = mix(aFrom, aTo, t);
    float m = sin(t * 3.14159);
    p += vec3(sin(aRand * 40.0 + uTime), cos(aRand * 37.0 + uTime * 1.3), sin(aRand * 23.0 + uTime)) * m * 0.55;
    p += 0.012 * vec3(sin(uTime * 1.7 + aRand * 90.0), cos(uTime * 1.3 + aRand * 70.0), 0.0);
    float turn = sin(uTime * 0.7 + aPivot.x * 1.7) * 0.5 * aSpin * t;
    vec3 q = p - aPivot;
    p = aPivot + vec3(q.x * cos(turn) + q.z * sin(turn), q.y, q.z * cos(turn) - q.x * sin(turn));
    vec4 world = modelMatrix * vec4(p, 1.0);
    vec2 d = world.xy - uMouse.xy;
    float push = uPush * smoothstep(0.6, 0.0, length(d));
    world.xy += normalize(d + 0.0001) * push;
    world.z += push * 0.9;
    vec4 mv = viewMatrix * world;
    gl_Position = projectionMatrix * mv;
    gl_PointSize = mix(aSizeFrom, aSizeTo, t) * uScale / -mv.z;
    vColor = mix(aColFrom, aColTo, t);
  }`

const FRAGMENT = `
  varying vec3 vColor;
  void main() {
    if (length(gl_PointCoord - 0.5) > 0.5) discard;
    gl_FragColor = vec4(vColor, 1.0);
  }`

// `data`: what the stage draws (see stage-canvas.jsx). `family`: the font of the words made of dots. `css`: the class
// names of the canvas, the labels and the tooltip. `lite`: on a screen in the 3D office, where a room is already
// being drawn. `narrow()`: is this the phone's layout. Returns null where there is no WebGL.
export function createStage(host, { data, family, css, lite, still, narrow, onArea, onRole, onProject, onCert }) {
  const canvas = document.createElement("canvas")
  canvas.className = css.canvas
  let renderer
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" })
  } catch {
    return null
  }
  const labels = document.createElement("div")
  labels.className = css.labels
  const tip = document.createElement("div")
  tip.className = css.tip
  tip.hidden = true
  host.append(canvas, labels, tip)
  renderer.setPixelRatio(lite ? 1 : Math.min(window.devicePixelRatio, 2))

  const scene = new THREE.Scene()
  // a long lens: the strip is very wide, and a short one would stretch what stands at its ends
  const camera = new THREE.PerspectiveCamera(20, 1, 0.1, 100)
  const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
  const rig = new THREE.Group()
  const extras = new THREE.Group()
  scene.add(rig)

  // ------------------------------------------------------------------ the dots
  const N = narrow() || lite ? 8000 : 13000
  const geometry = new THREE.BufferGeometry()
  const attribute = (name, size) => {
    const a = new THREE.BufferAttribute(new Float32Array(N * size), size)
    a.setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute(name, a)
    return a
  }
  const A = {
    position: attribute("position", 3),
    from: attribute("aFrom", 3),
    to: attribute("aTo", 3),
    colFrom: attribute("aColFrom", 3),
    colTo: attribute("aColTo", 3),
    sizeFrom: attribute("aSizeFrom", 1),
    sizeTo: attribute("aSizeTo", 1),
    rand: attribute("aRand", 1),
    pivot: attribute("aPivot", 3),
    spin: attribute("aSpin", 1),
  }
  for (let i = 0; i < N; i++) {
    A.rand.array[i] = Math.random()
    A.from.array.set([rand(-9, 9), rand(-6, 6), rand(-4, 2)], i * 3)
    A.colFrom.array.set([1, 1, 1], i * 3)
  }
  const material = new THREE.ShaderMaterial({
    uniforms: { uMix: { value: 0 }, uTime: { value: 0 }, uMouse: { value: new THREE.Vector3(99, 99, 0) }, uPush: { value: 0 }, uScale: { value: 1 } },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
  })
  const points = new THREE.Points(geometry, material)
  points.frustumCulled = false
  rig.add(points, extras)

  let mixStart = 0
  // sends every dot from where it is now to its place in a new shape
  function morph(shape) {
    const t = material.uniforms.uMix.value
    for (let i = 0; i < N; i++) {
      let k = Math.min(1, Math.max(0, t * 1.5 - A.rand.array[i] * 0.5))
      k = k * k * (3 - 2 * k)
      for (let j = i * 3; j < i * 3 + 3; j++) {
        A.from.array[j] += (A.to.array[j] - A.from.array[j]) * k
        A.colFrom.array[j] += (A.colTo.array[j] - A.colFrom.array[j]) * k
      }
      A.sizeFrom.array[i] += (A.sizeTo.array[i] - A.sizeFrom.array[i]) * k
    }
    for (let i = 0; i < N; i++) {
      const s = shape(i)
      A.to.array.set(s.p, i * 3)
      A.colTo.array.set(s.c, i * 3)
      A.sizeTo.array[i] = s.s
      A.pivot.array.set(s.pivot || [0, 0, 0], i * 3)
      A.spin.array[i] = s.pivot ? 1 : 0
    }
    for (const a of Object.values(A)) a.needsUpdate = true
    material.uniforms.uMix.value = still ? 1 : 0
    mixStart = performance.now()
  }

  // ------------------------------------------------------------------ solid things among the dots
  const loader = new THREE.TextureLoader()
  let cards = [] // what can be clicked: screenshots, certificates or skill tiles
  let flyer = null
  let carousel = { group: null, at: 0 }

  const sharpen = (texture) => {
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = 8
    return texture
  }
  // a picture cut to fill a card of the given shape: from the middle if it is too wide, from the top if too tall
  const picture = (url, shape) =>
    sharpen(
      loader.load(url, (t) => {
        const own = t.image.width / t.image.height
        if (own > shape) {
          t.repeat.x = shape / own
          t.offset.x = (1 - t.repeat.x) / 2
        } else {
          t.repeat.y = own / shape
          t.offset.y = 1 - t.repeat.y
        }
      }),
    )
  const drawn = (w, h, draw) => {
    const c = document.createElement("canvas")
    c.width = w
    c.height = h
    draw(c.getContext("2d"))
    return { texture: sharpen(new THREE.CanvasTexture(c)), canvas: c }
  }
  const card = (w, h, map) => {
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide, transparent: true }))
    const frame = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.1, h + 0.1), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }))
    frame.position.z = -0.005
    face.add(frame)
    return face
  }
  const release = (object) =>
    object.traverse((o) => {
      if (!o.isSprite) o.geometry?.dispose()
      o.material?.map?.dispose()
      o.material?.dispose()
    })

  function clearExtras() {
    release(extras)
    extras.clear()
    cards = []
    wall = null
    flyer = null
    carousel = { group: null, at: 0 }
  }

  const slides = data.projects.flatMap((p, pi) => (p.images.length ? p.images.map((src, si) => ({ pi, si, src })) : [{ pi, si: 0 }]))

  function buildProjects(theme) {
    const R = carouselRadius(slides.length)
    const group = new THREE.Group()
    group.position.set(0, 0, -R)
    slides.forEach((slide, i) => {
      // a project without screenshots stands there as its name
      const map = slide.src
        ? picture(slide.src, 3.2 / 1.8)
        : drawn(640, 360, (g) => {
            g.fillStyle = theme.accent
            g.fillRect(0, 0, 640, 360)
            g.fillStyle = theme.bg
            g.font = `800 92px ${family}`
            g.textAlign = "center"
            g.textBaseline = "middle"
            g.fillText(data.projects[slide.pi].title, 320, 180, 600)
          }).texture
      const mesh = card(3.2, 1.8, map)
      const a = (i / slides.length) * Math.PI * 2
      mesh.position.set(Math.sin(a) * R, 0, Math.cos(a) * R)
      mesh.rotation.y = a
      mesh.userData = { i, pi: slide.pi, si: slide.si }
      group.add(mesh)
      cards.push(mesh)
    })
    extras.add(group)
    carousel = { group, at: 0 }
  }

  let certTrack = 0
  let certAt = 0
  function buildCertificates() {
    for (const old of cards) {
      release(old)
      extras.remove(old)
    }
    cards = data.certs[certTrack].map((src, i) => {
      const mesh = card(3.3, 2.55, picture(src, 3.3 / 2.55))
      mesh.userData = { i }
      mesh.position.set(0, -4, -2)
      extras.add(mesh)
      return mesh
    })
  }

  // the skill tiles stand in rows across the strip, spread so the rows come out about equally long
  let wall = null // the height and width the rows take
  function buildSkills() {
    const rows = skillRows(narrow())
    const gap = 0.14
    const tiles = data.skills.map((skill) => {
      let sprite
      if (skill.logo) {
        // its logo on a white disc
        const { texture, canvas: face } = drawn(160, 160, (g) => {
          g.fillStyle = "#fff"
          g.beginPath()
          g.arc(80, 80, 76, 0, Math.PI * 2)
          g.fill()
        })
        const image = new Image()
        image.onload = () => {
          const g = face.getContext("2d")
          if (skill.white) g.filter = "brightness(0)"
          g.drawImage(image, 34, 34, 92, 92)
          texture.needsUpdate = true
        }
        image.src = skill.logo
        sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture }))
        sprite.scale.set(0.62, 0.62, 1)
      } else {
        // no logo: its name on a white tag
        const probe = document.createElement("canvas").getContext("2d")
        probe.font = `700 34px ${family}`
        const w = Math.ceil(probe.measureText(skill.name).width) + 36
        const { texture } = drawn(w, 56, (g) => {
          g.fillStyle = "#fff"
          g.fillRect(0, 0, w, 56)
          g.fillStyle = "#141414"
          g.font = `700 34px ${family}`
          g.textBaseline = "middle"
          g.textAlign = "center"
          g.fillText(skill.name, w / 2, 30)
        })
        sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture }))
        sprite.scale.set(w / 200, 56 / 200, 1)
      }
      sprite.userData = { name: skill.name, group: skill.group }
      extras.add(sprite)
      cards.push(sprite)
      return sprite
    })

    const share = tiles.reduce((sum, t) => sum + t.scale.x + gap, 0) / rows
    const lines = [[]]
    let used = 0
    for (const tile of tiles) {
      const w = tile.scale.x + gap
      if (used + w / 2 > share && lines.length < rows) {
        lines.push([])
        used = 0
      }
      lines[lines.length - 1].push(tile)
      used += w
    }
    let widest = 0
    lines.forEach((line, r) => {
      const width = line.reduce((sum, t) => sum + t.scale.x + gap, -gap)
      widest = Math.max(widest, width)
      let x = -width / 2
      for (const tile of line) {
        const at = x + tile.scale.x / 2
        tile.userData.y = ((lines.length - 1) / 2 - r) * 0.74
        tile.position.set(at, tile.userData.y, -0.012 * at * at)
        x += tile.scale.x + gap
      }
    })
    wall = [lines.length * 0.74 + 0.6, widest + 0.9]
    fit()
  }

  function buildFlyer() {
    // a folded paper plane, pointing along +z
    const v = { nose: [0, 0, 0.55], left: [-0.45, 0.04, -0.35], right: [0.45, 0.04, -0.35], keel: [0, -0.18, -0.3], back: [0, 0.02, -0.28] }
    const faces = [["nose", "left", "back", 1], ["nose", "back", "right", 0.86], ["nose", "back", "keel", 0.66], ["nose", "keel", "back", 0.74]]
    flyer = new THREE.Group()
    faces.forEach(([a, b, c, shade]) => {
      const face = new THREE.BufferGeometry().setFromPoints([v[a], v[b], v[c]].map((p) => new THREE.Vector3(...p)))
      flyer.add(new THREE.Mesh(face, new THREE.MeshBasicMaterial({ color: new THREE.Color(shade, shade, shade * 0.96), side: THREE.DoubleSide })))
    })
    flyer.scale.setScalar(1.2)
    extras.add(flyer)
  }

  // ------------------------------------------------------------------ which scene is on
  let topic = "home"
  let built = null // the topic whose scene is standing
  let anchors = [] // labels pinned to points of the scene
  let timers = []
  let disposed = false
  let wasNarrow = narrow()
  const view = { yaw: 0, pitch: 0, drag: 0 }

  function pin(p, title, detail, below, onClick) {
    const el = document.createElement("button")
    el.type = "button"
    el.className = below ? `${css.tag} ${css.below}` : css.tag
    const name = document.createElement("b")
    name.textContent = title
    el.append(name)
    if (detail) {
      const line = document.createElement("span")
      line.textContent = detail
      el.append(line)
    }
    el.onclick = onClick
    labels.append(el)
    timers.push(setTimeout(() => el.classList.add(css.on), still ? 0 : 900 + anchors.length * 150))
    anchors.push({ el, p })
  }

  // asked for while the scene was still being built
  let pendingProject = null
  let pendingGroup = null

  async function show(id) {
    topic = id
    built = null
    fit()
    // words made of dots need their font first
    await document.fonts.load(`800 100px ${family}`).catch(() => {})
    if (topic !== id || disposed) return
    const theme = themeOf(id)
    clearExtras()
    timers.forEach(clearTimeout)
    timers = []
    anchors = []
    labels.textContent = ""
    tip.hidden = true
    view.drag = 0
    ;[view.yaw, view.pitch] = POSE[id]
    morph(shapeOf(id, { N, theme, data, family, narrow: narrow(), slides: slides.length }))
    built = id
    if (id === "projects") buildProjects(theme)
    if (id === "certificates") buildCertificates()
    if (id === "skills") buildSkills()
    if (id === "contact") buildFlyer()
    if (id === "about") {
      FIGURE_SPOTS.forEach(([x, y], i) => {
        if (data.areas[i]) pin([x, y - 1.1, 0], data.areas[i].title, null, true, () => onArea?.(i))
      })
    }
    if (id === "experience") {
      towersOf(data.roles, narrow()).forEach(({ x, h, role }) => {
        pin([x, FLOOR + h + 0.16, 0], narrow() ? role.label.split(" ")[0] : role.label, role.span, false, () => onRole?.(role.index))
      })
    }
    if (pendingProject !== null) focusProject(pendingProject)
    if (pendingGroup !== null) highlight(pendingGroup)
    pendingProject = null
    pendingGroup = null
  }

  // ------------------------------------------------------------------ the carousel of screenshots
  const step = () => (Math.PI * 2) / cards.length
  // turns it the short way round until card `i` faces the camera
  function focusCard(i) {
    let target = -i * step()
    while (target - carousel.at > Math.PI) target -= Math.PI * 2
    while (carousel.at - target > Math.PI) target += Math.PI * 2
    carousel.at = target
  }
  const facing = (i) => Math.abs(Math.atan2(Math.sin(carousel.at + i * step()), Math.cos(carousel.at + i * step()))) < step() / 2

  function focusProject(pi) {
    if (built !== "projects") {
      pendingProject = pi
      return
    }
    const i = slides.findIndex((s) => s.pi === pi)
    if (i >= 0) focusCard(i)
  }

  // dims the tiles of the other skill groups
  function highlight(group) {
    pendingGroup = group
    if (built !== "skills") return
    for (const tile of cards) tile.material.opacity = group === null || tile.userData.group === group ? 1 : 0.12
  }

  function setCert(track, index) {
    const changed = track !== certTrack
    certTrack = track
    certAt = index
    if (changed && built === "certificates") buildCertificates()
  }

  // ------------------------------------------------------------------ camera
  let zoom = 12
  function fit() {
    const [height, width] = (topic === "skills" && wall) || FIT[topic]
    zoom = Math.max(height, width / camera.aspect) / 2 / tan
  }
  function resize() {
    const w = host.clientWidth
    const h = host.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    fit()
    camera.position.set(0, zoom * 0.03, zoom)
    camera.lookAt(0, 0, 0)
    camera.updateProjectionMatrix()
    material.uniforms.uScale.value = (h * renderer.getPixelRatio()) / (2 * tan)
    if (narrow() !== wasNarrow) {
      wasNarrow = narrow()
      show(topic)
    }
  }
  const observer = new ResizeObserver(resize)
  observer.observe(host)

  // ------------------------------------------------------------------ pointer
  const pointer = new THREE.Vector2(9, 9)
  const ray = new THREE.Raycaster()
  const front = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0)
  const world = new THREE.Vector3()
  let drag = null

  // the box may be scaled (a screen in the 3D office), so pointer positions are taken as shares of it
  const aim = (e) => {
    const r = canvas.getBoundingClientRect()
    pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
    ray.setFromCamera(pointer, camera)
    return r
  }
  canvas.addEventListener("pointermove", (e) => {
    const r = aim(e)
    if (drag) {
      const dx = e.clientX - drag.x
      drag.moved ||= Math.abs(dx) > 4
      if (topic === "projects") carousel.at = drag.start + dx * 0.006
      else if (topic === "certificates") {
        const next = Math.max(0, Math.min(cards.length - 1, drag.start - Math.round(dx / 90)))
        if (next !== certAt) {
          certAt = next
          onCert?.(next, false)
        }
      } else view.drag = drag.start + dx * 0.008
      return
    }
    if (ray.ray.intersectPlane(front, world)) material.uniforms.uMouse.value.copy(world)
    material.uniforms.uPush.value = still ? 0 : 0.42
    const hit = topic === "skills" ? ray.intersectObjects(cards)[0] : null
    tip.hidden = !hit
    if (hit) {
      tip.textContent = hit.object.userData.name
      tip.style.translate = `${((e.clientX - r.left) / r.width) * canvas.clientWidth}px ${((e.clientY - r.top) / r.height) * canvas.clientHeight}px`
    }
  })
  canvas.addEventListener("pointerleave", () => {
    material.uniforms.uPush.value = 0
    tip.hidden = true
  })
  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId)
    canvas.classList.add(css.dragging)
    drag = { x: e.clientX, start: topic === "projects" ? carousel.at : topic === "certificates" ? certAt : view.drag, moved: false }
  })
  const drop = (e) => {
    canvas.classList.remove(css.dragging)
    const moved = drag?.moved
    drag = null
    if (moved) {
      // the carousel comes to rest on a card
      if (topic === "projects" && carousel.group) carousel.at = Math.round(carousel.at / step()) * step()
      return
    }
    if (e.type === "pointercancel") return
    aim(e)
    const hit = ray.intersectObjects(cards, false)[0]?.object
    if (!hit) return
    if (topic === "projects") {
      const { i, pi, si } = hit.userData
      const already = facing(i)
      if (!already) focusCard(i)
      onProject?.(pi, si, already)
    }
    if (topic === "certificates") {
      const { i } = hit.userData
      const already = i === certAt
      certAt = i
      onCert?.(i, already)
    }
  }
  canvas.addEventListener("pointerup", drop)
  canvas.addEventListener("pointercancel", drop)

  // ------------------------------------------------------------------ the frame
  let frameId = 0
  let last = 0
  const flight = (k) => new THREE.Vector3(Math.cos(k) * 4.6, Math.sin(k * 2) * 0.4 + 0.75, Math.sin(k) * 1.6)
  function frame(now) {
    frameId = requestAnimationFrame(frame)
    const t = now / 1000
    const dt = Math.min(0.05, t - last || 0.016)
    last = t
    const u = material.uniforms
    if (u.uMix.value < 1) u.uMix.value = Math.min(1, (now - mixStart) / 1700)
    u.uTime.value = still ? 0 : t
    const ease = 1 - Math.pow(0.002, dt)
    const sway = still ? 0 : Math.sin(t * 0.45) * (topic === "about" || topic === "home" ? 0.09 : 0.06)
    const yaw = view.yaw + view.drag + (topic === "projects" || topic === "certificates" ? 0 : sway)
    rig.rotation.y += (yaw - rig.rotation.y) * ease
    rig.rotation.x += (view.pitch - rig.rotation.x) * ease
    camera.position.z += (zoom - camera.position.z) * ease
    camera.position.y = camera.position.z * 0.03
    camera.lookAt(0, 0, 0)
    if (built === "projects" && carousel.group) {
      if (!drag && !still) carousel.at -= dt * 0.04
      carousel.group.rotation.y += (carousel.at - carousel.group.rotation.y) * ease
    }
    if (built === "certificates") {
      // the certificate on show comes forward, the others fan out to its sides
      cards.forEach((m, i) => {
        const d = i - certAt
        const goal = d === 0 ? [0, 0, 0.7, 0] : [Math.sign(d) * (2.3 + (Math.abs(d) - 1) * 0.6), 0, -0.6 - Math.abs(d) * 0.32, -Math.sign(d) * 0.75]
        m.position.x += (goal[0] - m.position.x) * ease
        m.position.y += (goal[1] - m.position.y) * ease
        m.position.z += (goal[2] - m.position.z) * ease
        m.rotation.y += (goal[3] - m.rotation.y) * ease
      })
    }
    if (built === "skills" && !still) {
      cards.forEach((tile, i) => (tile.position.y = tile.userData.y + Math.sin(t * 1.3 + i * 0.7) * 0.035))
    }
    if (flyer) {
      const a = still ? 0.9 : t * 0.7
      flyer.position.copy(flight(a))
      flyer.lookAt(rig.localToWorld(flight(a + 0.05)))
      flyer.rotateZ(Math.sin(a) * 0.4)
    }
    renderer.render(scene, camera)
    const w = host.clientWidth
    const h = host.clientHeight
    for (const { el, p } of anchors) {
      world.set(...p)
      rig.localToWorld(world).project(camera)
      const half = el.offsetWidth / 2 + 6
      const x = Math.min(w - half, Math.max(half, ((world.x + 1) / 2) * w))
      el.style.translate = `${x}px ${((1 - world.y) / 2) * h}px`
    }
  }

  resize()
  frameId = requestAnimationFrame(frame)

  return {
    show,
    setCert,
    focusProject,
    highlight,
    dispose() {
      disposed = true
      cancelAnimationFrame(frameId)
      observer.disconnect()
      timers.forEach(clearTimeout)
      clearExtras()
      geometry.dispose()
      material.dispose()
      renderer.dispose()
      // hand the context back at once: screens in the 3D office open and close many times
      renderer.forceContextLoss()
      canvas.remove()
      labels.remove()
      tip.remove()
    },
  }
}
