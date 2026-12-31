"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { Canvas } from "@react-three/fiber"
import { useProgress } from "@react-three/drei"
import { Eye, Map as MapIcon } from "lucide-react"
import { HOTSPOT_BY_ID, LAMPS, mainHotspot } from "./office-data"
import { DEFAULT_LIGHTING, MAX_STRENGTH, withLamp } from "./house-lighting"
import { LightingPanel } from "./lighting-panel"
import { HouseOverlay } from "./house-overlay"
import { HouseUnavailable } from "./house-unavailable"
import { amberButton, Kbd, pageOwnsKey } from "./house-ui"
import HouseWorld, { FOV } from "./house-world"

// three.js needs WebGL 2 (it dropped WebGL 1 in r163): a browser that only has WebGL 1 must not get a Canvas.
function hasWebGL() {
  try {
    const gl = document.createElement("canvas").getContext("webgl2")
    // let go of the probe's context so it doesn't count against the browser's limit
    gl?.getExtension("WEBGL_lose_context")?.loseContext()
    return Boolean(gl)
  } catch {
    return false
  }
}

function LoadingVeil({ onDone }) {
  const { progress, active } = useProgress()
  const [gone, setGone] = useState(false)
  const done = !active && progress >= 100
  useEffect(() => {
    if (!done) return
    onDone()
    const t = setTimeout(() => setGone(true), 500)
    return () => clearTimeout(t)
  }, [done, onDone])
  if (gone) return null
  return (
    <div
      className={`pointer-events-none absolute inset-0 z-30 grid place-items-center bg-[#1b1b1f] text-white transition-opacity duration-500 ${done ? "opacity-0" : "opacity-100"}`}
    >
      <div className="w-56 text-center">
        <p className="text-sm text-white/80">Setting up the office…</p>
        <div className="mt-3 h-1 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full bg-amber-300 transition-[width] duration-300" style={{ width: `${Math.max(6, progress)}%` }} />
        </div>
      </div>
    </div>
  )
}

// The order the things in the room come in when you step through them while one is open (the arrows on the
// sides): the way a CV reads.
const TOUR = ["book-about", "screen-experience", "screen-projects", "book-skills", "book-education", "tv-certificates", "book-contact"].filter(
  (id) => HOTSPOT_BY_ID[id],
)
const neighbour = (id, dir) => TOUR[(TOUR.indexOf(id) + dir + TOUR.length) % TOUR.length]

const LAMP_BY_ID = Object.fromEntries(LAMPS.map((l) => [l.id, l]))

export default function HouseExperience() {
  const commandsRef = useRef(null)
  const resetRef = useRef(null)
  const lightingRef = useRef(DEFAULT_LIGHTING)
  const [lighting, setLighting] = useState(DEFAULT_LIGHTING)
  // written by the 3D side every frame, read by the page: where the focused screen / open book is on screen
  const screenView = useRef({ left: 0, top: 0, width: 0, height: 0, settled: false, power: 0 })
  const bookView = useRef({ id: null, ready: false, single: false, left: 0, top: 0, width: 0, height: 0 })
  const labelView = useRef({}) // where each label sits on screen: { [id]: { x, y, on } }
  const [webgl, setWebgl] = useState(null)
  const [ready, setReady] = useState(false) // the room has loaded: the mochi arrives
  const [target, setTarget] = useState(null) // what the mochi stands by: E opens it (or switches the lamp)
  const [focus, setFocus] = useState(null) // id of the hotspot the camera is close to
  const [view, setView] = useState("room") // "room": the dollhouse view; "first": through the mochi's eyes
  const [aiming, setAiming] = useState(false) // first person: the mouse is captured, the crosshair aims

  // The 3D side reads the lighting from a ref every frame, so moving a slider doesn't re-render the scene.
  useEffect(() => {
    lightingRef.current = lighting
  }, [lighting])

  useEffect(() => {
    setWebgl(hasWebGL())
    const onLock = () => setAiming(Boolean(document.pointerLockElement))
    document.addEventListener("pointerlockchange", onLock)
    return () => {
      document.body.style.cursor = ""
      document.removeEventListener("pointerlockchange", onLock)
    }
  }, [])

  const onReady = useCallback(() => setReady(true), [])

  // Reaching a spot (walking there, or fast travel to the hotspot) opens what it holds.
  const onArrive = useCallback((spotId) => {
    const h = mainHotspot(spotId)
    if (h) setFocus(h.id)
  }, [])

  const setLamp = useCallback((group, patch) => setLighting((l) => withLamp(l, group, patch)), [])

  // E, or the prompt: open what the mochi stands by, or switch the lamp.
  const use = useCallback(() => {
    if (!target) return
    const lamp = LAMP_BY_ID[target]
    if (lamp) setLighting((l) => withLamp(l, lamp.group, { on: !l.lamps[lamp.group].on }))
    else if (HOTSPOT_BY_ID[target]) setFocus(target)
  }, [target])

  const step = useCallback((dir) => setFocus((f) => (f ? neighbour(f, dir) : f)), [])

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || pageOwnsKey(e)) return
      // held down, only the dimmer keys repeat
      if (e.repeat && !/^(Minus|Equal|NumpadSubtract|NumpadAdd)$/.test(e.code)) return
      // a picture opened full size on a screen takes its keys first (its own Escape handler)
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return
      // while something is open, A / D and the arrows are its own (pages, sections, certificates)
      if (focus) {
        if (e.code === "Escape" || e.code === "KeyE") {
          e.preventDefault()
          setFocus(null)
        }
        return
      }
      if (e.code === "KeyV") setView((v) => (v === "first" ? "room" : "first"))
      else if (e.code === "KeyE") use()
      else if (LAMP_BY_ID[target]) {
        const { group } = LAMP_BY_ID[target]
        const delta = e.code === "Minus" || e.code === "NumpadSubtract" ? -0.25 : e.code === "Equal" || e.code === "NumpadAdd" ? 0.25 : 0
        if (delta)
          setLighting((l) => withLamp(l, group, { on: true, strength: Math.min(MAX_STRENGTH, Math.max(0.1, l.lamps[group].strength + delta)) }))
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [focus, target, use])

  if (webgl === false) return <HouseUnavailable />


  const focusHotspot = focus ? HOTSPOT_BY_ID[focus] : null
  const first = view === "first"

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#08070d]">
      {webgl && (
        <Canvas
          flat
          dpr={[1, 2]}
          camera={{ fov: FOV, near: 0.1, far: 400, position: [16, 14, -2] }}
          // a finger dragging across the room turns the view: without this the browser takes it to scroll the page
          style={{ touchAction: "none" }}
          aria-label="A 3D office with a mochi you can walk around. The screens, the TV and the books hold the portfolio."
        >
          <HouseWorld
            commandsRef={commandsRef}
            resetRef={resetRef}
            lightingRef={lightingRef}
            focusId={focus}
            view={view}
            screenView={screenView}
            bookView={bookView}
            labelView={labelView}
            onTarget={setTarget}
            onArrive={onArrive}
            onFocus={setFocus}
            onUse={use}
            ready={ready}
          />
        </Canvas>
      )}
      <HouseOverlay
        target={target}
        focus={focusHotspot}
        view={view}
        aiming={aiming}
        lighting={lighting}
        screenView={screenView}
        bookView={bookView}
        labelView={labelView}
        neighbours={focus && TOUR.includes(focus) ? { prev: HOTSPOT_BY_ID[neighbour(focus, -1)], next: HOTSPOT_BY_ID[neighbour(focus, 1)] } : null}
        onFocus={setFocus}
        onStep={step}
        onUse={use}
        onLamp={setLamp}
        onJump={() => commandsRef.current?.jump()}
        onResetView={() => resetRef.current?.()}
        onClose={() => setFocus(null)}
      />
      {!focus && (
        // a second row on phones, where the two groups would run into each other; the open lighting panel wraps below
        <div className="absolute right-3 top-14 z-20 flex flex-wrap items-start justify-end gap-2 sm:top-3">
          <button
            type="button"
            onClick={() => setView(first ? "room" : "first")}
            aria-pressed={first}
            className={amberButton}
            title={first ? "Back to the room view (V)" : "See through the mochi's eyes (V)"}
          >
            {first ? <MapIcon className="size-3.5" /> : <Eye className="size-3.5" />}
            {first ? "Room view" : "Mochi's eyes"}
            <Kbd className="hidden bg-black/15 md:inline">V</Kbd>
          </button>
          <LightingPanel lighting={lighting} onChange={setLighting} />
        </div>
      )}
      <LoadingVeil onDone={onReady} />
    </div>
  )
}
