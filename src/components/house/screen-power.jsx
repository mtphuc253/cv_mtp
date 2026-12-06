"use client"

import { useEffect, useMemo } from "react"
import { useFrame } from "@react-three/fiber"
import { AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Mesh, ShaderMaterial, SRGBColorSpace, Vector3 } from "three"
import { certificateCount } from "@/data/certificates"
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

// A soft glow beyond the glass's edges (nothing over the picture itself), added on top: the screen lighting up
// the bezel and what is behind it.
const haloFragment = /* glsl */ `
  uniform float uLevel;
  uniform vec3 uColor;
  uniform vec2 uInner; // the glass's half size, as a fraction of the halo's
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

// What the website looks like before its content arrives: the portfolio site of screen-sites.jsx in outline,
// laid out at the same design width, so the real page fades in over it without a jump.
const SITE_W = 1280
const BG = "#0f0f0f"
const CARD = "#1e1f20"
const TEXT = "rgba(227,227,227,0.55)"
const DIM = "rgba(196,199,197,0.3)"

function glow(ctx, cx, cy, rx, ry) {
  ctx.save()
  ctx.translate(cx, cy)
  ctx.scale(rx / ry, 1)
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, ry)
  g.addColorStop(0, "rgba(31,59,155,0.62)")
  g.addColorStop(0.5, "rgba(31,59,155,0.3)")
  g.addColorStop(1, "rgba(31,59,155,0)")
  ctx.fillStyle = g
  ctx.fillRect(-ry, -ry, ry * 2, ry * 2)
  ctx.restore()
}

function logoTile(ctx, x, y, s) {
  roundRect(ctx, x, y, s, s, s * 0.26, "#ffffff")
  ctx.fillStyle = "#3a3a3a"
  ctx.font = `700 ${Math.round(s * 0.42)}px system-ui, sans-serif`
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  ctx.fillText("MP", x + s / 2, y + s / 2 + 1)
}

const TOPIC_ROW = { experience: 1, projects: 2 } // its row in the side nav's "About Phuc" list
const TITLE_W = { experience: 196, projects: 222 } // the width of the page title

function siteTexture(topic, aspect) {
  const h = Math.round(SITE_W / aspect)
  return canvasTexture(SITE_W, h, (ctx, w) => {
    ctx.fillStyle = BG
    ctx.fillRect(0, 0, w, h)
    const side = 304
    const main = w - side
    glow(ctx, side + main * 0.52, h * 0.8, main * 0.42, h * 0.5)
    // side nav
    ctx.fillStyle = "#1f1f1f"
    ctx.fillRect(0, 0, side, h)
    logoTile(ctx, 20, 20, 32)
    roundRect(ctx, 64, 29, 116, 15, 6, TEXT)
    const row = (y, tw, active) => {
      if (active) roundRect(ctx, 20, y, 264, 44, 22, "rgba(168,199,250,0.16)")
      roundRect(ctx, 34, y + 12, 20, 20, 5, active ? "rgba(211,227,253,0.75)" : TEXT)
      roundRect(ctx, 68, y + 15, tw, 14, 6, active ? "rgba(211,227,253,0.75)" : TEXT)
    }
    roundRect(ctx, 34, 102, 84, 12, 5, DIM)
    ;[96, 118, 128, 132, 76, 92, 92].forEach((tw, i) => row(128 + i * 46, tw, i === TOPIC_ROW[topic]))
    roundRect(ctx, 34, 482, 40, 12, 5, DIM)
    ;[98, 60, 70].forEach((tw, i) => row(504 + i * 46, tw, false))
    ctx.fillStyle = "#1f1f1f"
    ctx.fillRect(0, h - 76, side, 76)
    ctx.fillStyle = "#5a5f66"
    ctx.beginPath()
    ctx.arc(44, h - 40, 20, 0, Math.PI * 2)
    ctx.fill()
    roundRect(ctx, 76, h - 52, 104, 13, 5, TEXT)
    roundRect(ctx, 76, h - 33, 150, 10, 5, DIM)
    // header, the page title and the first card
    roundRect(ctx, w - 16 - 152, 12, 152, 40, 20, "#004a77")
    const x0 = side + (main - 768) / 2 + 16
    roundRect(ctx, x0, 80, 40, 40, 12, "rgba(168,199,250,0.14)")
    roundRect(ctx, x0 + 52, 89, TITLE_W[topic], 22, 8, "rgba(255,255,255,0.6)")
    roundRect(ctx, x0, 150, 380, 15, 6, TEXT)
    const cardTop = 192
    roundRect(ctx, x0, cardTop, 736, h - cardTop + 40, 24, CARD)
    roundRect(ctx, x0 + 28, cardTop + 30, 430, 20, 8, "rgba(255,255,255,0.6)")
    roundRect(ctx, x0 + 28, cardTop + 60, 240, 15, 6, "rgba(168,199,250,0.6)")
    roundRect(ctx, x0 + 28, cardTop + 84, 170, 12, 5, DIM)
    roundRect(ctx, x0 + 28, cardTop + 112, 170, 30, 15, "#282a2c")
    for (let i = 0; i < 2; i++) {
      roundRect(ctx, x0 + 28 + i * 348, cardTop + 160, 332, 190, 14, "#282a2c")
      roundRect(ctx, x0 + 28 + i * 348, cardTop + 192, 332, 158, 0, "rgba(255,255,255,0.12)")
    }
  })
}

// The certificates app on the TV, before its pictures arrive.
function tvTexture(aspect) {
  const h = Math.round(SITE_W / aspect)
  return canvasTexture(SITE_W, h, (ctx, w) => {
    ctx.fillStyle = BG
    ctx.fillRect(0, 0, w, h)
    glow(ctx, w * 0.52, h * 0.8, w * 0.42, h * 0.5)
    logoTile(ctx, 32, 16, 32)
    roundRect(ctx, 76, 25, 116, 15, 6, TEXT)
    roundRect(ctx, 204, 22, 1, 20, 0, "rgba(255,255,255,0.15)")
    roundRect(ctx, 218, 26, 84, 13, 6, DIM)
    ;[[210, "rgba(255,255,255,0.06)"], [120, "rgba(255,255,255,0.06)"], [86, "#0056d2"]].reduce((x, [pw, c]) => {
      roundRect(ctx, x - pw, 15, pw, 34, 17, c)
      return x - pw - 8
    }, w - 32)
    // the certificate on show
    const ih = 372
    const iw = Math.round(ih * 1.293)
    const iy = 72
    roundRect(ctx, 32, iy, iw, ih, 16, "#f6f5f2")
    roundRect(ctx, 32 + iw * 0.66, iy, iw * 0.2, ih * 0.78, 0, "#e2e5ea")
    roundRect(ctx, 64, iy + 48, 150, 26, 4, "#d9dbe0")
    roundRect(ctx, 64, iy + 140, 200, 20, 6, "#cfd2d8")
    roundRect(ctx, 64, iy + 190, 240, 14, 6, "#dcdfe4")
    roundRect(ctx, 64, iy + 300, 120, 10, 5, "#dcdfe4")
    const tx = 32 + iw + 40
    roundRect(ctx, tx, iy + 92, 210, 30, 15, "rgba(168,199,250,0.14)")
    roundRect(ctx, tx, iy + 140, 520, 30, 10, "rgba(255,255,255,0.62)")
    roundRect(ctx, tx, iy + 178, 380, 30, 10, "rgba(255,255,255,0.62)")
    roundRect(ctx, tx, iy + 224, 230, 16, 6, "rgba(168,199,250,0.55)")
    for (let i = 0; i < 2; i++) {
      roundRect(ctx, tx + i * 150, iy + 262, 70, 10, 5, DIM)
      roundRect(ctx, tx + i * 150, iy + 280, 110, 14, 6, TEXT)
    }
    roundRect(ctx, tx, iy + 324, 206, 40, 20, "#004a77")
    // the programmes and their certificates
    const py = iy + ih + 20
    ;[230, 222, 255, 290].reduce((x, pw, i) => {
      roundRect(ctx, x, py, pw, 40, 20, i === 0 ? "#a8c7fa" : "rgba(255,255,255,0.06)")
      return x + pw + 8
    }, 32)
    for (let i = 0; i < 6; i++) roundRect(ctx, 84 + i * 176, py + 64, 164, 127, 12, i === 0 ? "#f6f5f2" : "rgba(246,245,242,0.55)")
  })
}

// The standby page a screen wakes to when the mochi walks up: the mark, what the screen holds, a loading track
// (the shader runs the bar along it), log lines (the shader types them in) and the hint to press E.
const STANDBY = {
  experience: { title: "Experience", lines: ["loading work history", "laying out the timeline", "ready"] },
  projects: { title: "Projects", lines: ["loading personal projects", "drawing the cards", "ready"] },
  certificates: { title: "Certificates", lines: ["loading certificates", `${certificateCount} from Coursera`, "ready"] },
}

function standbyTexture(topic, aspect) {
  const h = Math.round(SITE_W / aspect)
  const info = STANDBY[topic] ?? { title: topic, lines: ["loading", "ready"] }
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

// The halo: a rectangle 1.7 times the glass, just in front of it. The spill: on the surface under the screen, from
// the screen's foot outwards.
function glowGeometry(corners, tv) {
  const [bl, br, tr, tl] = corners.map((p) => new Vector3(...p))
  const right = br.clone().sub(bl)
  const up = tl.clone().sub(bl)
  const normal = new Vector3().crossVectors(right, up).normalize()
  const centre = bl.clone().add(br).add(tr).add(tl).multiplyScalar(0.25)
  const k = 1.7
  const halo = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) =>
    centre.clone().addScaledVector(right, (a * k) / 2).addScaledVector(up, (b * k) / 2).addScaledVector(normal, 0.003),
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
  return { halo: plane(halo, [0, 0, 1, 0, 1, 1, 0, 1]), spill: plane(spill, [0, 0, 1, 0, 1, 1, 0, 1]), inner: 1 / k }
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
  const shared = useMemo(() => ({ boot: bootTexture() }), [])
  const screens = useMemo(
    () =>
      SCREENS.map((h) => {
        const tv = h.id.startsWith("tv")
        const { geometry, aspect } = glassGeometry(h.corners)
        const page = tv ? tvTexture(aspect) : siteTexture(h.topic, aspect)
        const standby = standbyTexture(h.topic, aspect)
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
        const glow = glowGeometry(h.corners, tv)
        const halo = new Mesh(glow.halo, glowMaterial(haloFragment, { uInner: { value: [glow.inner, glow.inner] } }))
        const spill = new Mesh(glow.spill, glowMaterial(spillFragment))
        halo.renderOrder = spill.renderOrder = 2
        halo.visible = spill.visible = false
        const centre = h.pos
        return { id: h.id, tv, mesh, halo, spill, page, standby, centre, t: 0, wake: 0, hl: 0, since: 0, warm: 0 }
      }),
    [shared],
  )
  useEffect(
    () => () => {
      screens.forEach((s) => {
        for (const m of [s.mesh, s.halo, s.spill]) {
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
          <primitive object={s.halo} />
          <primitive object={s.spill} />
        </group>
      ))}
    </>
  )
}
