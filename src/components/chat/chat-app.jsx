"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { Box, Download } from "lucide-react"
import { AiMark, AskBar } from "@/components/chat/ask-bar"
import { Lightbox } from "@/components/chat/lightbox"
import { Markdown } from "@/components/chat/markdown"
import css from "@/components/chat/stage.module.css"
import { stageFont } from "@/components/chat/stage/font"
import { StageCanvas } from "@/components/chat/stage/stage-canvas"
import { themeOf } from "@/components/chat/stage/themes"
import { TopicAnswer } from "@/components/chat/topic-answers"
import { EditionProvider, useEdition } from "@/components/edition/edition-context"
import { certificateImage, trackItems } from "@/data/certificates"
import { useChat } from "@/hooks/use-chat"
import { useSmoothText } from "@/hooks/use-smooth-text"
import { modalOpen, pageOwnsKey, sideStep } from "@/lib/page-keys"
import { cn } from "@/lib/utils"

const DISCLAIMER = "Phuc AI only answers questions about Phuc's CV and can make mistakes. Check key details by email."

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

// How far down `box`'s content `el` sits, in the box's own pixels (the box may be scaled: a screen in the 3D office).
function topWithin(box, el) {
  const outer = box.getBoundingClientRect()
  return box.scrollTop + (el.getBoundingClientRect().top - outer.top) * (box.clientHeight / outer.height || 1)
}

const scrollToTop = (box, el) => box.scrollTo({ top: Math.max(0, topWithin(box, el) - 12), behavior: reducedMotion() ? "auto" : "smooth" })

/* ---------- the top bar ---------- */

function TopBar({ topic, embedded, onHome, onTopic }) {
  const { profile, topics, housePath } = useEdition()
  const nav = useRef(null)

  // where the sections scroll sideways (a phone), the current one stays in view
  useEffect(() => {
    const strip = nav.current
    const current = strip.querySelector('[aria-current="true"]')
    if (!current || strip.scrollWidth <= strip.clientWidth + 1) return
    strip.scrollTo({ left: current.offsetLeft - strip.offsetLeft - (strip.clientWidth - current.offsetWidth) / 2, behavior: "smooth" })
  }, [topic])

  return (
    <header className={css.top}>
      <button type="button" className={css.brand} onClick={onHome} aria-label="Phuc AI: start a new chat">
        <AiMark />
        <span className={css.brandName}>Phuc AI</span>
      </button>
      <nav ref={nav} className={css.nav} aria-label="Parts of the CV">
        {topics.map((t) => (
          <button key={t.id} type="button" aria-current={topic === t.id} onClick={() => onTopic(t.id)}>
            {t.nav}
          </button>
        ))}
      </nav>
      <div className={css.actions}>
        {/* the same portfolio as a 3D office you walk round (not on a screen that is already in it) */}
        {!embedded && (
          // no prefetch: the office's page preloads 15 MB of models and textures, which would land on every visit here
          <Link href={housePath} prefetch={false} className={css.action} aria-label="3D office">
            <Box />
            <span className={css.actionText}>3D office</span>
          </Link>
        )}
        {/* an edition without a résumé PDF has no button */}
        {profile.cvUrl && (
          <a href={profile.cvUrl} target="_blank" rel="noopener noreferrer" className={cn(css.action, css.solid)} aria-label="Download CV">
            <Download />
            <span className={css.actionText}>Download CV</span>
          </a>
        )}
      </div>
    </header>
  )
}

/* ---------- the conversation ---------- */

function Home({ onTopic, onAsk }) {
  const { profile, topics, suggestions } = useEdition()
  const asks = [
    ...topics.map((t) => ({ label: t.question, pick: () => onTopic(t.id) })),
    // the questions only the assistant can answer
    ...suggestions.filter((s) => s.prompt).map((s) => ({ label: s.label, pick: () => onAsk(s.prompt) })),
  ]
  return (
    <section className={cn(css.body, css.intro)}>
      <div>
        <h1 className={css.hello}>Hi, I&apos;m Phuc AI.</h1>
        <p className={css.lead}>
          Ask me about {profile.name}, {profile.role} in {profile.location.split(", ").pop()}. Every answer takes shape on the stage.
        </p>
        <p className={css.small}>{DISCLAIMER}</p>
      </div>
      <ul className={css.asks} style={{ "--d": 1 }}>
        {asks.map(({ label, pick }) => (
          <li key={label}>
            <button type="button" onClick={pick}>
              {label}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

const Waiting = () => <span className={css.wait} role="status" aria-label="Phuc AI is thinking" />

// An answer from Gemini, typed out smoothly as Markdown.
function TextAnswer({ turn }) {
  const { content, status, error } = turn
  const { text, typing } = useSmoothText(content, status === "streaming")
  return (
    <div>
      {text ? <Markdown>{text}</Markdown> : status === "streaming" ? <Waiting /> : null}
      {text && (typing || status === "streaming") && <span className={css.caret} />}
      {error && !typing && <p className={css.error}>{error}</p>}
    </div>
  )
}

// A ready-made answer shows the thinking square once; `instant` skips it.
function ReadyAnswer({ topic, instant, stage }) {
  const [ready, setReady] = useState(instant)
  useEffect(() => {
    if (ready) return
    const timer = setTimeout(() => setReady(true), 500)
    return () => clearTimeout(timer)
  }, [ready])
  return ready ? (
    <div className={css.body}>
      <TopicAnswer topic={topic} stage={stage} />
    </div>
  ) : (
    <Waiting />
  )
}

/* ---------- the page ---------- */

function ChatBody({ embedded, initialTopic }) {
  const { topics, topicById, projects, certificates } = useEdition()
  const { turns, topic, focus, streaming, openTopic, showTopic, newChat, send, stop } = useChat(initialTopic)
  const [cert, setCert] = useState({ track: 0, index: 0 })
  const [lightbox, setLightbox] = useState(null)
  const [flat, setFlat] = useState(false) // no WebGL: the conversation alone
  const engine = useRef(null)
  const talk = useRef(null)
  const follow = useRef(false) // keep the end of an answer being written in view
  const theme = themeOf(topic)

  const open = useCallback(
    (id) => {
      follow.current = false
      openTopic(id)
    },
    [openTopic],
  )
  const ask = useCallback(
    (question) => {
      follow.current = true
      send(question)
    },
    [send],
  )
  const home = () => {
    follow.current = false
    newChat()
    setCert({ track: 0, index: 0 })
    talk.current.scrollTop = 0
  }

  // Bring the turn just asked for to the top. A typed question's answer is then followed as it grows, once it is
  // taller than the room it has, until the visitor scrolls.
  useEffect(() => {
    if (!focus) return
    const box = talk.current
    const el = box.querySelector(`[data-turn="${focus.id}"]`)
    if (!el) return
    // the last turn takes the room under it, so that its question can reach the top
    for (const other of box.querySelectorAll("[data-turn]")) other.style.minHeight = ""
    if (el.previousElementSibling && !el.nextElementSibling) el.style.minHeight = `${box.clientHeight - 48}px`
    scrollToTop(box, el)

    if (!follow.current) return
    const body = el.querySelector("[data-body]")
    const observer = new ResizeObserver(() => {
      if (!follow.current) return
      const end = topWithin(box, body) + body.offsetHeight + parseFloat(getComputedStyle(box).paddingBottom) - box.clientHeight
      // short of this the question is still on top and the whole answer shows
      if (end > topWithin(box, el) - 12 && end > box.scrollTop) box.scrollTop = end
    })
    observer.observe(body)
    return () => observer.disconnect()
  }, [focus])

  useEffect(() => {
    const box = talk.current
    const letGo = () => {
      follow.current = false
    }
    const events = ["wheel", "touchstart", "pointerdown"]
    events.forEach((name) => box.addEventListener(name, letGo, { passive: true }))
    return () => events.forEach((name) => box.removeEventListener(name, letGo))
  }, [])

  // /#projects and the like open on that part, and the address follows the part on the stage (not on a screen)
  useEffect(() => {
    if (embedded) return
    const id = window.location.hash.slice(1)
    if (id) openTopic(id)
  }, [embedded, openTopic])
  useEffect(() => {
    if (embedded) return
    const { pathname, search, hash } = window.location
    const wanted = topic === "home" ? "" : `#${topic}`
    if (hash !== wanted) window.history.replaceState(window.history.state, "", pathname + search + wanted)
  }, [embedded, topic])

  // the window behind the page (what shows when a phone's browser bars move) takes the stage's colour
  useEffect(() => {
    if (embedded) return
    const before = document.body.style.backgroundColor
    document.body.style.backgroundColor = theme.bg
    return () => {
      document.body.style.backgroundColor = before
    }
  }, [embedded, theme])

  // On a screen in the 3D office, A / D or the arrows open the previous / next part, like a remote. On the
  // certificates they walk the certificates instead, and W / S or up and down the tracks.
  useEffect(() => {
    if (!embedded) return
    const onKey = (e) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || pageOwnsKey(e) || modalOpen()) return
      const side = sideStep(e)
      if (topic === "certificates") {
        const down = e.code === "ArrowDown" || e.code === "KeyS" ? 1 : e.code === "ArrowUp" || e.code === "KeyW" ? -1 : 0
        if (!side && !down) return
        setCert(({ track, index }) => {
          const { tracks } = certificates
          if (down) return { track: (track + down + tracks.length) % tracks.length, index: 0 }
          return { track, index: Math.max(0, Math.min(trackItems(tracks[track]).length - 1, index + side)) }
        })
      } else {
        if (!side) return
        const i = topics.findIndex((t) => t.id === topic)
        const next = i < 0 ? (side > 0 ? 0 : topics.length - 1) : (i + side + topics.length) % topics.length
        open(topics[next].id)
      }
      e.preventDefault()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [embedded, topic, topics, certificates, open])

  // what an answer, or a click on the stage, can do to the scene
  const stage = useMemo(
    () => ({
      flat,
      cert,
      setCert,
      focusProject: (i) => engine.current?.focusProject(i),
      highlight: (group) => engine.current?.highlight(group),
      open: (shots, start) => setLightbox({ shots, start }),
    }),
    [flat, cert],
  )

  // a label or a card on the stage leads to its place in the answer
  const goTo = (topicId, selector) => {
    const box = talk.current
    const el = box.querySelector(`[data-turn="${topicId}"] ${selector}`)
    if (el) scrollToTop(box, el)
  }
  const onProject = (pi, si, already) => {
    const project = projects[pi]
    // a click on the screenshot already in front enlarges it
    if (already && project.images.length) stage.open(project.images.map((src, n) => ({ src, alt: `${project.title} screenshot ${n + 1}` })), si)
    else goTo("projects", `[data-project="${pi}"]`)
  }
  const onCert = (index, already) => {
    if (!already) return setCert((c) => ({ ...c, index }))
    const item = trackItems(certificates.tracks[cert.track])[index]
    stage.open([{ src: certificateImage(item.code), alt: `${item.title} certificate` }], 0)
  }

  const last = turns[turns.length - 1]

  return (
    <div className={cn(css.frame, !embedded && css.page, stageFont.className)}>
      <div className={css.app} style={{ "--bg": theme.bg, "--fg": theme.fg, "--accent": theme.accent }}>
        {!flat && (
          <StageCanvas
            engine={engine}
            topic={topic}
            cert={cert}
            lite={embedded}
            onArea={(i) => goTo("about", `[data-area="${i}"]`)}
            onRole={(i) => goTo("experience", `[data-role="${i}"]`)}
            onProject={onProject}
            onCert={onCert}
            onUnavailable={() => setFlat(true)}
          />
        )}
        <TopBar topic={topic} embedded={embedded} onHome={home} onTopic={open} />
        <main ref={talk} className={css.talk}>
          {turns.length === 0 && <Home onTopic={open} onAsk={ask} />}
          <div aria-live="polite">
            {turns.map((turn) => (
              <article
                key={turn.id}
                className={css.turn}
                data-turn={turn.id}
                // working with an earlier answer brings its scene back
                onClickCapture={turn.topic ? () => showTopic(turn.topic) : undefined}
              >
                <p className={css.question}>{turn.question}</p>
                <div data-body>
                  {turn.topic && topicById[turn.topic] ? (
                    <ReadyAnswer topic={turn.topic} instant={turn.id === initialTopic} stage={stage} />
                  ) : (
                    <>
                      <TextAnswer turn={turn} />
                      {turn === last && turn.status === "done" && <p className={css.small}>{DISCLAIMER}</p>}
                    </>
                  )}
                </div>
              </article>
            ))}
          </div>
        </main>
        <AskBar onSend={ask} onStop={stop} streaming={streaming} />
        {lightbox && <Lightbox {...lightbox} onClose={() => setLightbox(null)} />}
      </div>
    </div>
  )
}

// The chat. `embedded`: it runs inside a screen of the 3D office (/house), filling its box rather than the window,
// opened on `initialTopic`. `edition` picks the telling of the CV it shows ("ba" for /ba); on a screen of the 3D
// office it is left out and the room's edition applies.
export function ChatApp({ embedded = false, initialTopic, edition }) {
  const inherited = useEdition()
  return (
    <EditionProvider id={edition ?? inherited.id}>
      <ChatBody embedded={embedded} initialTopic={initialTopic} />
    </EditionProvider>
  )
}
