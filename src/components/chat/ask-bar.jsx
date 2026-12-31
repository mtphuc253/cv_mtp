"use client"

import { useRef, useState } from "react"
import css from "@/components/chat/stage.module.css"
import { MAX_INPUT } from "@/hooks/use-chat"

// three filled four-point stars: the mark that says an AI answers here
const STARS = [
  "M10 3c.6 4.7 3.3 7.4 8 8-4.7.6-7.4 3.3-8 8-.6-4.7-3.3-7.4-8-8 4.7-.6 7.4-3.3 8-8z",
  "M19 1c.25 2 1.5 3.25 3.5 3.5-2 .25-3.25 1.5-3.5 3.5-.25-2-1.5-3.25-3.5-3.5 2-.25 3.25-1.5 3.5-3.5z",
  "M19 16c.2 1.6 1.2 2.6 2.8 2.8-1.6.2-2.6 1.2-2.8 2.8-.2-1.6-1.2-2.6-2.8-2.8 1.6-.2 2.6-1.2 2.8-2.8z",
]

export function AiMark({ className }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      {STARS.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  )
}

export function AskBar({ onSend, onStop, streaming }) {
  const [value, setValue] = useState("")
  const input = useRef(null)

  const submit = (e) => {
    e.preventDefault()
    if (streaming) return
    if (!value.trim()) return input.current.focus()
    onSend(value)
    setValue("")
  }

  return (
    <form className={css.ask} onSubmit={submit}>
      <svg className={css.neon} aria-hidden="true">
        <rect className={css.edge} width="100%" height="100%" />
        <rect className={css.run} width="100%" height="100%" pathLength="100" />
      </svg>
      <AiMark className={css.ai} />
      <input
        ref={input}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          // Escape leaves the box, so the next one reaches the page (in the 3D office: back to the room)
          if (e.key === "Escape") e.currentTarget.blur()
          // don't send while a Vietnamese (Telex/VNI) syllable is still being composed
          if (e.key === "Enter" && e.nativeEvent.isComposing) e.preventDefault()
        }}
        id="chat-message"
        name="message"
        maxLength={MAX_INPUT}
        autoComplete="off"
        placeholder="Ask Phuc AI anything…"
        aria-label="Ask Phuc AI"
      />
      {/* two buttons, not one that changes type: a click on Stop must not then submit the form */}
      {streaming ? (
        <button key="stop" type="button" onClick={onStop}>
          Stop
        </button>
      ) : (
        <button key="ask" type="submit">
          Ask
        </button>
      )}
    </form>
  )
}
