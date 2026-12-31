// What the dots draw for each part of the CV. The stage is a wide, low strip, so things stand side by side. A shape
// is a function of the dot's index that returns where the dot goes, its colour and size, and (for the figures that
// turn on their own axis) a pivot.

export const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
export const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t)
export const rand = (a, b) => a + Math.random() * (b - a)

// the floor the experience towers stand on
export const FLOOR = -1.02

// ---------------------------------------------------------------- small objects drawn with dots

const jit = (v = 0.016) => rand(-v, v)
// A part is [weight, point(), filled, highlighted]: the weight decides how many dots it gets.
const seg = (a, b) => [
  Math.hypot(b[0] - a[0], b[1] - a[1], (b[2] || 0) - (a[2] || 0)),
  () => {
    const t = Math.random()
    return [a[0] + (b[0] - a[0]) * t + jit(), a[1] + (b[1] - a[1]) * t + jit(), (a[2] || 0) + ((b[2] || 0) - (a[2] || 0)) * t + jit()]
  },
]
const path = (...pts) => pts.slice(1).map((p, i) => seg(pts[i], p))
const box = (x, y, w, h, z = 0) => path([x, y, z], [x + w, y, z], [x + w, y + h, z], [x, y + h, z], [x, y, z])
const fill = (x, y, w, h, z = 0, density = 1.6) => [w * h * density * 3, () => [x + Math.random() * w, y + Math.random() * h, z + jit()], true]
const ring = (x, y, r, z = 0) => [
  2 * Math.PI * r,
  () => {
    const a = rand(0, Math.PI * 2)
    return [x + Math.cos(a) * r + jit(), y + Math.sin(a) * r + jit(), z + jit()]
  },
]
const norm = (parts) => parts.flatMap((p) => (typeof p[0] === "number" ? [p] : p))
const hi = (parts) => norm(parts).map(([w, g, f]) => [w, g, f, true])
const object = (parts) => {
  const list = norm(parts)
  const total = list.reduce((n, p) => n + p[0], 0)
  return () => {
    let r = Math.random() * total
    const part = list.find((p) => (r -= p[0]) <= 0) || list[0]
    return { p: part[1](), fill: part[2], hi: part[3] }
  }
}

// one figure for each of an edition's three areas (its `figure` in data/editions.js)
const FIGURES = {
  browser: () =>
    object([
      ...box(-1.05, -0.75, 2.1, 1.5),
      seg([-1.05, 0.42], [1.05, 0.42]),
      ...hi([ring(-0.86, 0.58, 0.05), ring(-0.69, 0.58, 0.05), ring(-0.52, 0.58, 0.05), fill(-0.8, -0.52, 0.5, 0.18, 0, 6)]),
      seg([-0.8, 0.16], [0.02, 0.16]),
      seg([-0.8, -0.04], [-0.14, -0.04]),
      seg([-0.8, -0.22], [-0.3, -0.22]),
      ...box(0.22, -0.52, 0.62, 0.72),
      fill(0.22, -0.52, 0.62, 0.72),
    ]),
  server: () => {
    const R = 0.8
    const discs = [0.52, 0.02, -0.48].flatMap((y, i) => {
      const at = (dy) => [
        2 * Math.PI * R * 0.9,
        () => {
          const a = rand(0, Math.PI * 2)
          return [Math.cos(a) * R, y + dy + jit(), Math.sin(a) * R]
        },
        false,
        i === 0 && dy > 0,
      ]
      const wall = [
        2.4,
        () => {
          const a = rand(0, Math.PI * 2)
          return [Math.cos(a) * R, y + rand(-0.17, 0.17), Math.sin(a) * R]
        },
        true,
      ]
      return [at(0.17), at(-0.17), wall]
    })
    discs.push([
      2.2,
      () => {
        const a = rand(0, Math.PI * 2)
        const r = Math.sqrt(Math.random()) * R
        return [Math.cos(a) * r, 0.69, Math.sin(a) * r]
      },
      false,
      true,
    ])
    return object(discs)
  },
  network: () => {
    const layers = [[-0.92, [0.55, 0, -0.55]], [0, [0.8, 0.27, -0.27, -0.8]], [0.92, [0.36, -0.36]]]
    const node = (x, y, last) => [
      1.5,
      () => {
        const u = rand(-1, 1)
        const a = rand(0, Math.PI * 2)
        const k = Math.sqrt(1 - u * u)
        return [x + k * Math.cos(a) * 0.13, y + u * 0.13, k * Math.sin(a) * 0.13]
      },
      false,
      last,
    ]
    const parts = layers.flatMap(([x, ys], i) => ys.map((y) => node(x, y, i === 2)))
    layers.slice(1).forEach(([x, ys], i) =>
      ys.forEach((y) =>
        layers[i][1].forEach((y0) => {
          const [len, gen] = seg([layers[i][0], y0], [x, y])
          parts.push([len * 0.42, gen, true])
        }),
      ),
    )
    return object(parts)
  },
  document: () =>
    object([
      ...box(-0.5, -0.66, 1.28, 1.66, -0.3),
      ...path([-0.78, -0.95], [0.54, -0.95], [0.54, 0.44], [0.12, 0.86], [-0.78, 0.86], [-0.78, -0.95]),
      ...hi([path([0.12, 0.86], [0.12, 0.44], [0.54, 0.44])]),
      seg([-0.56, 0.5], [-0.08, 0.5]),
      seg([-0.56, 0.24], [0.32, 0.24]),
      seg([-0.56, -0.02], [0.32, -0.02]),
      seg([-0.3, -0.28], [0.26, -0.28]),
      seg([-0.3, -0.54], [0.12, -0.54]),
      ...hi([box(-0.58, -0.35, 0.14, 0.14), box(-0.58, -0.61, 0.14, 0.14)]),
    ]),
  flow: () =>
    object([
      ring(-1.02, 0.3, 0.15),
      seg([-0.87, 0.3], [-0.66, 0.3]),
      ...box(-0.66, 0.12, 0.56, 0.36),
      fill(-0.66, 0.12, 0.56, 0.36),
      seg([-0.1, 0.3], [0.06, 0.3]),
      ...hi([path([0.06, 0.3], [0.3, 0.54], [0.54, 0.3], [0.3, 0.06], [0.06, 0.3])]),
      ...path([0.3, 0.54], [0.3, 0.76], [0.54, 0.76]),
      ...box(0.54, 0.6, 0.56, 0.32),
      ...path([0.3, 0.06], [0.3, -0.32], [0.54, -0.32]),
      ...box(0.54, -0.5, 0.56, 0.36),
      fill(0.54, -0.5, 0.56, 0.36),
      seg([0.82, -0.5], [0.82, -0.7]),
      ...hi([ring(0.82, -0.86, 0.15), ring(0.82, -0.86, 0.09)]),
    ]),
  chart: () =>
    object([
      seg([-1, -0.78], [1.05, -0.78]),
      seg([-1, -0.78], [-1, 0.9]),
      ...[[-0.8, 0.45], [-0.36, 0.72], [0.08, 1.0]].flatMap(([x, h]) => [...box(x, -0.78, 0.3, h), fill(x, -0.78, 0.3, h)]),
      ...hi([box(0.52, -0.78, 0.3, 1.42), fill(0.52, -0.78, 0.3, 1.42, 0, 3), path([-0.65, -0.12], [-0.21, 0.16], [0.23, 0.44], [0.67, 0.86])]),
    ]),
}

// ---------------------------------------------------------------- where things stand

// the three figures, side by side
export const FIGURE_SPOTS = [[-3.65, 0.18], [0, 0.18], [3.65, 0.18]]

// one tower for each job, the oldest on the left, as tall as the job was long
export function towersOf(roles, narrow) {
  const longest = Math.max(...roles.map((r) => r.months))
  const gap = narrow ? 2.5 : 3.4
  return roles.map((role, i) => ({ x: (i - (roles.length - 1) / 2) * gap, h: 0.3 + 1.3 * (role.months / longest), w: 1.2, role }))
}

// the ring the project screenshots stand on: wide enough that they never overlap
export const carouselRadius = (slides) => Math.max(3.4, (slides * 3.45) / (Math.PI * 2))

// how many rows the skill tiles stand in
export const skillRows = (narrow) => (narrow ? 4 : 2)

// ---------------------------------------------------------------- the shapes

// The dots of a word, sampled from it drawn on a canvas.
function sampleText(text, font, w, h, step = 2) {
  const c = document.createElement("canvas")
  c.width = w
  c.height = h
  const g = c.getContext("2d", { willReadFrequently: true })
  g.font = font
  g.textAlign = "center"
  g.textBaseline = "middle"
  g.fillText(text, w / 2, h / 2)
  const px = g.getImageData(0, 0, w, h).data
  const out = []
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) if (px[(y * w + x) * 4 + 3] > 140) out.push([x / w - 0.5, 0.5 - y / h])
  return out.sort(() => Math.random() - 0.5)
}

// Returns the dot function of `topic`. `N` is how many dots there are, `theme` the colours on the stage.
export function shapeOf(topic, { N, theme, data, family, narrow, slides }) {
  const accent = rgb(theme.accent)
  const bg = rgb(theme.bg)
  const fg = rgb(theme.fg)
  // the dot colour of a shape: mostly white with a share of the accent
  const dot = (share = 0.14) => (Math.random() < share ? accent : fg)
  const dust = () => ({ p: [rand(-12, 12), rand(-2, 2), rand(-4, -1.5)], c: mix(accent, bg, 0.35), s: Math.random() < 500 / N ? rand(0.018, 0.03) : 0 })

  switch (topic) {
    case "home": {
      const pts = sampleText(data.name, `800 230px ${family}`, 700, 280)
      return (i) => {
        if (i >= N * 0.84) return dust()
        const [x, y] = pts[i % pts.length]
        return { p: [x * 8.2 + rand(-0.02, 0.02), y * 3.28, rand(-0.22, 0.22)], c: dot(0.1), s: rand(0.026, 0.042) }
      }
    }

    case "about": {
      const made = data.areas.map((a) => (FIGURES[a.figure] ?? FIGURES.network)())
      const used = Math.floor(N * 0.3)
      return (i) => {
        const k = Math.floor(i / used)
        if (k >= made.length) return dust()
        const [x, y] = FIGURE_SPOTS[k]
        const d = made[k]()
        return { p: [x + d.p[0], y + d.p[1], d.p[2]], c: d.hi ? accent : dot(0.04), s: d.fill ? rand(0.018, 0.028) : rand(0.032, 0.048), pivot: [x, y, 0] }
      }
    }

    case "experience": {
      const towers = towersOf(data.roles, narrow)
      const reach = Math.abs(towers[0].x) + 1.6
      const weight = towers.reduce((n, b) => n + b.h + 0.6, 0)
      const share = []
      towers.forEach((b) => share.push(...Array(Math.round(((b.h + 0.6) / weight) * N * 0.8)).fill(b)))
      return (i) => {
        const b = share[i]
        if (!b) {
          // the floor: a time axis as a grid of dots
          const line = i % 2 === 0
          return { p: [line ? rand(-reach, reach) : (Math.round(rand(-10, 10)) / 10) * reach, FLOOR, line ? Math.round(rand(-2, 2)) * 0.45 : rand(-0.9, 0.9)], c: mix(accent, bg, 0.45), s: 0.022 }
        }
        const half = b.w / 2
        let p
        if (Math.random() < 0.34) {
          // an edge
          const axis = Math.floor(Math.random() * 3)
          const s = () => (Math.random() < 0.5 ? -1 : 1)
          p = axis === 0 ? [rand(-half, half), Math.random() < 0.5 ? 0 : b.h, s() * half] : axis === 1 ? [s() * half, rand(0, b.h), s() * half] : [s() * half, Math.random() < 0.5 ? 0 : b.h, rand(-half, half)]
        } else {
          const face = Math.random()
          p = face < 0.18 ? [rand(-half, half), b.h, rand(-half, half)] : face < 0.5 ? [rand(-half, half), rand(0, b.h), half] : face < 0.68 ? [rand(-half, half), rand(0, b.h), -half] : face < 0.84 ? [half, rand(0, b.h), rand(-half, half)] : [-half, rand(0, b.h), rand(-half, half)]
        }
        // the job held now is drawn in the accent
        const c = b.role.current ? (Math.random() < 0.85 ? accent : fg) : dot(0.12)
        return { p: [b.x + p[0], FLOOR + p[1], p[2]], c, s: rand(0.03, 0.045) }
      }
    }

    case "projects": {
      const R = carouselRadius(slides)
      return (i) => {
        if (i >= N * 0.3) return dust()
        const a = rand(0, Math.PI * 2)
        const r = R + rand(-0.12, 0.12) + (i % 5 === 0 ? 0.5 : 0)
        return { p: [Math.cos(a) * r, -1.04 + rand(-0.03, 0.03), Math.sin(a) * r - R], c: dot(0.3), s: rand(0.018, 0.03) }
      }
    }

    case "skills": {
      // three slow waves running behind the tiles
      const reach = narrow ? 4 : 7.5
      return (i) => {
        if (i > N * 0.28) return dust()
        const k = i % 3
        const x = rand(-reach, reach)
        return { p: [x, (k - 1) * 0.7 + Math.sin(x * 0.9 + k * 2) * 0.2 + rand(-0.03, 0.03), -1.4], c: mix(accent, bg, 0.45), s: 0.018 }
      }
    }

    case "education": {
      const word = sampleText(data.school, `800 190px ${family}`, 520, 220)
      const half = 1.55
      const turn = Math.PI / 4
      const board = (x, z) => [x * Math.cos(turn) - z * Math.sin(turn), x * Math.sin(turn) + z * Math.cos(turn)]
      // a graduation cap beside the school's name
      const cap = (x, y, z) => [x * 0.75 - 2.3, (y - 1.12) * 0.75, z * 0.75]
      return (i) => {
        const f = i / N
        if (f < 0.34) {
          const edge = Math.random() < 0.3
          let x = rand(-half, half)
          let z = rand(-half, half)
          if (edge) {
            if (Math.random() < 0.5) x = Math.sign(x) * half
            else z = Math.sign(z) * half
          }
          const [bx, bz] = board(x, z)
          return { p: cap(bx, 1.45 + (Math.random() < 0.5 ? 0 : 0.12), bz), c: dot(0.08), s: edge ? 0.038 : 0.028 }
        }
        if (f < 0.5) {
          const a = rand(0, Math.PI * 2)
          return { p: cap(Math.cos(a) * 1.05, rand(0.62, 1.4), Math.sin(a) * 1.05), c: dot(0.1), s: 0.028 }
        }
        if (f < 0.58) {
          // the tassel: across the board to its corner, then hanging
          const t = Math.random()
          const corner = half * Math.SQRT2 * 0.98
          const spread = t > 0.85 ? 3 : 0.4
          const p = t < 0.55 ? [(t / 0.55) * corner, 1.62, 0] : [corner + rand(-0.05, 0.05) * spread, 1.62 - ((t - 0.55) / 0.45) * 1.25, rand(-0.05, 0.05) * spread]
          return { p: cap(...p), c: accent, s: 0.038 }
        }
        if (f < 0.93) {
          const [x, y] = word[i % word.length]
          return { p: [x * 5.2 + 2.2, y * 2.2, rand(-0.12, 0.12)], c: accent, s: rand(0.026, 0.038) }
        }
        return dust()
      }
    }

    case "certificates":
      return (i) => {
        if (i >= N * 0.12) return dust()
        const a = rand(0, Math.PI * 2)
        const r = rand(3.1, 8)
        return { p: [Math.cos(a) * r, rand(-1.45, -1.3), Math.sin(a) * r * 0.3 - 1], c: dot(0.45), s: rand(0.012, 0.028) }
      }

    case "contact": {
      // an envelope
      const W = 2.7
      const H = 1.7
      const lines = [
        [[-W, H], [W, H]], [[W, H], [W, -H]], [[W, -H], [-W, -H]], [[-W, -H], [-W, H]],
        [[-W, H], [0, -0.18]], [[0, -0.18], [W, H]], [[-W, -H], [-0.72, 0.28]], [[W, -H], [0.72, 0.28]],
      ]
      return (i) => {
        const f = i / N
        if (f < 0.66) {
          const [a, b] = lines[i % lines.length]
          const t = Math.random()
          return { p: [a[0] + (b[0] - a[0]) * t + rand(-0.025, 0.025), a[1] + (b[1] - a[1]) * t + rand(-0.025, 0.025), rand(-0.05, 0.05)], c: dot(0.08), s: rand(0.035, 0.055) }
        }
        if (f < 0.86) return { p: [rand(-W, W), rand(-H, H), -0.15], c: mix(accent, bg, 0.4), s: 0.022 }
        return dust()
      }
    }

    default:
      return dust
  }
}
