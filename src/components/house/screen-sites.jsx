"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import Image from "next/image"
import { BadgeCheck, ChevronLeft, ChevronRight, Download, ExternalLink, Github, GraduationCap, Linkedin, PanelLeft } from "lucide-react"
import { ChatGlow } from "@/components/chat/chat-glow"
import { ProfileMenu } from "@/components/chat/profile-menu"
import { TopicResponse } from "@/components/chat/topic-responses"
import { certificateImage, certificateTracks, courseCount, plural, programmeCount, verifyUrl } from "@/data/certificates"
import { profile } from "@/data/profile"
import { topicById, topics } from "@/data/topics"
import { cn } from "@/lib/utils"
import { Monogram } from "./monogram"
import { pageOwnsKey } from "./house-ui"

// What the monitors and the TV show once they are on. The monitors run Phuc's portfolio as a website, in the
// look of the site at / (same dark palette, glow, side nav and answer cards) but as plain pages, not a chat: the
// "Phuc AI" assistant belongs to the chat at / only. The TV runs a certificates app in the same look.
//
// Everything is laid out at a desktop width (house-overlay.jsx scales it onto the glass); on a phone the page
// fills the screen at the phone's own width, so the layouts use container queries (@3xl = 768px) and the
// answer cards' own sm: breakpoints.

// ----------------------------------------------------------------------------------------- the website

const ROW =
  "relative flex h-11 w-full items-center gap-3 overflow-visible rounded-full px-3.5 text-left text-[15.5px] font-medium text-[#e3e3e3] transition-colors hover:bg-white/[0.08]"
const SECTION_LABEL = "flex h-8 items-center px-3.5 text-sm font-medium text-muted-foreground"

function NavRow({ icon: Icon, active, href, external, onClick, children }) {
  const content = (
    <>
      {active && <span aria-hidden className="absolute inset-0 rounded-full bg-[#a8c7fa]/[0.16]" />}
      <span className="relative z-10 flex min-w-0 flex-1 items-center gap-3.5">
        {Icon && <Icon className="size-5 shrink-0" />}
        <span className="truncate">{children}</span>
      </span>
      {external && <ExternalLink className="relative z-10 size-3.5 shrink-0 opacity-40" />}
    </>
  )
  const className = cn(ROW, active && "text-[#d3e3fd]")
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
      {content}
    </a>
  ) : (
    <button type="button" onClick={onClick} className={className}>
      {content}
    </button>
  )
}

function Brand({ size = "lg" }) {
  return (
    <div className="flex items-center gap-3 px-1">
      <Monogram className={size === "lg" ? "size-8" : "size-7"} />
      <span className={cn("font-medium tracking-tight", size === "lg" ? "text-[19px]" : "text-[17px]")}>{profile.name}</span>
    </div>
  )
}

// The side nav, in the look of the site's (chat-sidebar.jsx), drawn without its provider: it lives in the screen.
function SiteSidebar({ topic, onTopic }) {
  return (
    <aside className="hidden h-full w-[19rem] shrink-0 flex-col bg-sidebar text-sidebar-foreground @3xl:flex">
      <div className="flex items-center justify-between px-4 pb-1 pt-4">
        <Brand />
        <span className="grid size-10 place-items-center rounded-md text-muted-foreground">
          <PanelLeft className="size-4" />
        </span>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-3 pt-3 [scrollbar-width:none]">
        <div className="p-2 pt-5">
          <div className={SECTION_LABEL}>About Phuc</div>
          <div className="mt-1 flex flex-col gap-0.5">
            {topics.map((t) => (
              <NavRow key={t.id} icon={t.icon} active={t.id === topic} onClick={() => onTopic(t.id)}>
                {t.title}
              </NavRow>
            ))}
          </div>
        </div>
        <div className="p-2 pt-3">
          <div className={SECTION_LABEL}>Links</div>
          <div className="mt-1 flex flex-col gap-0.5">
            <NavRow icon={Download} href={profile.cvUrl}>
              Download CV
            </NavRow>
            <NavRow icon={Github} href={profile.socials.github} external>
              GitHub
            </NavRow>
            <NavRow icon={Linkedin} href={profile.socials.linkedin} external>
              LinkedIn
            </NavRow>
          </div>
        </div>
      </div>

      <div className="p-3">
        <ProfileMenu />
      </div>
    </aside>
  )
}

function SiteHeader() {
  return (
    <header className="relative z-10 flex h-16 shrink-0 items-center gap-2 px-3 @3xl:px-4">
      <div className="flex items-center gap-1 @3xl:hidden">
        <span className="grid size-10 place-items-center text-muted-foreground">
          <PanelLeft className="size-4" />
        </span>
        <Brand size="sm" />
      </div>
      <a
        href={profile.cvUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="ml-auto inline-flex h-10 items-center gap-2 rounded-full bg-[#004a77] px-5 text-sm font-medium text-[#c2e7ff] transition-colors hover:bg-[#005a92]"
      >
        <Download className="size-4" />
        Download CV
      </a>
    </header>
  )
}

// One section of the portfolio as a page: its title, then the same cards the site shows for it.
function SitePage({ topic }) {
  const t = topicById[topic]
  const Icon = t.icon
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-3xl px-4 pb-12 pt-4">
        <div className="mb-6 flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-[#a8c7fa]/[0.14] text-[#d3e3fd]">
            <Icon className="size-5" />
          </span>
          <h1 className="text-[26px] font-medium tracking-tight text-white">{t.title}</h1>
        </div>
        <TopicResponse id={topic} />
      </div>
    </div>
  )
}

export function PortfolioSite({ topic: initial }) {
  const [topic, setTopic] = useState(initial)
  // A / D or the left and right arrows: the previous / next section in the side nav
  useEffect(() => {
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || pageOwnsKey(e)) return
      const dir = e.code === "KeyA" || e.code === "ArrowLeft" ? -1 : e.code === "KeyD" || e.code === "ArrowRight" ? 1 : 0
      if (!dir) return
      e.preventDefault()
      setTopic((t) => topics[(topics.findIndex((x) => x.id === t) + dir + topics.length) % topics.length].id)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])
  return (
    <div className="dark flex h-full w-full overflow-hidden bg-background font-sans text-foreground">
      <SiteSidebar topic={topic} onTopic={setTopic} />
      <main className="relative flex h-full min-w-0 flex-1 flex-col overflow-hidden bg-background">
        <ChatGlow />
        <SiteHeader />
        <div key={topic} className="relative z-10 flex min-h-0 flex-1 animate-[fadeUp_.22s_ease-out] flex-col">
          <SitePage topic={topic} />
        </div>
      </main>
    </div>
  )
}

// ------------------------------------------------------------------------------------------------ the TV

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
      onClick={onSelect}
      className={cn(
        "inline-flex h-10 shrink-0 items-center gap-2 rounded-full px-4 text-[13.5px] font-medium transition-colors",
        active ? "bg-[#a8c7fa] text-[#062e6f]" : "bg-white/[0.06] text-[#e3e3e3] hover:bg-white/[0.12]",
      )}
    >
      <Icon className="size-4" />
      {track.title}
      <span className={cn("rounded-full px-1.5 text-[11px] tabular-nums", active ? "bg-[#062e6f]/15" : "bg-white/10 text-white/70")}>{count}</span>
    </button>
  )
}

function CertificateThumb({ item, active, onSelect }) {
  const ref = useRef(null)
  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" })
  }, [active])
  return (
    <button
      ref={ref}
      type="button"
      onClick={onSelect}
      aria-label={item.title}
      className={cn(
        "relative aspect-[1.293] w-[164px] shrink-0 overflow-hidden rounded-xl bg-white transition-all duration-200",
        active ? "ring-[3px] ring-[#a8c7fa] ring-offset-2 ring-offset-[#0f0f0f]" : "opacity-60 hover:opacity-100",
      )}
    >
      <Image src={certificateImage(item.code, true)} alt="" fill sizes="164px" className="object-cover" />
      {item.kind && (
        <span className="absolute left-1.5 top-1.5 inline-flex items-center gap-1 rounded-full bg-[#062e6f] px-2 py-0.5 text-[10px] font-semibold text-[#d3e3fd]">
          <BadgeCheck className="size-3" />
          Programme
        </span>
      )}
    </button>
  )
}

function CertificatesTV() {
  const [trackIndex, setTrackIndex] = useState(0)
  const [itemIndex, setItemIndex] = useState(0)
  const track = certificateTracks[trackIndex]
  const items = useMemo(() => trackItems(track), [track])
  const item = items[Math.min(itemIndex, items.length - 1)]
  const Icon = track.icon

  const selectTrack = useCallback((i) => {
    setTrackIndex((i + certificateTracks.length) % certificateTracks.length)
    setItemIndex(0)
  }, [])

  // a remote: left and right (A / D) through the certificates, up and down (W / S) through the programmes
  useEffect(() => {
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || pageOwnsKey(e)) return
      if (e.code === "ArrowRight" || e.code === "KeyD") setItemIndex((i) => Math.min(i + 1, items.length - 1))
      else if (e.code === "ArrowLeft" || e.code === "KeyA") setItemIndex((i) => Math.max(i - 1, 0))
      else if (e.code === "ArrowDown" || e.code === "KeyS") selectTrack(trackIndex + 1)
      else if (e.code === "ArrowUp" || e.code === "KeyW") selectTrack(trackIndex - 1)
      else return
      e.preventDefault()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [items.length, selectTrack, trackIndex])

  return (
    <div className="dark relative flex h-full w-full flex-col overflow-hidden bg-background font-sans text-foreground">
      <ChatGlow />

      <header className="relative z-10 flex h-16 shrink-0 items-center gap-3 px-4 @3xl:px-8">
        <Monogram className="size-8" />
        <span className="text-[19px] font-medium tracking-tight">{profile.name}</span>
        <span className="h-5 w-px bg-white/15" />
        <span className="text-[15px] text-muted-foreground">Certificates</span>
        <div className="ml-auto hidden items-center gap-2 @3xl:flex">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] px-3 py-1.5 text-[13px]">
            <BadgeCheck className="size-4 text-[#a8c7fa]" />
            {plural(programmeCount, "programme certificate")}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] px-3 py-1.5 text-[13px]">
            <GraduationCap className="size-4 text-[#a8c7fa]" />
            {plural(courseCount, "course")}
          </span>
          <span className="rounded-full bg-[#0056d2] px-3 py-1.5 text-[13px] font-semibold text-white">Coursera</span>
        </div>
      </header>

      <div className="relative z-10 flex min-h-0 flex-1 flex-col overflow-y-auto [scrollbar-width:none] @3xl:overflow-hidden">
        {/* the certificate on show */}
        <section className="flex flex-col gap-5 px-4 pt-2 @3xl:flex-row @3xl:items-center @3xl:gap-10 @3xl:px-8">
          <div
            key={item.code}
            className="relative aspect-[1.293] w-full shrink-0 animate-[fadeIn_.35s_ease-out] overflow-hidden rounded-2xl bg-white shadow-[0_18px_60px_rgba(0,0,0,0.55)] ring-1 ring-white/10 @3xl:h-[372px] @3xl:w-auto"
          >
            <Image src={certificateImage(item.code)} alt={`${item.title} certificate`} fill sizes="(min-width: 768px) 520px, 100vw" className="object-contain" />
          </div>
          <div key={`${item.code}-text`} className="min-w-0 flex-1 animate-[fadeUp_.35s_ease-out]">
            <div className="inline-flex items-center gap-2 rounded-full bg-[#a8c7fa]/[0.14] px-3 py-1.5 text-[13px] font-medium text-[#d3e3fd]">
              <Icon className="size-4" />
              {track.title}
            </div>
            <h2 className="mt-4 text-[30px] font-semibold leading-tight tracking-tight text-white">{item.title}</h2>
            <p className="mt-2 text-[16px] text-[#a8c7fa]">{track.org}</p>
            <dl className="mt-5 flex flex-wrap gap-x-8 gap-y-3 text-[14px]">
              <div>
                <dt className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Completed</dt>
                <dd className="mt-1 text-white">{item.date}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Type</dt>
                <dd className="mt-1 text-white">{item.kind ? KIND_LABEL[item.kind] : "Course certificate"}</dd>
              </div>
              {item.kind && (
                <div>
                  <dt className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Includes</dt>
                  <dd className="mt-1 text-white">{track.courses.length} courses</dd>
                </div>
              )}
            </dl>
            <a
              href={verifyUrl(item.code, item.kind)}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-6 inline-flex h-10 items-center gap-2 rounded-full bg-[#004a77] px-5 text-sm font-medium text-[#c2e7ff] transition-colors hover:bg-[#005a92]"
            >
              <BadgeCheck className="size-4" />
              Verify on Coursera
              <ExternalLink className="size-3.5 opacity-70" />
            </a>
          </div>
        </section>

        {/* the programmes, then that programme's certificates */}
        <nav className="mt-5 flex shrink-0 gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] @3xl:px-8">
          {certificateTracks.map((t, i) => (
            <TrackTab key={t.id} track={t} active={i === trackIndex} onSelect={() => selectTrack(i)} />
          ))}
        </nav>
        <div className="flex shrink-0 items-center gap-3 px-4 pb-5 pt-3 @3xl:px-8">
          <button
            type="button"
            aria-label="Previous certificate"
            onClick={() => setItemIndex((i) => Math.max(i - 1, 0))}
            className="hidden size-9 shrink-0 place-items-center rounded-full bg-white/[0.08] text-white hover:bg-white/[0.16] @3xl:grid"
          >
            <ChevronLeft className="size-5" />
          </button>
          <div className="flex min-w-0 flex-1 gap-3 overflow-x-auto px-1 py-2 [scrollbar-width:none]">
            {items.map((it, i) => (
              <CertificateThumb key={it.code} item={it} active={it.code === item.code} onSelect={() => setItemIndex(i)} />
            ))}
          </div>
          <button
            type="button"
            aria-label="Next certificate"
            onClick={() => setItemIndex((i) => Math.min(i + 1, items.length - 1))}
            className="hidden size-9 shrink-0 place-items-center rounded-full bg-white/[0.08] text-white hover:bg-white/[0.16] @3xl:grid"
          >
            <ChevronRight className="size-5" />
          </button>
        </div>
      </div>
    </div>
  )
}

function ExperienceSite() {
  return <PortfolioSite topic="experience" />
}

function ProjectsSite() {
  return <PortfolioSite topic="projects" />
}

export const SCREEN_SITES = {
  experience: ExperienceSite,
  projects: ProjectsSite,
  certificates: CertificatesTV,
}
