"use client"

import { useState } from "react"
import { Lightbulb, Moon, Sun, Sunset, X } from "lucide-react"
import { LAMP_GROUPS, MAX_STRENGTH } from "./house-lighting"
import { amberButton } from "./house-ui"

// lamps as you meet them in the room: on the desk, on the sideboard, by the armchair, then the ceiling
const PANEL_ORDER = [3, 1, 0, 2]

const TIMES = [
  { label: "Noon", value: 0, Icon: Sun },
  { label: "Sunset", value: 0.5, Icon: Sunset },
  { label: "Night", value: 1, Icon: Moon },
]

// Live controls for the baked lighting: time of day (the light coming through the windows) and the lamps, each
// with on/off, colour and strength.
export function LightingPanel({ lighting, onChange }) {
  const [open, setOpen] = useState(false)
  const setTime = (time) => onChange({ ...lighting, time })
  const setLamp = (i, patch) => onChange({ ...lighting, lamps: lighting.lamps.map((l, k) => (k === i ? { ...l, ...patch } : l)) })

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={amberButton}>
        <Lightbulb className="size-3.5" />
        Lighting
      </button>
    )
  }

  return (
    <div className="pointer-events-auto w-72 rounded-2xl border border-white/10 bg-[#131314]/90 p-4 text-white shadow-2xl backdrop-blur-xl">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium">Lighting</p>
        <button type="button" onClick={() => setOpen(false)} aria-label="Close lighting" className="grid size-7 place-items-center rounded-full text-white/70 hover:bg-white/10">
          <X className="size-4" />
        </button>
      </div>

      <p className="mt-3 text-xs text-white/55">Outside light</p>
      <div className="mt-2 grid grid-cols-3 gap-1.5">
        {TIMES.map(({ label, value, Icon }) => (
          <button
            key={label}
            type="button"
            onClick={() => setTime(value)}
            aria-pressed={Math.abs(lighting.time - value) < 0.01}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs ${Math.abs(lighting.time - value) < 0.01 ? "bg-white text-black" : "bg-white/8 text-white/80 hover:bg-white/15"}`}
          >
            <Icon className="size-3.5" />
            {label}
          </button>
        ))}
      </div>
      <input
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={lighting.time}
        onChange={(e) => setTime(Number(e.target.value))}
        aria-label="Time of day"
        className="mt-3 w-full accent-amber-300"
      />

      <p className="mt-4 text-xs text-white/55">Lamps</p>
      <div className="mt-2 space-y-3">
        {PANEL_ORDER.map((i) => {
          const g = LAMP_GROUPS[i]
          const lamp = lighting.lamps[i]
          return (
            <div key={g.id}>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  role="switch"
                  aria-checked={lamp.on}
                  onClick={() => setLamp(i, { on: !lamp.on })}
                  className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${lamp.on ? "bg-amber-300" : "bg-white/15"}`}
                >
                  <span className={`absolute top-0.5 size-4 rounded-full bg-white shadow transition-[left] ${lamp.on ? "left-[18px]" : "left-0.5"}`} />
                  <span className="sr-only">{g.label}</span>
                </button>
                <span className="flex-1 text-sm text-white/85">{g.label}</span>
                <input
                  type="color"
                  value={lamp.color}
                  onChange={(e) => setLamp(i, { color: e.target.value, on: true })}
                  aria-label={`${g.label} colour`}
                  className="size-6 cursor-pointer rounded border-0 bg-transparent p-0"
                />
              </div>
              <input
                type="range"
                min={0}
                max={MAX_STRENGTH}
                step={0.05}
                value={lamp.strength}
                disabled={!lamp.on}
                onChange={(e) => setLamp(i, { strength: Number(e.target.value) })}
                aria-label={`${g.label} strength`}
                className="mt-1.5 w-full accent-amber-300 disabled:opacity-40"
              />
            </div>
          )
        })}
      </div>
    </div>
  )
}
