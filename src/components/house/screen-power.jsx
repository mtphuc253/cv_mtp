"use client"

import { useEffect, useMemo } from "react"
import { useFrame } from "@react-three/fiber"
import { AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Mesh, MeshBasicMaterial, ShaderMaterial, SRGBColorSpace, Vector3 } from "three"
import { themeOf } from "@/components/chat/stage/themes"
import { useEdition } from "@/components/edition/edition-context"
import { HOTSPOTS } from "./office-data"
import { groundAt } from "./house-physics"

// The monitors and the TV, on the screen glass itself:
//
//   standby  the mochi walks up: the screen wakes to a standby page (the mark, what it holds, a loading bar
//            and a few log lines typing in, "Press E to open"), and glows: a soft halo round the glass and a
//            pool of its light on the desk or the sideboard. The one E would open is brighter.
//   on       E (or a click): the page arrives over the standby screen. From cold (opened from across the room)
//            the monitor boots (backlight, mark, progress bar, page from the top) and the TV does an old-set
//            power-on (a bright line opening up into the picture).
//
// Leaving plays it backwards, faster. `screenView.power` reports how far the focused screen has come (0..1), so
// the page waits for it.

const ON_SECONDS = { monitor: 1.25, tv: 1.0 }
const OFF_SPEED = 2.4 // switching off is quicker than on

const WAKE_DISTANCE = { monitor: 1.9, tv: 2.1 } // how close the mochi must come for a screen to wake
const LOG_LINES = 3

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

// Where the standby picture keeps its moving parts (uv, y up): see standbyTexture.
const BAR = { x0: 0.38, x1: 0.62, y: 0.44, h: 0.011 }
const LOG_Y = (i) => 1 - (0.62 + 0.055 * i)
const CAPTION_Y = 0.1

const fragmentShader = /* glsl */ `
  uniform sampler2D uBoot;
  uniform sampler2D uPage;
  uniform sampler2D uStandby;
  uniform float uT;
  uniform float uTV;
  uniform float uWake;
  uniform float uWarm;
  uniform float uHl;
  uniform float uTime;
  uniform float uSince;
  varying vec2 vUv;

  vec3 standby() {
    vec3 col = texture2D(uStandby, vUv).rgb;
    // the loading bar: a bright segment running along its track
    float onBar = step(${BAR.x0.toFixed(3)}, vUv.x) * step(vUv.x, ${BAR.x1.toFixed(3)}) * step(abs(vUv.y - ${BAR.y.toFixed(3)}), ${(BAR.h / 2).toFixed(4)});
    float span = ${(BAR.x1 - BAR.x0).toFixed(3)};
    float head = ${BAR.x0.toFixed(3)} + fract(uTime * 0.55) * (span + 0.08) - 0.04;
    float seg = smoothstep(0.05, 0.0, abs(vUv.x - head));
    col = mix(col, vec3(0.62, 0.78, 1.0), onBar * seg);
    // the log lines type in one after another once it wakes, then stay
    for (int i = 0; i < ${LOG_LINES}; i++) {
      float y = 1.0 - (0.62 + 0.055 * float(i));
      float band = step(abs(vUv.y - y), 0.024);
      float shown = smoothstep(0.0, 0.25, uSince - 0.5 - 0.6 * float(i));
      float typed = step(vUv.x, 0.3 + 0.5 * clamp((uSince - 0.5 - 0.6 * float(i)) / 0.45, 0.0, 1.0));
      col *= 1.0 - band * (1.0 - shown * typed);
    }
    // "Press E to open": dim until this is the screen E would open, then it breathes
    float cap = step(abs(vUv.y - ${CAPTION_Y.toFixed(3)}), 0.04);
    col *= 1.0 - cap * (1.0 - mix(0.35, 0.75 + 0.25 * sin(uTime * 4.0), uHl));
    return col * uWake * (0.8 + 0.3 * uHl);
  }

  void main() {
    vec3 page = texture2D(uPage, vUv).rgb;
    vec3 col;
    if (uWarm > 0.5) {
      // already awake: the page comes in over the standby screen, from the top
      float reveal = smoothstep(0.05, 1.0, uT);
      float edge = smoothstep(1.0 - reveal * 1.15, 1.0 - reveal * 1.15 + 0.15, vUv.y);
      col = mix(standby(), page, edge * step(0.001, reveal));
    } else if (uTV > 0.5) {
      float grow = smoothstep(0.0, 0.2, uT);    // the line stretches across
      float open = smoothstep(0.2, 0.62, uT);   // and opens up and down
      float settle = smoothstep(0.55, 1.0, uT); // the white flash settles into the picture
      float h = mix(0.008, 1.0, open);
      float dx = abs(vUv.x - 0.5) * 2.0;
      float dy = abs(vUv.y - 0.5) * 2.0;
      float inside = step(dx, grow) * step(dy, h);
      col = mix(vec3(1.0, 1.0, 0.98) * (1.4 - 0.4 * open), page, settle) * inside;
      col += vec3(0.75, 0.85, 1.0) * exp(-max(dy - h, 0.0) * 40.0) * step(dx, grow) * (1.0 - open) * 0.8;
      col *= 1.0 - 0.12 * (1.0 - settle) * step(0.5, fract(vUv.y * 160.0));
      col = max(col, standby() * (1.0 - smoothstep(0.0, 0.2, uT)));
    } else {
      float back = smoothstep(0.0, 0.28, uT);
      col = texture2D(uBoot, vUv).rgb * back;
      vec2 p = vUv;
      float bar = step(0.4, p.x) * step(p.x, 0.6) * step(0.315, p.y) * step(p.y, 0.325);
      float fill = step(p.x, 0.4 + 0.2 * smoothstep(0.18, 0.58, uT));
      col = mix(col, vec3(0.22, 0.24, 0.28), bar * back);
      col = mix(col, vec3(0.92), bar * fill * back);
      float reveal = smoothstep(0.56, 1.0, uT);
      float edge = smoothstep(1.0 - reveal * 1.15, 1.0 - reveal * 1.15 + 0.15, vUv.y);
      col = mix(col, page, edge * step(0.001, reveal));
      col = max(col, standby() * (1.0 - back));
    }
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`

// A soft glow beyond the panel's edges (nothing over the picture or its bezel: a flat screen cannot light its own
// front), added on top: the screen lighting up what is behind it.
const haloFragment = /* glsl */ `
  uniform float uLevel;
  uniform vec3 uColor;
  uniform vec2 uInner; // the panel's half size, as a fraction of the halo's
  varying vec2 vUv;
  void main() {
    vec2 p = abs(vUv - 0.5) * 2.0;
    vec2 d = max(p - uInner, 0.0) / (1.0 - uInner);
    float r = length(d);
    float outside = step(0.0001, max(p.x - uInner.x, p.y - uInner.y));
    float fall = 1.0 - smoothstep(0.0, 1.0, r);
    float a = outside * smoothstep(0.0, 0.05, r) * fall * fall;
    gl_FragColor = vec4(uColor * a * uLevel, 1.0);
  }
`

// Its light on the surface below: an elliptical pool, brightest near the screen.
const spillFragment = /* glsl */ `
  uniform float uLevel;
  uniform vec3 uColor;
  varying vec2 vUv;
  void main() {
    vec2 p = (vUv - vec2(0.5, 0.0)) * vec2(2.0, 1.0);
    float a = (1.0 - smoothstep(0.0, 1.0, length(p))) * smoothstep(0.0, 0.12, vUv.y + 0.02);
    gl_FragColor = vec4(uColor * a * a * uLevel, 1.0);
  }
`

// ------------------------------------------------------------------------------------------ the pictures

function canvasTexture(w, h, draw) {
  const c = document.createElement("canvas")
  c.width = w
  c.height = h
  draw(c.getContext("2d"), w, h)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 8
  return t
}

function roundRect(ctx, x, y, w, h, r, fill) {
  ctx.fillStyle = fill
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
  ctx.fill()
}

// Monitor waking up: near-black with a soft glow and the site's mark in the middle.
function bootTexture() {
  return canvasTexture(1280, 704, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h * 0.45, 10, w / 2, h * 0.45, w * 0.6)
    g.addColorStop(0, "#1c2029")
    g.addColorStop(1, "#08090c")
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, h)
    roundRect(ctx, w / 2 - 44, h * 0.42 - 44, 88, 88, 20, "#f5f5f7")
    ctx.fillStyle = "#111"
    ctx.font = "700 38px system-ui, sans-serif"
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"
    ctx.fillText("MP", w / 2, h * 0.42 + 2)
  })
}

function logoTile(ctx, x, y, s) {
  roundRect(ctx, x, y, s, s, s * 0.26, "#ffffff")
  ctx.fillStyle = "#3a3a3a"
  ctx.font = `700 ${Math.round(s * 0.42)}px system-ui, sans-serif`
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  ctx.fillText("MP", x + s / 2, y + s / 2 + 1)
}

// What the page on a screen looks like before its content arrives: the chat of screen-sites.jsx in outline (the bar
// on top with its topic on, the stage, the question, the answer in two columns and the ask bar), laid out at the
// same design width, so the real page fades in over it without a jump.
const SITE_W = 1280
const HEADER = 64
const COLUMN = 940 // the width the conversation keeps, in two columns (stage.module.css)
const SIDE = (SITE_W - COLUMN) / 2
const INK = "rgba(255,255,255,0.75)"
const TEXT = "rgba(255,255,255,0.42)"
const DIM = "rgba(255,255,255,0.22)"
const SHOT = "rgba(255,255,255,0.82)" // a screenshot or certificate not loaded yet

const box = (ctx, x, y, w, h, fill = TEXT) => {
  ctx.fillStyle = fill
  ctx.fillRect(x, y, w, h)
}
const lines = (ctx, x, y, w, count, step) => {
  for (let i = 0; i < count; i++) box(ctx, x, y + i * step, i === count - 1 ? w * 0.6 : w, 11)
}

// what stands on the stage, around (cx) and down to (floor)
const STAGE = {
  experience(ctx, cx, floor, { experiences }, { accent }) {
    const count = experiences.length
    for (let i = 0; i < count; i++) {
      const x = cx + (i - (count - 1) / 2) * 215
      const h = 44 + (38 * (i + 1)) / count
      box(ctx, x - 42, floor - h, 84, h, i === count - 1 ? accent : TEXT)
      box(ctx, x - 48, floor - h - 34, 96, 14, INK)
      box(ctx, x - 58, floor - h - 14, 116, 7, DIM)
    }
  },
  projects(ctx, cx, floor) {
    box(ctx, cx - 134, floor - 160, 268, 150, SHOT)
    box(ctx, cx - 250, floor - 150, 80, 132, TEXT)
    box(ctx, cx + 170, floor - 150, 170, 132, TEXT)
  },
  certificates(ctx, cx, floor) {
    for (let i = 5; i > 0; i--) box(ctx, cx + 60 + i * 30, floor - 158 + i * 3, 80, 148 - i * 6, DIM)
    box(ctx, cx - 116, floor - 172, 232, 172, SHOT)
  },
}

// the answer's two columns, from `top`: the left one at SIDE, the right one at `rx`
const RX = SIDE + 447
const ANSWER = {
  experience(ctx, top, edition, { accent }) {
    box(ctx, SIDE, top, 47, 47, "#ffffff")
    box(ctx, SIDE + 62, top + 2, 228, 20, INK)
    box(ctx, SIDE + 62, top + 32, 220, 11, DIM)
    for (let i = 0; i < 4; i++) {
      const x = SIDE + (i % 2) * 205
      const y = top + 74 + Math.floor(i / 2) * 80
      box(ctx, x, y, 68, 30, accent)
      box(ctx, x, y + 40, 96, 9, DIM)
    }
    for (let i = 0; i < Math.min(4, edition.experiences[0].images?.length ?? 0); i++) box(ctx, SIDE + i * 102, top + 226, 92, 57, SHOT)
    box(ctx, RX, top, 493, 1, DIM)
    box(ctx, RX, top + 16, 310, 14, INK)
    lines(ctx, RX, top + 50, 470, 3, 23)
    lines(ctx, RX + 18, top + 128, 452, 3, 23)
    lines(ctx, RX + 18, top + 206, 440, 4, 23)
  },
  projects(ctx, top, { projects }) {
    box(ctx, SIDE, top, Math.min(13 * projects[0].title.length, 380), 22, INK)
    box(ctx, SIDE, top + 34, 110, 10, DIM)
    lines(ctx, SIDE, top + 66, 392, 4, 25)
    box(ctx, SIDE, top + 178, 118, 12, INK)
    box(ctx, SIDE + 138, top + 178, 196, 12, INK)
    box(ctx, RX, top, 493, 1, DIM)
    box(ctx, RX, top + 16, 128, 14, INK)
    lines(ctx, RX + 18, top + 52, 452, 4, 23)
    lines(ctx, RX + 18, top + 156, 440, 3, 23)
    lines(ctx, RX + 18, top + 235, 450, 3, 23)
  },
  certificates(ctx, top, { certificates: { tracks } }, { accent }) {
    box(ctx, SIDE, top + 4, 262, 32, INK)
    box(ctx, SIDE, top + 46, 244, 10, DIM)
    tracks.slice(0, 4).forEach((t, i) => box(ctx, SIDE, top + 84 + i * 39, Math.min(8 * t.title.length, 400), 13, i ? DIM : INK))
    box(ctx, SIDE, top + 84 + 20, Math.min(8 * tracks[0].title.length, 400), 3, accent)
    box(ctx, SIDE, top + 246, 222, 12, INK)
    box(ctx, SIDE, top + 274, 340, 10, DIM)
    for (let i = 0; i < 5; i++) {
      const y = top + 26 + i * 61
      box(ctx, RX, y, 493, 1, DIM)
      box(ctx, RX, y + 14, 240 + (i % 3) * 70, 13, i ? TEXT : accent)
      box(ctx, RX, y + 38, 62, 9, DIM)
    }
  },
}

function chatTexture(topic, aspect, edition) {
  const h = Math.round(SITE_W / aspect)
  const theme = themeOf(topic)
  return canvasTexture(SITE_W, h, (ctx, w) => {
    box(ctx, 0, 0, w, h, theme.bg)

    // the bar on top: Phuc AI, the topics (this one on) and Download CV, in the editions that have one
    box(ctx, 32, 23, 82, 18, INK)
    let x = 142
    for (const t of edition.topics) {
      const tw = Math.round(7.6 * t.nav.length)
      box(ctx, x, 27, tw, 11, t.id === topic ? INK : DIM)
      if (t.id === topic) box(ctx, x, 47, tw, 3, theme.accent)
      x += tw + 26
    }
    if (edition.profile.cvUrl) box(ctx, w - 32 - 146, 13, 146, 38, "#ffffff")

    const band = Math.max(150, h * 0.25)
    STAGE[topic]?.(ctx, w / 2, HEADER + band - 8, edition, theme)

    // the conversation, cut off where the ask bar starts
    const ask = h - 24 - 56
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, HEADER + band, w, ask - 16 - HEADER - band)
    ctx.clip()
    box(ctx, SIDE, HEADER + band + 26, Math.round(7 * (edition.topicById[topic]?.question.length ?? 36)), 10, DIM)
    ANSWER[topic]?.(ctx, HEADER + band + 58, edition, theme)
    ctx.restore()

    box(ctx, SIDE, ask, COLUMN, 56, "rgba(0,0,0,0.28)")
    ctx.strokeStyle = theme.accent
    ctx.lineWidth = 2
    ctx.strokeRect(SIDE + 1, ask + 1, COLUMN - 2, 54)
    box(ctx, SIDE + 54, ask + 22, 190, 12)
    box(ctx, SIDE + COLUMN - 76, ask + 3, 73, 50, "#ffffff")
  })
}

// The standby page a screen wakes to when the mochi walks up: the mark, what the screen holds, a loading track
// (the shader runs the bar along it), log lines (the shader types them in) and the hint to press E.
const standbyInfo = (edition) => ({
  experience: { title: "Experience", lines: ["loading work history", "laying out the timeline", "ready"] },
  projects: { title: "Projects", lines: [edition.copy.projectsLoading, "placing screenshots", "ready"] },
  certificates: {
    title: "Certificates",
    lines: ["loading certificates", `${edition.certificates.certificateCount} from Coursera`, "ready"],
  },
})

function standbyTexture(topic, aspect, edition) {
  const h = Math.round(SITE_W / aspect)
  const info = standbyInfo(edition)[topic] ?? { title: topic, lines: ["loading", "ready"] }
  return canvasTexture(SITE_W, h, (ctx, w) => {
    const g = ctx.createRadialGradient(w / 2, h * 0.38, 10, w / 2, h * 0.45, w * 0.62)
    g.addColorStop(0, "#1d2a44")
    g.addColorStop(0.55, "#111827")
    g.addColorStop(1, "#07080b")
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, h)
    logoTile(ctx, w / 2 - 48, h * 0.2, 96)
    ctx.fillStyle = "#f4f6fb"
    ctx.font = "600 58px system-ui, sans-serif"
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"
    ctx.fillText(info.title, w / 2, h * 0.46)
    // loading track (the bright segment is drawn by the shader)
    roundRect(ctx, w * BAR.x0, h * (1 - BAR.y) - h * (BAR.h / 2), w * (BAR.x1 - BAR.x0), h * (BAR.h / 2) * 2, 4, "rgba(255,255,255,0.12)")
    // log lines, typed in by the shader
    ctx.font = "500 24px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
    ctx.textAlign = "left"
    info.lines.forEach((line, k) => {
      const y = h * (1 - LOG_Y(k))
      ctx.fillStyle = "rgba(168,199,250,0.9)"
      ctx.fillText("›", w * 0.3, y)
      ctx.fillStyle = k === info.lines.length - 1 ? "rgba(134,239,172,0.95)" : "rgba(226,232,240,0.82)"
      ctx.fillText(line, w * 0.3 + 30, y)
    })
    // "Press E to open"
    const cy = h * (1 - CAPTION_Y)
    ctx.font = "600 30px system-ui, sans-serif"
    ctx.textAlign = "center"
    const label = "to open"
    const tw = ctx.measureText(label).width
    const kw = 46
    const x0 = w / 2 - (kw + 14 + tw) / 2
    roundRect(ctx, x0, cy - 23, kw, 46, 10, "#fcd34d")
    ctx.fillStyle = "#1a1a1a"
    ctx.fillText("E", x0 + kw / 2, cy + 1)
    ctx.fillStyle = "#ffffff"
    ctx.textAlign = "left"
    ctx.fillText(label, x0 + kw + 14, cy + 1)
  })
}

// ---------------------------------------------------------------------------------------------- the glass

function glassGeometry(corners) {
  const [bl, br, tr, tl] = corners.map((p) => new Vector3(...p))
  const right = br.clone().sub(bl)
  const up = tl.clone().sub(bl)
  const normal = new Vector3().crossVectors(right, up).normalize().multiplyScalar(0.0025)
  const pts = [bl, br, tr, tl].map((p) => p.clone().add(normal))
  const g = new BufferGeometry()
  g.setAttribute("position", new BufferAttribute(new Float32Array(pts.flatMap((p) => [p.x, p.y, p.z])), 3))
  g.setAttribute("uv", new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2))
  g.setIndex([0, 1, 2, 0, 2, 3])
  g.computeVertexNormals()
  return { geometry: g, aspect: right.length() / up.length() }
}

const SCREENS = HOTSPOTS.filter((h) => h.kind === "screen" && h.corners)

function plane(points, uvs) {
  const g = new BufferGeometry()
  g.setAttribute("position", new BufferAttribute(new Float32Array(points.flatMap((p) => [p.x, p.y, p.z])), 3))
  g.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2))
  g.setIndex([0, 1, 2, 0, 2, 3])
  return g
}

// The panel each screen sits in: how far it reaches beyond the glass, in metres (tools/house/office.py monitor()
// and tv()).
const PANEL_MARGIN = {
  monitor: { side: 0.006, top: 0.006, bottom: 0.019 },
  tv: { side: 0.008, top: 0.008, bottom: 0.012 },
}
// The bake took each panel's front face to be hidden behind the glass and deleted it, which left the margins
// see-through. The bezel below fills them, just behind where that face was (so a re-bake that keeps the face simply
// covers it) and short of the panel's rounded edge.
const BEZEL = { colour: "#161618", depth: -0.0016, edge: 0.0025 } // colour: "mon_body" in office.py

// The glass's corners pushed out by the margins `m` and moved `depth` along the screen's normal.
function outline(corners, m, depth) {
  const [bl, br, tr, tl] = corners.map((p) => new Vector3(...p))
  const x = br.clone().sub(bl).normalize()
  const y = tl.clone().sub(bl).normalize()
  const z = new Vector3().crossVectors(x, y)
  const at = (p, dx, dy) => p.clone().addScaledVector(x, dx).addScaledVector(y, dy).addScaledVector(z, depth)
  return [at(bl, -m.side, -m.bottom), at(br, m.side, -m.bottom), at(tr, m.side, m.top), at(tl, -m.side, m.top)]
}

function bezelMesh(corners, m) {
  const short = { side: m.side - BEZEL.edge, top: m.top - BEZEL.edge, bottom: m.bottom - BEZEL.edge }
  return new Mesh(
    plane(outline(corners, short, BEZEL.depth), [0, 0, 1, 0, 1, 1, 0, 1]),
    new MeshBasicMaterial({ color: BEZEL.colour, toneMapped: false }),
  )
}

// The halo: a rectangle 1.7 times the glass, centred on the panel and just in front of it. The spill: on the surface
// under the screen, from the screen's foot outwards.
function glowGeometry(corners, panel, tv) {
  const [bl, br, tr, tl] = corners.map((p) => new Vector3(...p))
  const right = br.clone().sub(bl)
  const up = tl.clone().sub(bl)
  const normal = new Vector3().crossVectors(right, up).normalize()
  const centre = bl.clone().add(br).add(tr).add(tl).multiplyScalar(0.25)
  const middle = panel[0].clone().add(panel[2]).multiplyScalar(0.5)
  const k = 1.7
  const halo = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) =>
    middle.clone().addScaledVector(right, (a * k) / 2).addScaledVector(up, (b * k) / 2).addScaledVector(normal, 0.003),
  )
  // the surface: the highest top a little in front of the screen
  const ahead = centre.clone().addScaledVector(normal, tv ? 0.14 : 0.25)
  const surface = groundAt(ahead.x, ahead.z, centre.y).y + 0.0015
  const flat = new Vector3(normal.x, 0, normal.z).normalize()
  const side = new Vector3(right.x, 0, right.z).normalize()
  const width = right.length() * (tv ? 1.05 : 1.25)
  const depth = tv ? 0.16 : 0.42
  const foot = new Vector3(centre.x, surface, centre.z).addScaledVector(flat, tv ? 0.06 : 0.02)
  const spill = [
    foot.clone().addScaledVector(side, -width / 2),
    foot.clone().addScaledVector(side, width / 2),
    foot.clone().addScaledVector(side, width / 2).addScaledVector(flat, depth),
    foot.clone().addScaledVector(side, -width / 2).addScaledVector(flat, depth),
  ]
  const inner = [panel[0].distanceTo(panel[1]) / (right.length() * k), panel[0].distanceTo(panel[3]) / (up.length() * k)]
  return { halo: plane(halo, [0, 0, 1, 0, 1, 1, 0, 1]), spill: plane(spill, [0, 0, 1, 0, 1, 1, 0, 1]), inner }
}

const GLOW = [0.55, 0.7, 1.0]

function glowMaterial(fragmentShader, extra = {}) {
  return new ShaderMaterial({
    uniforms: { uLevel: { value: 0 }, uColor: { value: new Vector3(...GLOW) }, ...extra },
    vertexShader,
    fragmentShader,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
}

export function ScreenPower({ focusId, screenView, sim }) {
  const edition = useEdition()
  const shared = useMemo(() => ({ boot: bootTexture() }), [])
  const screens = useMemo(
    () =>
      SCREENS.map((h) => {
        const tv = h.id.startsWith("tv")
        const { geometry, aspect } = glassGeometry(h.corners)
        const page = chatTexture(h.topic, aspect, edition)
        const standby = standbyTexture(h.topic, aspect, edition)
        const material = new ShaderMaterial({
          uniforms: {
            uBoot: { value: shared.boot },
            uPage: { value: page },
            uStandby: { value: standby },
            uT: { value: 0 },
            uTV: { value: tv ? 1 : 0 },
            uWake: { value: 0 },
            uWarm: { value: 0 },
            uHl: { value: 0 },
            uTime: { value: 0 },
            uSince: { value: 0 },
          },
          vertexShader,
          fragmentShader,
          toneMapped: false,
        })
        const mesh = new Mesh(geometry, material)
        mesh.visible = false
        mesh.renderOrder = 1
        const margin = PANEL_MARGIN[tv ? "tv" : "monitor"]
        const bezel = bezelMesh(h.corners, margin)
        const glow = glowGeometry(h.corners, outline(h.corners, margin, 0), tv)
        const halo = new Mesh(glow.halo, glowMaterial(haloFragment, { uInner: { value: glow.inner } }))
        const spill = new Mesh(glow.spill, glowMaterial(spillFragment))
        halo.renderOrder = spill.renderOrder = 2
        halo.visible = spill.visible = false
        const centre = h.pos
        return { id: h.id, tv, mesh, bezel, halo, spill, page, standby, centre, t: 0, wake: 0, hl: 0, since: 0, warm: 0 }
      }),
    [shared, edition],
  )
  useEffect(
    () => () => {
      screens.forEach((s) => {
        for (const m of [s.mesh, s.bezel, s.halo, s.spill]) {
          m.geometry.dispose()
          m.material.dispose()
        }
        s.page.dispose()
        s.standby.dispose()
      })
      Object.values(shared).forEach((t) => t.dispose())
    },
    [screens, shared],
  )
  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05)
    const me = sim?.current
    // the two monitors share the desk: they wake together
    const near = (s) => me && Math.hypot(me.x - s.centre[0], me.z - s.centre[2]) < WAKE_DISTANCE[s.tv ? "tv" : "monitor"]
    const deskAwake = screens.some((s) => !s.tv && near(s))
    for (const s of screens) {
      const on = focusId === s.id
      const awake = on || (s.tv ? near(s) : deskAwake)
      const len = ON_SECONDS[s.tv ? "tv" : "monitor"]
      if (on && s.t === 0) s.warm = s.wake > 0.5 ? 1 : 0 // came in already awake: no cold boot
      s.t = on ? Math.min(1, s.t + dt / len) : Math.max(0, s.t - (dt * OFF_SPEED) / len)
      s.wake += ((awake ? 1 : 0) - s.wake) * (1 - Math.exp(-dt * (awake ? 3.5 : 2.5)))
      s.since = awake ? s.since + dt : 0
      s.hl += ((me?.target === s.id ? 1 : 0) - s.hl) * (1 - Math.exp(-dt * 6))
      const u = s.mesh.material.uniforms
      s.mesh.visible = s.t > 0 || s.wake > 0.003
      // switching off runs the same curve backwards; the TV's collapse reads best a little sharper
      u.uT.value = on || !s.tv || s.warm ? s.t : Math.pow(s.t, 0.7)
      u.uWake.value = s.wake
      u.uWarm.value = s.warm
      u.uHl.value = s.hl
      u.uTime.value = state.clock.elapsedTime
      u.uSince.value = s.since
      const level = Math.max(s.wake * (0.45 + 0.4 * s.hl), s.t * 0.6)
      s.halo.material.uniforms.uLevel.value = level * 0.55
      s.spill.material.uniforms.uLevel.value = level * 0.32
      s.halo.visible = s.spill.visible = level > 0.003
      if (on) screenView.current.power = s.t
    }
    if (!focusId) screenView.current.power = 0
  })

  return (
    <>
      {screens.map((s) => (
        <group key={s.id}>
          <primitive object={s.mesh} />
          <primitive object={s.bezel} />
          <primitive object={s.halo} />
          <primitive object={s.spill} />
        </group>
      ))}
    </>
  )
}
