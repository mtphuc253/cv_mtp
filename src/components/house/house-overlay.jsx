"use client"

import Link from "next/link"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { ArrowLeft, ArrowUp, ChevronLeft, ChevronRight, Minus, Plus, Power, RotateCcw, X } from "lucide-react"
import { HOTSPOT_BY_ID, HOTSPOTS, LAMPS } from "./office-data"
import { useEdition } from "@/components/edition/edition-context"
import { MAX_STRENGTH } from "./house-lighting"
import { SCREEN_SITES } from "./screen-sites"
import { PaperBook } from "./paper-book"
import { amberButton, Kbd } from "./house-ui"

const DESIGN_WIDTH = 1280 // the sites are laid out at a desktop width, then scaled onto the screen

const LAMP_BY_ID = Object.fromEntries(LAMPS.map((l) => [l.id, l]))

// Every frame, move each element to where the 3D side projected its point (`labelView`, by id) and hide it
// when that point is off screen. Plain DOM rather than drei's Html, so nothing mounts or unmounts React roots
// while the scene renders.
function useTracked(labelView, refs, ids, extra) {
  useEffect(() => {
    let raf
    const tick = () => {
      const view = labelView.current
      for (const id of ids) {
        const el = refs.current[id]
        if (!el) continue
        const p = view[id]
        const on = Boolean(p?.on) && (!extra || extra(id, p, el))
        el.style.visibility = on ? "visible" : "hidden"
        if (on) el.style.transform = `translate3d(${p.x}px, ${p.y}px, 0) translate(-50%, -100%)`
      }
      raf = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(raf)
  }, [labelView, refs, ids, extra])
}

// How far to move something `w` wide, centred on `x`, to keep it on a narrow screen. What it stands on stays put.
const nudge = (x, w) => {
  const inset = Math.max(0, w / 2 + 4 - x) + Math.min(0, window.innerWidth - 4 - w / 2 - x)
  return Math.max(1 - w / 2, Math.min(w / 2 - 1, inset))
}

// The point a label stands on: a thin stem and a dot. The stem grows by `--lift` when the label has to stand
// higher to keep clear of another one, and starts 10px under the label, so it still meets the round end of a
// label that was pushed in from the edge of the screen.
function Stem({ active }) {
  return (
    <>
      <span className={`-mt-2.5 h-[calc(1.25rem+var(--lift,0px))] w-px ${active ? "bg-amber-300" : "bg-white/70"}`} />
      <span className={`size-1.5 rounded-full bg-amber-300 ${active ? "shadow-[0_0_0_4px_rgba(252,211,77,0.5)]" : "shadow-[0_0_0_3px_rgba(252,211,77,0.3)]"}`} />
    </>
  )
}

// ------------------------------------------------------------------------------------------- the screen site

// The website on the screen the camera is facing. The camera looks at it square on, so the screen projects to an
// axis-aligned rectangle (`screenView`, from the camera rig) and a scaled page lines up with the glass exactly.
// It appears once the screen has finished switching on (screen-power.jsx). On a narrow phone the screen would
// be too small to read, so the page then fills the viewport.
function ScreenSite({ hotspot, screenView }) {
  const box = useRef(null)
  const inner = useRef(null)
  const [shown, setShown] = useState(false)
  const Site = SCREEN_SITES[hotspot.topic]

  useEffect(() => {
    let raf
    let was = false
    const tick = () => {
      const v = screenView.current
      const b = box.current
      const i = inner.current
      const ok = v.settled && v.power >= 0.999 && v.width > 40
      if (ok !== was) {
        was = ok
        setShown(ok)
      }
      if (b && i && v.width > 0) {
        const phone = window.innerWidth < 640
        // on a phone the page fills the screen below the "Back to the room" button
        const rect = phone ? { left: 0, top: 58, width: window.innerWidth, height: window.innerHeight - 58 } : v
        const design = phone ? window.innerWidth : DESIGN_WIDTH
        const scale = rect.width / design
        b.style.left = `${rect.left}px`
        b.style.top = `${rect.top}px`
        b.style.width = `${rect.width}px`
        b.style.height = `${rect.height}px`
        b.style.borderRadius = phone ? "16px 16px 0 0" : `${Math.max(2, 4 * scale)}px`
        i.style.width = `${design}px`
        i.style.height = `${rect.height / scale}px`
        i.style.transform = `scale(${scale})`
      }
      raf = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(raf)
  }, [screenView])

  return (
    <div
      ref={box}
      aria-label={hotspot.label}
      className={`absolute overflow-hidden bg-black transition-opacity duration-300 ${shown ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"}`}
    >
      <div ref={inner} className="@container origin-top-left">
        {Site && <Site />}
      </div>
    </div>
  )
}

// ----------------------------------------------------------------------------------------------- the labels

// A small amber label over each screen and book. The one the mochi stands by grows a little, glows and shows
// the E that opens it. Labels never cover each other: one that would is lifted above the other on a longer
// stem (the one in reach stays put, then the lower ones on screen first).
function HotspotLabels({ labelView, target, onFocus }) {
  const { topicById } = useEdition()
  const refs = useRef({})
  const pills = useRef({})
  const lift = useRef({})
  const targetRef = useRef(target)
  useEffect(() => {
    targetRef.current = target
  }, [target])

  useEffect(() => {
    let raf
    const tick = () => {
      const view = labelView.current
      const shown = []
      for (const h of HOTSPOTS) {
        const el = refs.current[h.id]
        const p = view[h.id]
        if (!el) continue
        const on = Boolean(p?.on)
        el.style.visibility = on ? "visible" : "hidden"
        if (on) shown.push({ id: h.id, p, el, pill: pills.current[h.id] })
      }
      shown.sort((a, b) => (a.id === targetRef.current ? -1 : b.id === targetRef.current ? 1 : b.p.y - a.p.y))
      const placed = []
      for (const it of shown) {
        const w = (it.pill?.offsetWidth ?? 100) * (it.id === targetRef.current ? 1.1 : 1)
        const h = (it.pill?.offsetHeight ?? 28) * (it.id === targetRef.current ? 1.1 : 1)
        const shift = nudge(it.p.x, w)
        if (it.pill) it.pill.style.translate = shift ? `${shift.toFixed(1)}px 0` : ""
        const left = it.p.x + shift - w / 2
        const base = it.p.y - 16 - h // the pill's top with the short stem
        let want = 0
        for (let k = 0; k < placed.length + 1; k++) {
          const top = base - want
          const hit = placed.find((r) => left < r.left + r.w + 6 && left + w + 6 > r.left && top < r.top + r.h + 4 && top + h + 4 > r.top)
          if (!hit) break
          want = base - (hit.top - h - 6)
        }
        placed.push({ left, top: base - want, w, h })
        // ease towards it, so labels slide rather than jump as the view turns
        const cur = (lift.current[it.id] ??= want)
        const next = cur + (want - cur) * 0.25
        lift.current[it.id] = next
        it.el.style.setProperty("--lift", `${next.toFixed(1)}px`)
        it.top = base - next
        it.el.style.transform = `translate3d(${it.p.x}px, ${it.p.y}px, 0) translate(-50%, -100%)`
      }
      // Stems hang downwards, so a label goes behind every one below it: no stem then crosses another's text.
      shown
        .sort((a, b) => a.top - b.top)
        .forEach((it, i) => {
          it.el.style.zIndex = it.id === targetRef.current ? "60" : String(i + 1)
        })
      raf = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(raf)
  }, [labelView])

  return HOTSPOTS.map((h) => {
    const Icon = topicById[h.topic]?.icon
    const active = target === h.id
    return (
      <button
        key={h.id}
        ref={(el) => {
          refs.current[h.id] = el
        }}
        type="button"
        onClick={() => onFocus(h.id)}
        style={{ visibility: "hidden" }}
        aria-label={`Open ${h.label}`}
        className="group pointer-events-auto absolute left-0 top-0 flex animate-[fadeIn_.4s_ease-out] flex-col items-center will-change-transform"
      >
        <span
          ref={(el) => {
            pills.current[h.id] = el
          }}
          className={`relative z-[1] inline-flex origin-bottom items-center gap-1.5 whitespace-nowrap rounded-full bg-amber-300 py-1 pl-1 text-[12px] font-semibold text-zinc-950 shadow-lg transition-all duration-200 group-hover:scale-105 group-hover:bg-amber-200 ${
            active ? "scale-110 pr-3 md:pr-1 ring-2 ring-white shadow-[0_0_16px_rgba(252,211,77,0.85)]" : "pr-3 ring-1 ring-black/10"
          }`}
        >
          <span className="grid size-5 place-items-center rounded-full bg-zinc-950 text-amber-300">{Icon ? <Icon className="size-3" /> : null}</span>
          {h.label}
          {active && <Kbd className="hidden bg-zinc-950 text-amber-200 md:inline">E</Kbd>}
        </span>
        <Stem active={active} />
      </button>
    )
  })
}

// ------------------------------------------------------------------------------------------ the lamp toolbar

// Next to the lamp the mochi stands by: its switch and dimmer (E switches it, - and + dim it).
function LampToolbar({ labelView, lamp, state, onLamp }) {
  const refs = useRef({})
  const ids = useMemo(() => [lamp.id], [lamp.id])
  const keepOnScreen = useCallback((id, p, el) => {
    const bar = el.firstElementChild
    bar.style.translate = `${nudge(p.x, bar.offsetWidth).toFixed(1)}px 0`
    return true
  }, [])
  useTracked(labelView, refs, ids, keepOnScreen)
  const set = (strength) => onLamp(lamp.group, { strength: Math.min(MAX_STRENGTH, Math.max(0.1, strength)), on: true })
  const small = "grid size-6 place-items-center rounded-full bg-black/10 transition hover:bg-black/20 disabled:opacity-30"

  return (
    <div
      ref={(el) => {
        refs.current[lamp.id] = el
      }}
      style={{ visibility: "hidden" }}
      className="absolute left-0 top-0 z-[70] flex flex-col items-center will-change-transform"
    >
      <div className="pointer-events-auto relative z-[1] flex animate-[fadeUp_.25s_ease-out] items-center gap-1.5 rounded-full bg-amber-300 py-1 pl-1 pr-2.5 text-[12px] font-semibold text-zinc-950 shadow-lg ring-1 ring-black/10">
        <button
          type="button"
          onClick={() => onLamp(lamp.group, { on: !state.on })}
          aria-pressed={state.on}
          aria-label={`${state.on ? "Turn off" : "Turn on"} the ${lamp.label.toLowerCase()}`}
          className={`grid size-6 place-items-center rounded-full transition ${state.on ? "bg-zinc-950 text-amber-300" : "bg-black/15 text-zinc-950/70 hover:bg-black/25"}`}
        >
          <Power className="size-3.5" />
        </button>
        <span className="whitespace-nowrap">{lamp.label}</span>
        <button type="button" onClick={() => set(state.strength - 0.25)} disabled={!state.on} aria-label="Dimmer" className={small}>
          <Minus className="size-3" />
        </button>
        <input
          type="range"
          min={0.1}
          max={MAX_STRENGTH}
          step={0.05}
          value={state.strength}
          onChange={(e) => set(Number(e.target.value))}
          aria-label={`${lamp.label} brightness`}
          className="w-20 accent-zinc-900"
        />
        <button type="button" onClick={() => set(state.strength + 0.25)} aria-label="Brighter" className={small}>
          <Plus className="size-3" />
        </button>
        <span className="w-8 text-right tabular-nums text-zinc-950/70">{state.on ? `${Math.round(state.strength * 100)}%` : "Off"}</span>
      </div>
      <Stem active />
    </div>
  )
}

// -------------------------------------------------------------------------------------------- mochi's bubble

const MOCHI_ID = ["mochi"]

// What the mochi says over its head: hello as it arrives, a line now and then when it dances.
function MochiBubble({ labelView }) {
  const refs = useRef({})
  const text = useRef(null)
  const show = useCallback((id, p, el) => {
    const on = Boolean(p.hello)
    if (on && text.current) text.current.textContent = p.say ?? "Hi, I'm Mochi!"
    el.dataset.on = on ? "true" : "false"
    return true
  }, [])
  useTracked(labelView, refs, MOCHI_ID, show)
  return (
    <div
      ref={(el) => {
        refs.current.mochi = el
      }}
      style={{ visibility: "hidden" }}
      data-on="false"
      className="group/b absolute left-0 top-0 will-change-transform"
    >
      <div className="relative origin-bottom scale-50 rounded-full bg-white px-3 py-1 text-[12px] font-semibold whitespace-nowrap text-zinc-900 opacity-0 shadow-[0_10px_30px_-8px_rgba(0,0,0,0.5)] transition-all duration-300 group-data-[on=true]/b:scale-100 group-data-[on=true]/b:opacity-100">
        <span ref={text}>Hi, I&apos;m Mochi!</span>
        <span className="absolute left-1/2 top-full h-0 w-0 -translate-x-1/2 border-x-[6px] border-t-[6px] border-x-transparent border-t-white" />
      </div>
    </div>
  )
}

// ------------------------------------------------------------------------------------------------ the guide

// How to play: the keys as keys, the mouse in words, spaced apart.
const GUIDE = {
  first: [
    ["WASD", "move"],
    [null, "Mouse to look, aim with the centre"],
    ["E", "or click to use"],
    ["Space", "jump, twice for higher"],
    ["Esc", "free the mouse"],
    ["V", "room view"],
  ],
  room: [
    [null, "Click the floor to walk"],
    ["WASD", "move"],
    ["Space", "jump, twice for higher"],
    ["E", "use"],
    [null, "Click a label to look closer"],
    [null, "Drag to turn, wheel to zoom"],
    ["V", "Mochi's eyes"],
  ],
}

function ControlsGuide({ view }) {
  return (
    <ul className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 rounded-2xl bg-amber-300 px-4 py-1.5 text-xs font-medium text-zinc-950 shadow-lg ring-1 ring-black/10">
      {GUIDE[view === "first" ? "first" : "room"].map(([key, action]) => (
        <li key={action} className="flex items-center gap-1.5 whitespace-nowrap">
          {key && <Kbd>{key}</Kbd>}
          {action}
        </li>
      ))}
    </ul>
  )
}

// ------------------------------------------------------------------------------------------------ the page

export function HouseOverlay({
  target,
  focus,
  view,
  aiming,
  lighting,
  screenView,
  bookView,
  labelView,
  neighbours,
  onFocus,
  onStep,
  onUse,
  onLamp,
  onJump,
  onResetView,
  onClose,
}) {
  const { chatPath } = useEdition()
  const targetHotspot = target ? HOTSPOT_BY_ID[target] : null
  const targetLamp = target ? LAMP_BY_ID[target] : null
  const lampState = targetLamp ? lighting.lamps[targetLamp.group] : null
  const first = view === "first"

  return (
    <div className="pointer-events-none absolute inset-0 z-20 text-white">
      {!focus && <HotspotLabels labelView={labelView} target={target} onFocus={onFocus} />}
      {!focus && targetLamp && <LampToolbar key={targetLamp.id} labelView={labelView} lamp={targetLamp} state={lampState} onLamp={onLamp} />}
      {!focus && !first && <MochiBubble labelView={labelView} />}

      {!focus && (
        <div className="absolute left-3 top-3 flex flex-wrap items-center gap-2">
          <Link href={chatPath} className={amberButton}>
            <ArrowLeft className="size-3.5" />
            PHUC AI Chatbot
          </Link>
          <button type="button" onClick={onResetView} className={amberButton}>
            <RotateCcw className="size-3.5" />
            Reset view
          </button>
        </div>
      )}

      {/* first person: the crosshair in the middle of the view, amber on something you can use */}
      {!focus && first && (
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <span className={`block size-5 rounded-full border-2 transition-colors ${target ? "border-amber-300 shadow-[0_0_14px_rgba(252,211,77,0.7)]" : "border-white/70"}`} />
          <span className="absolute left-1/2 top-1/2 size-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white" />
        </div>
      )}
      {!focus && first && !aiming && (
        <p className="absolute left-1/2 top-[56%] hidden -translate-x-1/2 whitespace-nowrap rounded-full md:block bg-amber-300 px-3 py-1 text-xs font-semibold text-zinc-950 shadow-lg">
          Click to aim with the mouse
        </p>
      )}

      {!focus && (
        <div className="absolute inset-x-0 bottom-3 flex flex-col items-center gap-2 px-3">
          {(targetHotspot || targetLamp) && (
            <button
              type="button"
              onClick={onUse}
              className="pointer-events-auto inline-flex animate-[fadeUp_.25s_ease-out] items-center gap-2 rounded-full bg-amber-300 px-4 py-2 text-sm font-semibold text-zinc-950 shadow-lg transition-transform hover:scale-105"
            >
              <Kbd className="hidden bg-zinc-950 text-amber-200 md:inline">E</Kbd>
              {targetHotspot ? `Open ${targetHotspot.label}` : `${lampState.on ? "Turn off" : "Turn on"} the ${targetLamp.label.toLowerCase()}`}
            </button>
          )}
          <div className="hidden md:block">
            <ControlsGuide view={view} />
          </div>
          <p className="rounded-full bg-amber-300 px-3 py-1 text-xs font-medium text-zinc-950 shadow-lg md:hidden">
            {first ? "Drag to look around" : "Tap the floor to walk, tap a label to open"}
          </p>
        </div>
      )}
      {/* phones have no Space bar */}
      {!focus && (
        <button
          type="button"
          onClick={onJump}
          aria-label="Jump"
          className="pointer-events-auto absolute bottom-16 right-4 grid size-14 place-items-center rounded-full bg-amber-300 text-zinc-950 shadow-lg active:scale-95 md:hidden"
        >
          <ArrowUp className="size-6" />
        </button>
      )}

      {focus && (
        <>
          {/* a click anywhere outside what is open closes it */}
          <button type="button" aria-label="Back to the room" tabIndex={-1} onClick={onClose} className="pointer-events-auto absolute inset-0 cursor-default" />
          {focus.kind === "screen" && <ScreenSite key={focus.id} hotspot={focus} screenView={screenView} />}
          {focus.kind === "book" && <PaperBook key={focus.id} topic={focus.topic} bookView={bookView} onClose={onClose} />}

          <div className="absolute inset-x-0 top-3 z-10 flex justify-center px-3">
            <div className="flex items-center gap-2">
              <button type="button" onClick={onClose} className={amberButton}>
                <X className="size-3.5" />
                Back to the room
                <Kbd className="hidden bg-black/15 md:inline">Esc</Kbd>
              </button>
              <span className="hidden items-center gap-1 rounded-full bg-amber-300 px-3 py-2 text-xs font-medium text-zinc-950 shadow-lg md:inline-flex">
                <Kbd>A</Kbd>
                <Kbd>D</Kbd>
                {focus.kind === "book" ? "turn the pages" : focus.id.startsWith("tv") ? "browse the certificates" : "browse the sections"}
              </span>
            </div>
          </div>
          {neighbours && (
            <>
              <SideButton dir={-1} hotspot={neighbours.prev} onStep={onStep} />
              <SideButton dir={1} hotspot={neighbours.next} onStep={onStep} />
            </>
          )}
        </>
      )}
    </div>
  )
}

// Big round arrows on the sides: to the previous / next thing in the room, named on hover. On a phone they sit
// beside "Back to the room", clear of the page that fills the screen.
function SideButton({ dir, hotspot, onStep }) {
  const { topicById } = useEdition()
  const Icon = topicById[hotspot.topic]?.icon
  const Chevron = dir < 0 ? ChevronLeft : ChevronRight
  return (
    <button
      type="button"
      onClick={() => onStep(dir)}
      aria-label={`${dir < 0 ? "Previous" : "Next"}: ${hotspot.label}`}
      className={`group pointer-events-auto absolute top-[11px] z-10 flex items-center gap-2 md:top-1/2 md:-translate-y-1/2 ${dir < 0 ? "left-2 flex-row" : "right-2 flex-row-reverse"}`}
    >
      <span className="grid size-9 place-items-center rounded-full bg-amber-300 text-zinc-950 shadow-lg ring-1 ring-black/10 transition group-hover:scale-110 group-hover:bg-amber-200 md:size-10">
        <Chevron className="size-5" />
      </span>
      <span className="pointer-events-none hidden items-center gap-1.5 rounded-full bg-amber-300 px-2.5 py-1 text-[12px] font-semibold whitespace-nowrap text-zinc-950 opacity-0 shadow-lg transition group-hover:opacity-100 md:flex">
        {Icon ? <Icon className="size-3.5" /> : null}
        {hotspot.label}
      </span>
    </button>
  )
}
