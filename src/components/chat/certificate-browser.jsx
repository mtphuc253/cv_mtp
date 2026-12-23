"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import Image from "next/image"
import { BadgeCheck, ChevronLeft, ChevronRight, ExternalLink, GraduationCap, Maximize2 } from "lucide-react"
import { useEdition } from "@/components/edition/edition-context"
import { certificateImage, plural, verifyUrl } from "@/data/certificates"
import { modalOpen, pageOwnsKey } from "@/lib/page-keys"
import { cn } from "@/lib/utils"

// Phuc's Coursera certificates as a viewer: the certificate on show, its details and a link to verify it, then
// the tracks and that track's certificates as thumbnails. The chat's Certificates answer, and with it the TV in
// the 3D office. It sizes itself by its own width (a container), not the window's.

const KIND_LABEL = { specialization: "Specialization certificate", "professional-cert": "Professional certificate" }

// Every certificate of a track, its own programme certificate first.
function trackItems(track) {
  const items = track.courses.map((c) => ({ ...c, kind: null }))
  if (track.kind) items.unshift({ code: track.code, title: track.title, date: track.date, kind: track.kind })
  return items
}

function TrackTab({ track, active, onSelect }) {
  const Icon = track.icon
  const count = track.courses.length + (track.kind ? 1 : 0)
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onSelect}
      className={cn(
        "inline-flex h-9 shrink-0 items-center gap-2 rounded-full px-3.5 text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#a8c7fa]",
        active ? "bg-[#a8c7fa] text-[#062e6f]" : "bg-secondary text-[#e3e3e3] hover:bg-accent",
      )}
    >
      <Icon className="size-4" />
      {track.title}
      <span className={cn("rounded-full px-1.5 text-[11px] tabular-nums", active ? "bg-[#062e6f]/15" : "bg-white/10 text-white/70")}>{count}</span>
    </button>
  )
}

function Thumb({ item, active, onSelect }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-label={item.title}
      aria-current={active}
      className={cn(
        "relative aspect-[1.293] w-[124px] shrink-0 overflow-hidden rounded-lg bg-white transition-all duration-200 focus-visible:outline-2 focus-visible:outline-[#a8c7fa]",
        active ? "ring-[3px] ring-[#a8c7fa] ring-offset-2 ring-offset-card" : "opacity-55 hover:opacity-100",
      )}
    >
      <Image src={certificateImage(item.code, true)} alt="" fill sizes="124px" className="object-cover" />
      {item.kind && (
        <span className="absolute left-1 top-1 inline-flex items-center gap-1 rounded-full bg-[#062e6f] px-1.5 py-0.5 text-[9px] font-semibold text-[#d3e3fd]">
          <BadgeCheck className="size-2.5" />
          Programme
        </span>
      )}
    </button>
  )
}

const ROUND_BUTTON =
  "grid size-9 shrink-0 place-items-center rounded-full bg-secondary text-white transition-colors hover:bg-accent disabled:opacity-30 disabled:hover:bg-secondary"

// `keyboard`: the window's keys drive it (the TV's remote: A / D or left and right through the certificates, W / S
// or up and down through the tracks). Otherwise only left and right, while focus is inside it.
// `onOpen(item)` enlarges the certificate on show.
export function CertificateBrowser({ keyboard = false, onOpen }) {
  const { tracks: certificateTracks, courseCount, programmeCount } = useEdition().certificates
  const [trackIndex, setTrackIndex] = useState(0)
  const [itemIndex, setItemIndex] = useState(0)
  const track = certificateTracks[trackIndex]
  const items = useMemo(() => trackItems(track), [track])
  const index = Math.min(itemIndex, items.length - 1)
  const item = items[index]
  const Icon = track.icon
  const rowRef = useRef(null)

  const selectTrack = useCallback((i) => {
    setTrackIndex((i + certificateTracks.length) % certificateTracks.length)
    setItemIndex(0)
  }, [])
  const step = useCallback((dir) => setItemIndex((i) => Math.max(0, Math.min(items.length - 1, i + dir))), [items.length])

  // which way a key moves it; false for a key it doesn't use
  const press = useCallback(
    (code, arrowsOnly) => {
      if (code === "ArrowRight" || (!arrowsOnly && code === "KeyD")) step(1)
      else if (code === "ArrowLeft" || (!arrowsOnly && code === "KeyA")) step(-1)
      else if (!arrowsOnly && (code === "ArrowDown" || code === "KeyS")) selectTrack(trackIndex + 1)
      else if (!arrowsOnly && (code === "ArrowUp" || code === "KeyW")) selectTrack(trackIndex - 1)
      else return false
      return true
    },
    [selectTrack, step, trackIndex],
  )

  useEffect(() => {
    if (!keyboard) return
    const onKey = (e) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || pageOwnsKey(e) || modalOpen()) return
      if (press(e.code, false)) e.preventDefault()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [keyboard, press])

  // Keep the selected thumbnail in view by scrolling its own row only, never the page around it.
  useEffect(() => {
    const row = rowRef.current
    const el = row?.querySelector('[aria-current="true"]')
    if (!el) return
    const left = el.offsetLeft - 8
    const right = el.offsetLeft + el.offsetWidth + 8
    if (left < row.scrollLeft) row.scrollTo({ left, behavior: "smooth" })
    else if (right > row.scrollLeft + row.clientWidth) row.scrollTo({ left: right - row.clientWidth, behavior: "smooth" })
  }, [item.code])

  return (
    <div
      className="@container"
      onKeyDown={keyboard ? undefined : (e) => press(e.code, true) && e.preventDefault()}
    >
      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        {programmeCount > 0 && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1.5">
            <BadgeCheck className="size-4 text-[#a8c7fa]" />
            {plural(programmeCount, "programme certificate")}
          </span>
        )}
        <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1.5">
          <GraduationCap className="size-4 text-[#a8c7fa]" />
          {plural(courseCount, "course")}
        </span>
        <span className="rounded-full bg-[#0056d2] px-3 py-1.5 font-semibold text-white">Coursera</span>
      </div>

      {/* the certificate on show */}
      <div className="mt-5 flex flex-col gap-5 @xl:flex-row @xl:items-center @xl:gap-7">
        <button
          key={item.code}
          type="button"
          onClick={() => onOpen?.(item)}
          aria-label={`Enlarge the ${item.title} certificate`}
          className="group relative aspect-[1.293] w-full shrink-0 animate-[fadeIn_.35s_ease-out] cursor-zoom-in overflow-hidden rounded-2xl bg-white shadow-[0_14px_44px_rgba(0,0,0,0.5)] ring-1 ring-white/10 @xl:w-[54%]"
        >
          <Image src={certificateImage(item.code)} alt={`${item.title} certificate`} fill sizes="(min-width: 768px) 380px, 90vw" className="object-contain" />
          <span className="absolute bottom-2 right-2 grid size-8 place-items-center rounded-full bg-black/55 text-white opacity-0 transition-opacity group-hover:opacity-100">
            <Maximize2 className="size-4" />
          </span>
        </button>
        <div key={`${item.code}-text`} className="min-w-0 flex-1 animate-[fadeUp_.35s_ease-out]">
          <div className="inline-flex items-center gap-2 rounded-full bg-[#a8c7fa]/[0.14] px-3 py-1.5 text-[12.5px] font-medium text-[#d3e3fd]">
            <Icon className="size-4" />
            {track.title}
          </div>
          <h3 className="mt-3 text-xl font-bold leading-snug tracking-tight text-white">{item.title}</h3>
          <p className="mt-1 text-[15px] text-[#a8c7fa]">{track.org}</p>
          <dl className="mt-4 flex flex-wrap gap-x-7 gap-y-3 text-[14px]">
            <div>
              <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Completed</dt>
              <dd className="mt-1 text-white">{item.date}</dd>
            </div>
            <div>
              <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Type</dt>
              <dd className="mt-1 text-white">{item.kind ? KIND_LABEL[item.kind] : "Course certificate"}</dd>
            </div>
            {item.kind && (
              <div>
                <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Includes</dt>
                <dd className="mt-1 text-white">{plural(track.courses.length, "course")}</dd>
              </div>
            )}
          </dl>
          <a
            href={verifyUrl(item.code, item.kind)}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-5 inline-flex h-10 items-center gap-2 rounded-full bg-[#004a77] px-5 text-sm font-medium text-[#c2e7ff] transition-colors hover:bg-[#005a92]"
          >
            <BadgeCheck className="size-4" />
            Verify on Coursera
            <ExternalLink className="size-3.5 opacity-70" />
          </a>
        </div>
      </div>

      {/* the tracks, then that track's certificates */}
      <div role="tablist" aria-label="Certificate tracks" className="mt-6 flex flex-wrap gap-2">
        {certificateTracks.map((t, i) => (
          <TrackTab key={t.id} track={t} active={i === trackIndex} onSelect={() => selectTrack(i)} />
        ))}
      </div>
      <div className="mt-3 flex items-center gap-2">
        <button type="button" aria-label="Previous certificate" disabled={index === 0} onClick={() => step(-1)} className={ROUND_BUTTON}>
          <ChevronLeft className="size-5" />
        </button>
        <div ref={rowRef} className="relative flex min-w-0 flex-1 gap-2.5 overflow-x-auto px-1 py-2 [scrollbar-width:none]">
          {items.map((it, i) => (
            <Thumb key={it.code} item={it} active={i === index} onSelect={() => setItemIndex(i)} />
          ))}
        </div>
        <button
          type="button"
          aria-label="Next certificate"
          disabled={index === items.length - 1}
          onClick={() => step(1)}
          className={ROUND_BUTTON}
        >
          <ChevronRight className="size-5" />
        </button>
      </div>
      <p className="mt-1 text-center text-xs text-white/60">
        {index + 1} / {items.length} in {track.title}
      </p>
    </div>
  )
}
