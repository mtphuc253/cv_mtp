"use client"

import { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import Image from "next/image"
import { ChevronLeft, ChevronRight, X } from "lucide-react"
import css from "@/components/chat/stage.module.css"

// A picture opened full size, with arrows to the others it came with. On the body, over everything.
export function Lightbox({ shots, start = 0, onClose }) {
  const [index, setIndex] = useState(start)
  const close = useRef(null)
  const shot = shots[index]
  const several = shots.length > 1
  const step = (dir) => setIndex((i) => (i + dir + shots.length) % shots.length)

  useEffect(() => {
    const before = document.activeElement
    close.current?.focus()
    return () => before?.focus?.()
  }, [])

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose()
      else if (e.key === "ArrowRight") setIndex((i) => (i + 1) % shots.length)
      else if (e.key === "ArrowLeft") setIndex((i) => (i - 1 + shots.length) % shots.length)
      else return
      // the page behind (and the 3D office behind that) must not act on the same key
      e.preventDefault()
      e.stopPropagation()
    }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  }, [onClose, shots.length])

  const arrow = (dir) => (e) => {
    e.stopPropagation()
    step(dir)
  }

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={shot.alt} className={css.lightbox} onClick={onClose}>
      <Image src={shot.src} alt={shot.alt} width={1440} height={900} sizes="100vw" />
      <button ref={close} type="button" aria-label="Close" className={css.close} onClick={onClose}>
        <X className="size-5" />
      </button>
      {several && (
        <>
          <button type="button" aria-label="Previous picture" className={css.previous} onClick={arrow(-1)}>
            <ChevronLeft className="size-5" />
          </button>
          <button type="button" aria-label="Next picture" className={css.next} onClick={arrow(1)}>
            <ChevronRight className="size-5" />
          </button>
        </>
      )}
    </div>,
    document.body,
  )
}
