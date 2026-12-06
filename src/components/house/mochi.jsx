"use client"

import { useEffect, useMemo, useRef } from "react"
import { useFrame } from "@react-three/fiber"
import { CanvasTexture, GreaterDepth, SphereGeometry, SRGBColorSpace } from "three"
import { ambientLevel } from "./house-lighting"
import { bakeShade } from "./shade"

// The visitor's character: a mochi. Rigid parts only (squashed ball, two eyes, two cheeks, a leaf): it hops
// when it moves, squashing on landing, and breathes and blinks when it stands still.
//
// It arrives with a little show, so you notice it: it drops in, squashes on landing, bounces up spinning round
// once, then bobs happily, while rings spread on the floor round it. It stretches as it jumps and squashes when
// it lands. Hidden behind something (under the desk), it still shows as a faint silhouette.
//
// Left standing a while it dances (the arrival's bounce and spin again). Hitting its head on something it
// bounces off, squashed, and goes dizzy: it wobbles round and stars circle its head.
//
// `motion` is a ref from the controller: { speed: 0..1 walk-cycle strength, air: height above what is under it,
// vy: vertical speed, grounded, land: 0..1 landing impulse, intro: seconds into its arrival (null: not yet, it is
// hidden; Infinity: done), dance: seconds into a dance or null, dizzy: seconds of dizziness left, bonk: 1..0
// impact, flip: 0..1 through the spin of a second jump or null, hidden: the camera is inside it (first person) }.

const R = 0.27 // body radius
const BODY_SQUASH = 0.82 // a mochi is wider than it is tall

function shadowTexture() {
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = 64
  const ctx = canvas.getContext("2d")
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30)
  g.addColorStop(0, "rgba(40,30,30,0.5)")
  g.addColorStop(1, "rgba(40,30,30,0)")
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 64, 64)
  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  return tex
}

const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2)
const seg = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)))

// Where the arrival has it at time t: height above its spot, extra squash (+ taller), spin, sway.
function arrival(t) {
  if (t < 0.5) {
    const k = t / 0.5
    return { y: 2.2 * (1 - k * k), squash: -0.12 * k, spin: 0, sway: 0 } // falling, stretched
  }
  if (t < 0.72) return { y: 0, squash: 0.3 * Math.sin(Math.PI * seg(t, 0.5, 0.72)), spin: 0, sway: 0 }
  if (t < 1.55) {
    const k = seg(t, 0.72, 1.55)
    return { y: 0.5 * Math.sin(Math.PI * k), squash: -0.08 * Math.sin(Math.PI * k), spin: Math.PI * 2 * ease(k), sway: 0 }
  }
  if (t < 1.75) return { y: 0, squash: 0.2 * Math.sin(Math.PI * seg(t, 1.55, 1.75)), spin: 0, sway: 0 }
  // two happy bobs with a sway, fading out
  const k = seg(t, 1.75, 2.6)
  return { y: 0.07 * Math.abs(Math.sin(k * Math.PI * 2)), squash: 0, spin: 0, sway: 0.22 * Math.sin(k * Math.PI * 2) * (1 - k) }
}

function starTexture() {
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = 64
  const ctx = canvas.getContext("2d")
  ctx.translate(32, 32)
  ctx.beginPath()
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 11 : 27
    const a = (i * Math.PI) / 5 - Math.PI / 2
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r)
  }
  ctx.closePath()
  ctx.fillStyle = "#ffd54a"
  ctx.strokeStyle = "#b7791f"
  ctx.lineWidth = 3
  ctx.lineJoin = "round"
  ctx.fill()
  ctx.stroke()
  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  return tex
}

const STARS = 3

function ringTexture() {
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext("2d")
  const g = ctx.createRadialGradient(64, 64, 40, 64, 64, 62)
  g.addColorStop(0, "rgba(255,236,170,0)")
  g.addColorStop(0.7, "rgba(255,236,170,0.95)")
  g.addColorStop(1, "rgba(255,236,170,0)")
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  return tex
}

export function Mochi({ motion, lightingRef }) {
  const body = useRef(null)
  const eyes = useRef([])
  const shadow = useRef(null)
  const turn = useRef(null)
  const rings = useRef([])
  const stars = useRef([])
  const clock = useRef({ t: 0, nextBlink: 2.5, blink: 0 })
  const root = useRef(null)
  const shade = useRef(1)

  const geo = useMemo(() => {
    const g = new SphereGeometry(R, 40, 28)
    g.scale(1, BODY_SQUASH, 1)
    return bakeShade(g, "#fffaf3", { ambient: 0.8, strength: 0.28 })
  }, [])
  const shadowMap = useMemo(() => shadowTexture(), [])
  const ringMap = useMemo(() => ringTexture(), [])
  const starMap = useMemo(() => starTexture(), [])
  useEffect(() => () => {
    geo.dispose()
    shadowMap.dispose()
    ringMap.dispose()
    starMap.dispose()
  }, [geo, shadowMap, ringMap, starMap])
  // Its parts draw in the transparent pass, after the silhouette: the silhouette then only lands where the room
  // hides the mochi, never over its own eyes and cheeks.
  useEffect(() => {
    root.current.traverse((o) => {
      if (!o.isMesh || o.userData.keep || o === shadow.current) return
      o.material.transparent = true
      o.renderOrder = 6
    })
  }, [])

  useFrame((_, delta) => {
    const c = clock.current
    c.t += delta
    const mo = motion.current
    const speed = mo.speed

    // Not arrived yet, or seen from inside: nothing to see.
    root.current.visible = mo.intro !== null && !mo.hidden
    if (!root.current.visible) return
    // the arrival, or a dance: the same bounce and spin, without the drop
    const show = mo.intro !== Infinity ? arrival(mo.intro) : mo.dance !== null ? arrival(0.5 + mo.dance) : { y: 0, squash: 0, spin: 0, sway: 0 }

    // Hop: |sin| gives a bounce with a short ground contact; squash lags a little behind the lift.
    const hopPhase = c.t * 10
    const lift = Math.abs(Math.sin(hopPhase)) * 0.13 * speed
    const crouch = (1 - Math.abs(Math.sin(hopPhase))) * speed
    const breathe = Math.sin(c.t * 2.2) * 0.018 * (1 - speed)
    // in the air it stretches with its speed; landing squashes it
    const stretch = mo.grounded ? 0 : Math.max(-0.1, Math.min(0.16, mo.vy * 0.035))
    const squash = mo.land * 0.28 + show.squash + mo.bonk * 0.3

    const sy = 1 - crouch * 0.12 + lift * 0.9 + breathe + stretch - squash
    const sxz = 1 + crouch * 0.07 - lift * 0.45 - breathe * 0.5 - stretch * 0.5 + squash * 0.55
    const b = body.current
    b.position.y = R * BODY_SQUASH * sy + lift + show.y
    b.scale.set(sxz, sy, sxz)
    // dizzy: it wobbles round in a circle, less and less
    const daze = Math.min(1, mo.dizzy / 0.6)
    b.rotation.x = -0.12 * speed + Math.cos(c.t * 9) * 0.17 * daze // leans into the walk
    b.rotation.z = show.sway + Math.sin(c.t * 9) * 0.17 * daze
    // the second jump: one quick turn
    turn.current.rotation.y = show.spin + (mo.flip !== null ? Math.PI * 2 * ease(Math.min(1, mo.flip)) : 0)

    // stars circling its head while it is dizzy
    stars.current.forEach((star, i) => {
      if (!star) return
      star.visible = daze > 0.02
      if (!star.visible) return
      const a = c.t * 5.5 + (i * Math.PI * 2) / STARS
      star.position.set(Math.cos(a) * 0.24, R * BODY_SQUASH * 2 + 0.1 + Math.sin(a * 2) * 0.03 + show.y, Math.sin(a) * 0.24)
      star.scale.setScalar(0.1 * (0.6 + 0.4 * daze))
      star.material.opacity = Math.min(1, daze * 1.5)
      star.material.rotation = a * 1.5
    })

    // rings spreading on the floor while it arrives
    const it = mo.intro === Infinity ? 99 : mo.intro
    rings.current.forEach((ring, i) => {
      if (!ring) return
      const k = (it - 0.5 - i * 0.45) / 1.3
      ring.visible = k > 0 && k < 1
      if (!ring.visible) return
      ring.scale.setScalar(0.5 + k * 1.9)
      ring.material.opacity = 0.9 * (1 - k)
    })

    // Blink every few seconds.
    if (c.blink > 0) c.blink -= delta
    else if (c.t > c.nextBlink) {
      c.blink = 0.12
      c.nextBlink = c.t + 2 + Math.random() * 3
    }
    // dizzy, its eyes screw up into lines
    const eyeY = c.blink > 0 ? 0.12 : 1 - 0.8 * daze
    for (const e of eyes.current) {
      if (!e) continue
      e.scale.y = eyeY
      e.scale.x = 1 + 0.35 * daze
    }

    // Unlit materials would glow at night: dim every part with the room's ambient level.
    const ambient = lightingRef ? ambientLevel(lightingRef.current) : 1
    if (Math.abs(ambient - shade.current) > 0.002) {
      shade.current += (ambient - shade.current) * Math.min(1, delta * 6)
      root.current.traverse((o) => {
        if (!o.isMesh || o === shadow.current || o.userData.keep) return
        o.userData.base ??= o.material.color.clone()
        o.material.color.copy(o.userData.base).multiplyScalar(shade.current)
      })
    }

    // the shadow stays on what is under it, smaller and fainter the higher it is
    const s = shadow.current
    const height = mo.air + lift + show.y
    const k = Math.max(0.25, 1 - height * 1.1)
    s.position.y = 0.02 - mo.air
    s.scale.set(R * 3.4 * k, R * 3.4 * k, 1)
    s.material.opacity = 0.85 * k
  })

  return (
    <group ref={root} visible={false}>
      <mesh ref={shadow} rotation-x={-Math.PI / 2} position={[0, 0.02, 0]} renderOrder={2}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={shadowMap} transparent depthWrite={false} />
      </mesh>
      {[0, 1, 2].map((i) => (
        <mesh key={i} ref={(m) => (rings.current[i] = m)} rotation-x={-Math.PI / 2} position={[0, 0.025, 0]} renderOrder={2} visible={false} userData={{ keep: true }}>
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial map={ringMap} transparent depthWrite={false} />
        </mesh>
      ))}
      {Array.from({ length: STARS }, (_, i) => (
        <sprite key={`star${i}`} ref={(m) => (stars.current[i] = m)} visible={false} renderOrder={7} userData={{ keep: true }}>
          <spriteMaterial map={starMap} transparent depthWrite={false} />
        </sprite>
      ))}
      <group ref={turn}>
      <group ref={body}>
        <mesh geometry={geo}>
          <meshBasicMaterial vertexColors />
        </mesh>
        {/* seen through whatever hides it (the desk top above it): a faint silhouette */}
        <mesh geometry={geo} renderOrder={5} userData={{ keep: true }}>
          <meshBasicMaterial color="#fff4e6" transparent opacity={0.38} depthWrite={false} depthFunc={GreaterDepth} />
        </mesh>
        {/* Face looks towards +z, the direction the controller turns it to. */}
        {[-1, 1].map((side, i) => (
          <group key={side}>
            <mesh ref={(m) => (eyes.current[i] = m)} position={[side * 0.1, 0.03, R * 0.94]} scale={[1, 1, 0.5]}>
              <sphereGeometry args={[0.032, 14, 10]} />
              <meshBasicMaterial color="#2b2024" />
            </mesh>
            <mesh position={[side * 0.17, -0.04, R * 0.86]} rotation-y={side * 0.32} scale={[1, 0.7, 0.4]}>
              <sphereGeometry args={[0.045, 14, 10]} />
              <meshBasicMaterial color="#ffb3c1" />
            </mesh>
          </group>
        ))}
        <mesh position={[0, -0.025, R * 0.97]} scale={[1, 0.5, 0.3]}>
          <sphereGeometry args={[0.018, 10, 8]} />
          <meshBasicMaterial color="#c9777f" />
        </mesh>
        {/* Little leaf on top, like the sakura leaf on a mochi. */}
        <mesh position={[0.02, R * BODY_SQUASH * 0.98, -0.02]} rotation={[0.35, 0.5, 0.3]} scale={[1, 0.28, 0.55]}>
          <sphereGeometry args={[0.09, 14, 10]} />
          <meshBasicMaterial color="#7fc08a" />
        </mesh>
      </group>
      </group>
    </group>
  )
}
