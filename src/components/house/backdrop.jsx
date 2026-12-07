"use client"

// What the room stands on. By day a studio sweep: a soft floor, lighter under the room and darker towards the
// edges, fading into a background of the same colour so there is no horizon. After dark it turns into a stage:
// the floor goes almost black, the lamps' colours spill out over the walls onto it (change a lamp and its spill
// follows), and a few motes of light drift round the room. A soft contact shadow keeps the room standing on it.

import { useEffect, useMemo, useRef } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, ShaderMaterial, Vector2 } from "three"
import { LAMPS, ROOM } from "./office-data"
import { lampTarget, timeOfDay } from "./house-lighting"

const CX = ROOM.x + ROOM.w / 2
const CZ = ROOM.z + ROOM.d / 2
const WALL = 0.08 // the walls stand a little outside the room's rectangle
const CEILING = 2 // lamp group lit from the whole ceiling; the others spill from where the lamp stands
const POINT_GROUPS = [0, 1, 3]
// how much of each lamp group reaches the floor outside: the ceiling lights fill the room, so they spill most
const SPILL_GAIN = [0.3, 0.2, 0.4, 0.18]

const floorVertex = /* glsl */ `
  varying vec2 vXZ;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vXZ = world.xz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`

const floorFragment = /* glsl */ `
  uniform vec3 uInner;
  uniform vec3 uOuter;
  uniform vec2 uCentre;
  uniform vec2 uHalf;
  uniform float uShadow;
  uniform vec3 uRoomSpill;
  uniform vec3 uSpill[3];
  uniform vec2 uSpillAt[3];
  varying vec2 vXZ;

  // distance from the room's footprint (0 inside it)
  float roomDist(vec2 p) {
    vec2 q = abs(p - uCentre) - uHalf;
    return length(max(q, 0.0));
  }

  void main() {
    float r = length(vXZ - uCentre);
    vec3 col = mix(uInner, uOuter, smoothstep(2.5, 26.0, r));

    float d = roomDist(vXZ);
    // contact shadow: tight and dark at the foot of the walls, wide and faint further out
    col *= 1.0 - uShadow * (0.6 * exp(-d / 0.22) + 0.4 * exp(-d / 1.5));

    // lamp light that gets out of the room: none right at the wall (it is in the wall's shadow), most a little
    // way out, gone a few metres off
    float out_ = 1.0 - exp(-d / 0.3);
    vec3 spill = uRoomSpill * out_ * exp(-d / 1.2);
    for (int i = 0; i < 3; i++) {
      vec2 o = vXZ - uSpillAt[i];
      spill += uSpill[i] * out_ * exp(-dot(o, o) / 3.0);
    }
    col += spill;

    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`

export function Backdrop({ lightingRef }) {
  const { scene } = useThree()
  const background = useMemo(() => new Color("#08070d"), [])
  const pointLamps = useMemo(
    () => POINT_GROUPS.map((g) => LAMPS.find((l) => l.group === g)).map((l) => (l ? new Vector2(l.pos[0], l.pos[2]) : new Vector2(CX, CZ))),
    [],
  )
  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: floorVertex,
        fragmentShader: floorFragment,
        uniforms: {
          uInner: { value: new Color("#1c1a2b") },
          uOuter: { value: new Color("#08070d") },
          uCentre: { value: new Vector2(CX, CZ) },
          uHalf: { value: new Vector2(ROOM.w / 2 + WALL, ROOM.d / 2 + WALL) },
          uShadow: { value: 0.5 },
          uRoomSpill: { value: new Color(0, 0, 0) },
          uSpill: { value: [new Color(0, 0, 0), new Color(0, 0, 0), new Color(0, 0, 0)] },
          uSpillAt: { value: pointLamps },
        },
      }),
    [pointLamps],
  )
  useEffect(() => () => material.dispose(), [material])

  useEffect(() => {
    scene.background = background
    return () => {
      scene.background = null
    }
  }, [scene, background])

  const tmp = useMemo(() => new Color(), [])
  useFrame((_, delta) => {
    const k = 1 - Math.exp(-delta * 4)
    const L = lightingRef.current
    const tod = timeOfDay(L.time)
    const u = material.uniforms
    u.uInner.value.lerp(tod.floorIn, k)
    u.uOuter.value.lerp(tod.floorOut, k)
    background.copy(u.uOuter.value)
    u.uShadow.value += (0.55 + 0.1 * tod.night - u.uShadow.value) * k
    // daylight drowns the lamps out; they start to show at sunset
    const level = 0.2 * tod.warm * (1 - tod.night) + tod.night
    L.lamps.forEach((lamp, i) => {
      lampTarget(lamp, tmp).multiplyScalar(level * SPILL_GAIN[i])
      if (i === CEILING) u.uRoomSpill.value.lerp(tmp, k)
      else {
        const slot = POINT_GROUPS.indexOf(i)
        if (slot >= 0) u.uSpill.value[slot].lerp(tmp, k)
      }
    })
  })

  return (
    <mesh rotation-x={-Math.PI / 2} position={[CX, -0.16, CZ]} material={material}>
      <planeGeometry args={[220, 220]} />
    </mesh>
  )
}

// ----------------------------------------------------------------------------------------------------- motes

const MOTES = 150
const MOTE_HEIGHT = 3.4

const moteVertex = /* glsl */ `
  attribute vec4 aSeed; // phase, rise speed, size, sway
  uniform float uTime;
  uniform float uSize;
  varying float vAlpha;
  void main() {
    vec3 p = position;
    float y = mod(p.y + uTime * aSeed.y, ${MOTE_HEIGHT.toFixed(1)});
    float a = aSeed.x * 6.2832;
    p.y = y;
    p.x += sin(uTime * 0.37 + a) * aSeed.w;
    p.z += cos(uTime * 0.29 + a * 1.7) * aSeed.w;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = min(aSeed.z * uSize / -mv.z, uSize * 0.2);
    float fade = smoothstep(0.0, 0.6, y) * (1.0 - smoothstep(${(MOTE_HEIGHT - 1).toFixed(1)}, ${MOTE_HEIGHT.toFixed(1)}, y));
    vAlpha = fade * (0.55 + 0.45 * sin(uTime * 1.7 + aSeed.x * 40.0));
  }
`

const moteFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uLevel;
  varying float vAlpha;
  void main() {
    float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));
    gl_FragColor = vec4(uColor * a * a * vAlpha * uLevel, 1.0);
    #include <colorspace_fragment>
  }
`

// A seeded random, so the motes stand in the same places on every visit.
function random(seed) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}

export function Motes({ lightingRef }) {
  const { gl } = useThree()
  const { geometry, material } = useMemo(() => {
    const rnd = random(7)
    const pos = new Float32Array(MOTES * 3)
    const seed = new Float32Array(MOTES * 4)
    const hw = ROOM.w / 2 + 0.35
    const hd = ROOM.d / 2 + 0.35
    for (let i = 0; i < MOTES; ) {
      const x = CX + (rnd() * 2 - 1) * 11
      const z = CZ + (rnd() * 2 - 1) * 10
      const dx = Math.max(Math.abs(x - CX) - hw, 0)
      const dz = Math.max(Math.abs(z - CZ) - hd, 0)
      const d = Math.hypot(dx, dz)
      // outside the walls, and thicker close to the room
      if (d <= 0 || rnd() > Math.exp(-d / 3.5)) continue
      pos.set([x, rnd() * MOTE_HEIGHT, z], i * 3)
      seed.set([rnd(), 0.05 + rnd() * 0.12, 0.6 + rnd() * 0.9, 0.1 + rnd() * 0.35], i * 4)
      i += 1
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute("position", new BufferAttribute(pos, 3))
    geometry.setAttribute("aSeed", new BufferAttribute(seed, 4))
    const material = new ShaderMaterial({
      vertexShader: moteVertex,
      fragmentShader: moteFragment,
      uniforms: {
        uTime: { value: 0 },
        uSize: { value: 85 },
        uColor: { value: new Color(1, 0.85, 0.7) },
        uLevel: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    })
    return { geometry, material }
  }, [])
  useEffect(
    () => () => {
      geometry.dispose()
      material.dispose()
    },
    [geometry, material],
  )

  const pointsRef = useRef(null)
  const tint = useMemo(() => ({ sum: new Color(), one: new Color(), warm: new Color(1, 0.85, 0.7) }), [])
  useFrame(({ clock }, delta) => {
    const k = 1 - Math.exp(-delta * 3)
    const L = lightingRef.current
    const tod = timeOfDay(L.time)
    const u = material.uniforms
    u.uTime.value = clock.elapsedTime
    u.uSize.value = 85 * gl.getPixelRatio()
    u.uLevel.value += (tod.night - u.uLevel.value) * k
    // a pale version of whatever the lamps add up to
    tint.sum.setRGB(0, 0, 0)
    L.lamps.forEach((lamp) => tint.sum.add(lampTarget(lamp, tint.one)))
    const peak = Math.max(tint.sum.r, tint.sum.g, tint.sum.b)
    if (peak > 0) tint.sum.multiplyScalar(1 / peak).lerp(tint.warm, 0.45)
    else tint.sum.copy(tint.warm)
    u.uColor.value.lerp(tint.sum, k)
    if (pointsRef.current) pointsRef.current.visible = u.uLevel.value > 0.01
  })

  return <points ref={pointsRef} geometry={geometry} material={material} frustumCulled={false} renderOrder={2} />
}
