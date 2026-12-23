"use client"

import { useEffect, useMemo } from "react"
import { useFrame } from "@react-three/fiber"
import { AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Mesh, ShaderMaterial, SRGBColorSpace, Vector3 } from "three"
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

// What the chat on a screen looks like before its content arrives: the chat of screen-sites.jsx in outline (the
// sidebar with its topic open, the question, the start of the answer and the message box), laid out at the same
// design width, so the real page fades in over it without a jump.
const SITE_W = 1280
const BG = "#0f0f0f"
const SIDEBAR = "#1f1f1f"
const CARD = "#1e1f20"
const SECONDARY = "#282a2c"
const TEXT = "rgba(227,227,227,0.55)"
const DIM = "rgba(196,199,197,0.3)"
const BRIGHT = "rgba(255,255,255,0.6)"
const BLUE = "rgba(168,199,250,0.6)"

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

const TOPIC_ROW = { experience: 1, projects: 2, certificates: 5 } // its row in the sidebar's "About Phuc" list
const QUESTION_W = { experience: 340, projects: 310, certificates: 330 } // the visitor's question bubble

// A bullet: the chevron and a line of text.
function bulletLine(ctx, x, y, w) {
  roundRect(ctx, x, y + 3, 10, 10, 3, "rgba(168,199,250,0.55)")
  roundRect(ctx, x + 22, y, w - 22, 14, 6, TEXT)
}

// The start of each answer's card, inside its padding: from (x, y), `w` wide.
const CARD_BODY = {
  experience(ctx, x, y, w) {
    roundRect(ctx, x, y, 200, 20, 8, BRIGHT)
    roundRect(ctx, x, y + 32, 270, 15, 6, BLUE)
    roundRect(ctx, x, y + 56, 170, 12, 5, DIM)
    roundRect(ctx, x + w - 180, y, 180, 30, 15, SECONDARY)
    const sw = (w - 16) / 2
    for (let i = 0; i < 2; i++) {
      const sx = x + i * (sw + 16)
      roundRect(ctx, sx, y + 90, sw, 30, [12, 12, 0, 0], "#2a2b2d")
      roundRect(ctx, sx, y + 120, sw, Math.round((sw * 700) / 1440), [0, 0, 12, 12], "rgba(255,255,255,0.12)")
    }
  },
  projects(ctx, x, y, w) {
    roundRect(ctx, x, y, 130, 11, 5, BLUE)
    roundRect(ctx, x, y + 26, 150, 20, 8, BRIGHT)
    roundRect(ctx, x, y + 56, 420, 13, 5, TEXT)
    for (let i = 0; i < 2; i++) roundRect(ctx, x, y + 92 + i * 28, i ? w * 0.6 : w, 14, 6, BRIGHT)
    for (let i = 0; i < 6; i++) bulletLine(ctx, x, y + 164 + i * 28, i % 2 ? w * 0.72 : w)
  },
  certificates(ctx, x, y, w) {
    ;[214, 112, 86].reduce((cx, pw, i) => {
      roundRect(ctx, cx, y, pw, 32, 16, i === 2 ? "#0056d2" : SECONDARY)
      return cx + pw + 8
    }, x)
    // the certificate on show, then what it is
    const iw = Math.round(w * 0.54)
    const ih = Math.round(iw / 1.293)
    const iy = y + 52
    roundRect(ctx, x, iy, iw, ih, 16, "#f6f5f2")
    roundRect(ctx, x + iw * 0.66, iy, iw * 0.2, ih * 0.78, 0, "#e2e5ea")
    roundRect(ctx, x + 22, iy + 34, 96, 18, 4, "#d9dbe0")
    roundRect(ctx, x + 22, iy + 96, 140, 14, 6, "#cfd2d8")
    roundRect(ctx, x + 22, iy + 128, 170, 10, 5, "#dcdfe4")
    roundRect(ctx, x + 22, iy + ih - 50, 90, 8, 4, "#dcdfe4")
    const tx = x + iw + 28
    const tw = w - iw - 28
    const ty = iy + ih / 2 - 124
    roundRect(ctx, tx, ty, 186, 30, 15, "rgba(168,199,250,0.14)")
    roundRect(ctx, tx, ty + 44, tw, 20, 8, BRIGHT)
    roundRect(ctx, tx, ty + 72, tw * 0.62, 20, 8, BRIGHT)
    roundRect(ctx, tx, ty + 104, 190, 14, 6, BLUE)
    for (let i = 0; i < 2; i++) {
      roundRect(ctx, tx + i * 120, ty + 140, 70, 9, 4, DIM)
      roundRect(ctx, tx + i * 120, ty + 158, 96, 13, 6, TEXT)
    }
    roundRect(ctx, tx, ty + 204, 196, 40, 20, "#004a77")
    // the tracks (they wrap onto a second line), then the track's certificates between round arrows
    let tx2 = x
    let ry = iy + ih + 24
    ;[208, 188, 214, 250].forEach((pw, i) => {
      if (tx2 + pw > x + w) {
        tx2 = x
        ry += 44
      }
      roundRect(ctx, tx2, ry, pw, 36, 18, i === 0 ? "#a8c7fa" : SECONDARY)
      tx2 += pw + 8
    })
    for (const cx of [x + 18, x + w - 18]) {
      ctx.fillStyle = SECONDARY
      ctx.beginPath()
      ctx.arc(cx, ry + 100, 18, 0, Math.PI * 2)
      ctx.fill()
    }
    for (let i = 0; i < 4; i++) roundRect(ctx, x + 48 + i * 134, ry + 52, 124, 96, 8, i === 0 ? "#f6f5f2" : "rgba(246,245,242,0.55)")
  },
}

function chatTexture(topic, aspect) {
  const h = Math.round(SITE_W / aspect)
  return canvasTexture(SITE_W, h, (ctx, w) => {
    ctx.fillStyle = BG
    ctx.fillRect(0, 0, w, h)
    const side = 304
    const main = w - side
    glow(ctx, side + main * 0.52, h * 0.8, main * 0.42, h * 0.5)

    // the sidebar: Phuc AI, New chat, the topics (this one open), the links, and the profile at the foot
    ctx.fillStyle = SIDEBAR
    ctx.fillRect(0, 0, side, h)
    logoTile(ctx, 20, 20, 32)
    roundRect(ctx, 64, 29, 72, 15, 6, TEXT)
    roundRect(ctx, 260, 28, 16, 16, 4, DIM)
    const row = (y, tw, active) => {
      if (active) roundRect(ctx, 20, y, 264, 44, 22, "rgba(168,199,250,0.16)")
      roundRect(ctx, 34, y + 12, 20, 20, 5, active ? "rgba(211,227,253,0.75)" : TEXT)
      roundRect(ctx, 68, y + 15, tw, 14, 6, active ? "rgba(211,227,253,0.75)" : TEXT)
    }
    row(72, 72, false)
    roundRect(ctx, 34, 146, 84, 12, 5, DIM)
    ;[96, 118, 128, 132, 76, 92, 92].forEach((tw, i) => row(172 + i * 46, tw, i === TOPIC_ROW[topic]))
    roundRect(ctx, 34, 514, 40, 12, 5, DIM)
    ;[98, 60, 70].forEach((tw, i) => row(540 + i * 46, tw, false))
    ctx.fillStyle = SIDEBAR
    ctx.fillRect(0, h - 76, side, 76)
    ctx.fillStyle = "#5a5f66"
    ctx.beginPath()
    ctx.arc(44, h - 40, 20, 0, Math.PI * 2)
    ctx.fill()
    roundRect(ctx, 76, h - 52, 104, 13, 5, TEXT)
    roundRect(ctx, 76, h - 33, 150, 10, 5, DIM)

    // the header's Download CV
    roundRect(ctx, w - 16 - 152, 12, 152, 40, 20, "#004a77")

    // the conversation, cut off where the message box starts
    const x0 = side + (main - 768) / 2 + 16
    const bottom = h - 104
    ctx.save()
    ctx.beginPath()
    ctx.rect(side, 64, main, bottom - 64)
    ctx.clip()
    const qw = QUESTION_W[topic] ?? 320
    roundRect(ctx, x0 + 736 - qw, 80, qw, 56, 28, CARD)
    roundRect(ctx, x0 + 736 - qw + 24, 101, qw - 48, 14, 6, "rgba(227,227,227,0.7)")
    logoTile(ctx, x0, 170, 32)
    roundRect(ctx, x0 + 48, 177, 440, 15, 6, "rgba(227,227,227,0.7)")
    const cardX = x0 + 48
    const cardW = 688
    roundRect(ctx, cardX, 216, cardW, h, 24, CARD)
    CARD_BODY[topic]?.(ctx, cardX + 28, 244, cardW - 56)
    ctx.restore()

    // the message box and the line under it
    roundRect(ctx, x0, h - 100, 736, 60, 30, CARD)
    roundRect(ctx, x0 + 24, h - 77, 110, 14, 6, DIM)
    roundRect(ctx, x0 + 216, h - 24, 304, 10, 5, DIM)
  })
}

// The standby page a screen wakes to when the mochi walks up: the mark, what the screen holds, a loading track
// (the shader runs the bar along it), log lines (the shader types them in) and the hint to press E.
const standbyInfo = (edition) => ({
  experience: { title: "Experience", lines: ["loading work history", "laying out the timeline", "ready"] },
  projects: { title: "Projects", lines: [edition.copy.projectsLoading, "drawing the cards", "ready"] },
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
  const edition = useEdition()
  const shared = useMemo(() => ({ boot: bootTexture() }), [])
  const screens = useMemo(
    () =>
      SCREENS.map((h) => {
        const tv = h.id.startsWith("tv")
        const { geometry, aspect } = glassGeometry(h.corners)
        const page = chatTexture(h.topic, aspect)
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
        const glow = glowGeometry(h.corners, tv)
        const halo = new Mesh(glow.halo, glowMaterial(haloFragment, { uInner: { value: [glow.inner, glow.inner] } }))
        const spill = new Mesh(glow.spill, glowMaterial(spillFragment))
        halo.renderOrder = spill.renderOrder = 2
        halo.visible = spill.visible = false
        const centre = h.pos
        return { id: h.id, tv, mesh, halo, spill, page, standby, centre, t: 0, wake: 0, hl: 0, since: 0, warm: 0 }
      }),
    [shared, edition],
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
