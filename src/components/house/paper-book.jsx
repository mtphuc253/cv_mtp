"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import Image from "next/image"
import {
  Award,
  BadgeCheck,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  Facebook,
  Github,
  GraduationCap,
  Languages,
  Layers,
  Linkedin,
  Mail,
  MapPin,
  Medal,
  Phone,
  Trophy,
  Tv,
  User,
  Wrench,
} from "lucide-react"
import { TechIcon } from "@/components/chat/tech-chip"
import { useEdition } from "@/components/edition/edition-context"
import { certificateImage, plural, verifyUrl } from "@/data/certificates"
import { formatPeriod } from "@/lib/utils"
import { pageOwnsKey } from "./house-ui"

// The pages of an opened book: white paper laid exactly over the 3D spread (its place on the page comes from
// hero-book.jsx through `bookView`), turned like real pages: the leaf lifts at the outer edge, swings over the
// gutter and lands on the other side. On a portrait phone the book shows one leaf at a time.
//
// Each book is printed in its cover's colour (`INK`) and set like a printed book: a ruled running head, a title, a
// drop cap where a chapter opens, ruled tables and dotted leaders in place of boxes, the tools' own logos straight
// on the paper, and a ruled folio.

const PAGE_W = 460 // design width of one page, in CSS pixels; the page is scaled onto the book
const TURN_MS = 760

const INK = { about: "#1f3150", skills: "#7a2e22", education: "#24493a", contact: "#7d551a" }
const TEXT = "#3b342b"

// ------------------------------------------------------------------------------------------------ type

// The running head: which book you are in, in its ink. Like a printed book's, it sits at the outer side of the
// page: left on a left page, right on a right one.
function Running({ icon: Icon, ink, children }) {
  return (
    <p className="flex items-center gap-2 border-b border-[#e7dfcf] pb-2 font-serif text-[13px] italic group-data-[side=right]/page:justify-end" style={{ color: ink }}>
      <Icon className="size-3.5" />
      {children}
    </p>
  )
}

function Title({ children }) {
  return <h2 className="mt-6 font-serif text-[36px] font-semibold leading-[1.08] tracking-tight text-[#1f1b16]">{children}</h2>
}

function Section({ icon: Icon, ink, title }) {
  return (
    <h3 className="mt-7 flex items-center gap-2.5 font-serif text-[19px] font-semibold text-[#1f1b16]">
      <Icon className="size-[18px] shrink-0" style={{ color: ink }} />
      {title}
    </h3>
  )
}

function P({ children, className = "" }) {
  return <p className={`mt-3 text-pretty font-serif text-[15px] leading-[1.7] ${className}`} style={{ color: TEXT }}>{children}</p>
}

// The opening paragraph of a chapter, its first letter set large in the book's colour.
function DropCap({ ink, children }) {
  return (
    <p className="mt-3 text-pretty font-serif text-[15px] leading-[1.7]" style={{ color: TEXT }}>
      <span className="float-left mr-1.5 mt-1 font-serif text-[54px] font-semibold leading-[0.8]" style={{ color: ink }}>
        {children[0]}
      </span>
      {children.slice(1)}
    </p>
  )
}

// A dotted leader carrying the eye from a name to what goes with it.
const Leader = () => <span aria-hidden className="h-0 min-w-4 flex-1 translate-y-[3px] border-b border-dotted border-[#c4b597]" />

// A tool's own logo, straight on the paper. Tools without one show their `Icon` in the text's colour.
function Logo({ name, Icon, className }) {
  return (
    <span aria-hidden className="grid shrink-0 place-items-center">
      {Icon ? <Icon className={`text-[#3b342b] ${className}`} /> : <TechIcon name={name} onLight className={className} iconClassName="text-[#3b342b]" />}
    </span>
  )
}

// A table of tools: logo, name, and what it is for, lined up in columns.
function SkillTable({ items }) {
  return (
    <ul className="mt-4 divide-y divide-[#ebe4d6] border-y border-[#ddd2bd]">
      {items.map((item) => (
        <li key={item.name} className="grid grid-cols-[1.25rem_minmax(0,10.5rem)_minmax(0,1fr)] items-center gap-x-3 py-[7px]">
          <Logo name={item.name} Icon={item.icon} className="size-[18px]" />
          <span className="font-serif text-[15px] leading-snug text-[#2a241d]">{item.name}</span>
          <span className="text-[13px] leading-snug text-[#6f6556]">{item.note}</span>
        </li>
      ))}
    </ul>
  )
}

function IconList({ items, ink }) {
  return (
    <ul className="mt-3 space-y-2.5">
      {items.map(([Icon, text]) => (
        <li key={text} className="flex items-start gap-3 text-pretty font-serif text-[15px] leading-[1.55]" style={{ color: TEXT }}>
          <Icon className="mt-[3px] size-4 shrink-0" style={{ color: ink }} />
          {text}
        </li>
      ))}
    </ul>
  )
}

function LinkRow({ href, icon: Icon, ink, label, children, external = true }) {
  return (
    <a
      href={href}
      target={external ? "_blank" : undefined}
      rel={external ? "noopener noreferrer" : undefined}
      className="group flex items-center gap-3 border-b border-[#e7dfcf] py-3 font-serif text-[15px] text-[#2c261f] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#3b342b]"
    >
      <Icon className="size-4 shrink-0" style={{ color: ink }} />
      {label && <span className="w-[4.5rem] shrink-0 text-[14px] italic text-[#6f6556]">{label}</span>}
      <span className="min-w-0 truncate underline decoration-[#c4b597] underline-offset-4 group-hover:decoration-current">{children}</span>
    </a>
  )
}

// A tool is its name (the logo is found by name) or { name, icon } for one without a logo.
const toolItem = (t) => (typeof t === "string" ? { name: t } : t)

const tools = (names) => (
  <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
    {names.map(toolItem).map((t) => (
      <li key={t.name} className="flex items-center gap-1.5 text-[12.5px] font-medium text-[#3b342b]">
        <Logo name={t.name} Icon={t.icon} className="size-4" />
        {t.name}
      </li>
    ))}
  </ul>
)

// ----------------------------------------------------------------------------------------------- books

// Phuc's ways of working, each with the icon the edition gives it.
const workingList = ({ softSkills, copy }) => softSkills.map((skill, i) => [copy.softSkillIcons[i], skill])

const makeAbout = (edition) => {
  const { profile, copy } = edition
  const ink = INK.about
  const [front, back, ai] = copy.aboutSections
  const running = (
    <Running icon={User} ink={ink}>
      About me
    </Running>
  )
  return [
    [
      // the frontispiece: the portrait, then the name under it
      <div key="a1" className="flex h-full flex-col items-center justify-center text-center">
        <div className="border border-[#ddd2bd] bg-white p-2 shadow-[0_6px_18px_rgba(60,45,25,0.16)]">
          <div className="relative h-[248px] w-[186px] overflow-hidden">
            <Image src={profile.avatar} alt={profile.name} fill sizes="186px" className="object-cover object-[center_40%]" />
          </div>
        </div>
        <h1 className="mt-7 font-serif text-[33px] font-semibold tracking-tight text-[#1f1b16]">{profile.name}</h1>
        <p className="mt-1 font-serif text-[16px] italic" style={{ color: ink }}>
          {profile.role}
        </p>
        <p className="mt-2 inline-flex items-center gap-1.5 text-[13px] text-[#5c5346]">
          <MapPin className="size-3.5" />
          {profile.location}
        </p>
        <span aria-hidden className="mt-7 h-px w-14 shrink-0" style={{ background: ink }} />
        <p className="mt-5 max-w-[300px] font-serif text-[16px] italic leading-relaxed text-[#4a4236]">“{profile.maxim}”</p>
      </div>,
      <div key="a2">
        {running}
        <Title>Hello, I&apos;m {profile.shortName}.</Title>
        <DropCap ink={ink}>{profile.summary}</DropCap>
        <h3 className="mt-7 font-serif text-[17px] font-semibold text-[#1f1b16]">At a glance</h3>
        <ul className="mt-2 divide-y divide-[#e7dfcf] border-y border-[#e7dfcf]">
          {copy.aboutGlance.map(([Icon, label, names]) => (
            <li key={label} className="grid grid-cols-[8.25rem_repeat(3,minmax(0,1fr))] items-center gap-x-2 py-3">
              <span className="flex items-center gap-2 font-serif text-[14px] leading-tight text-[#2a241d]">
                <Icon className="size-4 shrink-0" style={{ color: ink }} />
                {label}
              </span>
              {names.map(toolItem).map((t) => (
                <span key={t.name} className="flex flex-col items-center gap-1.5 text-center text-[12.5px] font-medium leading-tight text-[#3b342b]">
                  <Logo name={t.name} Icon={t.icon} className="size-[22px]" />
                  {t.name}
                </span>
              ))}
            </li>
          ))}
        </ul>
      </div>,
    ],
    [
      <div key="a3">
        {running}
        <Section icon={front.icon} ink={ink} title={front.title} />
        <P>{front.text}</P>
        {tools(front.tools)}
        <Section icon={back.icon} ink={ink} title={back.title} />
        <P>{back.text}</P>
        {tools(back.tools)}
      </div>,
      <div key="a4">
        {running}
        <Section icon={ai.icon} ink={ink} title={ai.title} />
        <P>{ai.text}</P>
        {tools(ai.tools)}
        <Section icon={User} ink={ink} title="How I work" />
        <IconList ink={ink} items={workingList(edition)} />
        {profile.cvUrl && (
          <div className="mt-4 border-t border-[#e7dfcf]">
            <LinkRow href={profile.cvUrl} icon={Download} ink={ink}>
              Download my résumé (PDF)
            </LinkRow>
          </div>
        )}
      </div>,
    ],
  ]
}

// One leaf a group of tools (src/data/stack.js), after an opener with the contents; the book always ends on a
// full spread, so an odd page count gets a closing endpaper.
const makeSkills = (edition) => {
  const { copy, stack, english, certificates } = edition
  const ink = INK.skills
  const { groups: stackGroups, toolCount } = stack
  const extras = copy.stackExtras
  const running = (where) => (
    <Running icon={Wrench} ink={ink}>
      {where}
    </Running>
  )
  const groupPage = (g) => (
    <div key={g.id}>
      {running(g.area)}
      <h2 className="mt-6 flex items-center gap-2.5 font-serif text-[24px] font-semibold leading-tight tracking-tight text-[#1f1b16]">
        <g.icon className="size-[22px] shrink-0" style={{ color: ink }} />
        {g.title}
      </h2>
      <SkillTable items={g.items} />
    </div>
  )

  // the contents, gathered under their parts, each entry with the page it opens on
  const entries = [
    ...stackGroups.map((g) => ({ part: g.area, icon: g.icon, title: g.title })),
    { part: "More", icon: Wrench, title: "Also in the kit" },
    { part: "More", icon: Languages, title: "Languages & learning" },
  ].map((entry, i) => ({ ...entry, page: i + 2 }))
  const parts = [...new Set(entries.map((e) => e.part))]

  const pages = [
    <div key="s-open">
      {running("Skills")}
      <Title>The toolbox</Title>
      <DropCap ink={ink}>{copy.skillsOpener(toolCount + extras.length)}</DropCap>
      {/* the contents as a table: the part at the left, its pages beside it */}
      <div className="mt-5 divide-y divide-[#ebe4d6] border-y border-[#ddd2bd]">
        {parts.map((part) => (
          <div key={part} className="grid grid-cols-[5rem_minmax(0,1fr)] gap-x-3 py-2">
            <p className="font-serif text-[14px] italic leading-6" style={{ color: ink }}>
              {part}
            </p>
            <ol>
              {entries
                .filter((e) => e.part === part)
                .map(({ icon: Icon, title, page }) => (
                  <li key={title} className="flex items-center gap-2.5 font-serif text-[14px] leading-6 text-[#2a241d]">
                    <Icon className="size-3.5 shrink-0" style={{ color: ink }} />
                    <span>{title}</span>
                    <Leader />
                    <span className="tabular-nums text-[#6f6556]">{page}</span>
                  </li>
                ))}
            </ol>
          </div>
        ))}
      </div>
    </div>,
    ...stackGroups.map(groupPage),
    <div key="s-extra">
      {running("More")}
      <Section icon={Wrench} ink={ink} title="Also in the kit" />
      <SkillTable items={extras} />
      <Section icon={User} ink={ink} title="Ways of working" />
      <IconList ink={ink} items={workingList(edition)} />
    </div>,
    <div key="s-learn">
      {running("More")}
      <Section icon={Languages} ink={ink} title={english.title} />
      <P>{english.points[0]}</P>
      <Section icon={Award} ink={ink} title="Always learning" />
      <P>{copy.learning(certificates.certificateCount)}</P>
      <p className="mt-6 flex items-start gap-3 font-serif text-[14px] italic text-[#5c5346]">
        <Tv className="mt-0.5 size-4 shrink-0" style={{ color: ink }} />
        Every certificate is on the TV in the corner of the&nbsp;room.
      </p>
    </div>,
  ]
  if (pages.length % 2)
    pages.push(
      <div key="s-end" className="flex h-full items-center justify-center">
        <p className="font-serif text-[16px] italic text-[#6f6556]">Fin.</p>
      </div>,
    )
  const spreads = []
  for (let i = 0; i < pages.length; i += 2) spreads.push([pages[i], pages[i + 1]])
  return spreads
}

const makeEducation = ({ education, projects, certificates }) => {
  const ink = INK.education
  const { tracks: certificateTracks, programmeCount, courseCount } = certificates
  const capstone = projects.find((p) => p.capstone)
  const programmes = certificateTracks.filter((t) => t.kind)
  const others = certificateTracks.filter((t) => !t.kind)
  const running = (
    <Running icon={GraduationCap} ink={ink}>
      Education
    </Running>
  )
  const trackList = (tracks) => (
    <ul className="mt-2">
      {tracks.map((t) => {
        const Icon = t.icon
        return (
          <li key={t.id} className="flex gap-3 border-b border-[#e7dfcf] py-2.5">
            <Icon className="mt-0.5 size-4 shrink-0" style={{ color: ink }} />
            <span className="min-w-0">
              <span className="block font-serif text-[14.5px] leading-snug text-[#2a241d]">{t.title}</span>
              <span className="mt-0.5 block text-[12px] text-[#6f6556]">
                {t.org}, {t.kind ? t.date : `${t.courses.length} courses, ${t.year}`}
              </span>
            </span>
          </li>
        )
      })}
    </ul>
  )
  const series = (
    <>
      <Section icon={Layers} ink={ink} title="Course series" />
      {trackList(others)}
      <p className="mt-6 flex items-start gap-3 font-serif text-[14px] italic text-[#5c5346]">
        <Tv className="mt-0.5 size-4 shrink-0" style={{ color: ink }} />
        Turn on the TV in the corner to see every certificate.
      </p>
    </>
  )
  // without a programme certificate to list, the series move up a page and the next one shows the certificates
  const sheet = (
    <>
      <Section icon={BadgeCheck} ink={ink} title="The certificates" />
      {others.map((t) => (
        <div key={t.id} className="mt-4">
          <p className="font-serif text-[13px] italic text-[#6f6556]">{t.title}</p>
          <ul className="mt-1.5 grid grid-cols-4 gap-2">
            {t.courses.map((c) => (
              <li key={c.code}>
                <a
                  href={verifyUrl(c.code)}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={c.title}
                  className="block border border-[#ddd2bd] bg-white p-0.5 transition-colors hover:border-[#8a7c62] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#3b342b]"
                >
                  <Image src={certificateImage(c.code, true)} alt={`${c.title} certificate`} width={480} height={371} sizes="96px" className="h-auto w-full" />
                </a>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <p className="mt-4 font-serif text-[13px] italic text-[#6f6556]">Each one opens its verification page on Coursera.</p>
    </>
  )
  const facts = [
    [CalendarDays, "Years", formatPeriod(education.period)],
    [Award, "GPA", education.gpa],
    [MapPin, "Where", education.location],
  ]
  return [
    [
      <div key="e1">
        {running}
        <div className="mt-10 text-center">
          <GraduationCap className="mx-auto size-10" style={{ color: ink }} />
          <h2 className="mt-5 font-serif text-[29px] font-semibold leading-tight text-[#1f1b16]">{education.degree}</h2>
          <p className="mt-2 font-serif text-[18px] italic" style={{ color: ink }}>
            {education.school}
          </p>
        </div>
        <dl className="mt-9 divide-y divide-[#e7dfcf] border-y border-[#e7dfcf]">
          {facts.map(([Icon, term, value]) => (
            <div key={term} className="flex items-center gap-3 py-3">
              <Icon className="size-4 shrink-0" style={{ color: ink }} />
              <dt className="w-14 font-serif text-[14px] italic text-[#6f6556]">{term}</dt>
              <dd className="font-serif text-[15px] text-[#2c261f]">{value}</dd>
            </div>
          ))}
        </dl>
      </div>,
      <div key="e2">
        {running}
        <Section icon={Medal} ink={ink} title="Highlights" />
        <IconList ink={ink} items={education.highlights.map((h, i) => [i ? Trophy : Medal, h])} />
        {capstone && (
          <>
            <Section icon={Trophy} ink={ink} title="Capstone project" />
            <p className="mt-3 font-serif text-[16px] font-semibold text-[#2c261f]">{capstone.title}</p>
            <P className="!mt-1">{capstone.subtitle}.</P>
            <div className="mt-3 border border-[#ddd2bd] bg-white p-1.5">
              <div className="relative aspect-video overflow-hidden">
                <Image src={capstone.images[0]} alt={`${capstone.title} screen`} fill sizes="400px" className="object-cover object-top" />
              </div>
            </div>
          </>
        )}
      </div>,
    ],
    [
      <div key="e3">
        {running}
        <Title>Always learning</Title>
        <P>
          {programmeCount > 0 && `${plural(programmeCount, "programme certificate")} and `}
          {plural(courseCount, "course certificate")} from Coursera, earned alongside university.
        </P>
        {programmes.length > 0 ? (
          <>
            <Section icon={BadgeCheck} ink={ink} title={programmes.length === 1 ? "Programme completed" : "Programmes completed"} />
            {trackList(programmes)}
          </>
        ) : (
          series
        )}
      </div>,
      <div key="e4">
        {running}
        {programmes.length > 0 ? series : sheet}
      </div>,
    ],
  ]
}

// the last part of a profile's address: its handle
const handle = (url) => url.split("/").filter(Boolean).pop()

const makeContact = ({ profile }) => {
  const ink = INK.contact
  const running = (
    <Running icon={Mail} ink={ink}>
      Contact
    </Running>
  )
  return [
    [
      <div key="c1">
        {running}
        <Title>Let&apos;s talk.</Title>
        <DropCap ink={ink}>The quickest way to reach me is by email. I&apos;m based in Ho Chi Minh City; write, call or find me on GitHub, LinkedIn or Facebook.</DropCap>
        <div className="mt-4 border-t border-[#e7dfcf]">
          <LinkRow href={`mailto:${profile.email}`} icon={Mail} ink={ink} label="Email" external={false}>
            {profile.email}
          </LinkRow>
          <LinkRow href={profile.phoneHref} icon={Phone} ink={ink} label="Phone" external={false}>
            {profile.phone}
          </LinkRow>
          <LinkRow href={`https://maps.google.com/?q=${encodeURIComponent(profile.location)}`} icon={MapPin} ink={ink} label="Based in">
            {profile.location}
          </LinkRow>
        </div>
      </div>,
      <div key="c2" className="flex h-full flex-col">
        {running}
        <h3 className="mt-6 font-serif text-[19px] font-semibold text-[#1f1b16]">Find me online</h3>
        <div className="mt-3 border-t border-[#e7dfcf]">
          <LinkRow href={profile.socials.github} icon={Github} ink={ink} label="GitHub">
            {handle(profile.socials.github)}
          </LinkRow>
          <LinkRow href={profile.socials.linkedin} icon={Linkedin} ink={ink} label="LinkedIn">
            in/{handle(profile.socials.linkedin)}
          </LinkRow>
          <LinkRow href={profile.socials.facebook} icon={Facebook} ink={ink} label="Facebook">
            {handle(profile.socials.facebook)}
          </LinkRow>
          {profile.cvUrl && (
            <LinkRow href={profile.cvUrl} icon={Download} ink={ink} label="Résumé">
              Download (PDF)
            </LinkRow>
          )}
        </div>
        <p className="mt-auto text-right font-serif text-[26px] italic" style={{ color: ink }}>
          {profile.shortName}
        </p>
      </div>,
    ],
  ]
}

// The pages of each book, for the edition the room shows.
const bookPages = (edition) => ({
  about: makeAbout(edition),
  skills: makeSkills(edition),
  education: makeEducation(edition),
  contact: makeContact(edition),
})

// ------------------------------------------------------------------------------------------------ paper

function Page({ side, number, children }) {
  // the gutter darkens towards the spine, the outer edge a touch
  const shade =
    side === "left"
      ? "linear-gradient(to left, rgba(80,60,30,0.16), rgba(80,60,30,0) 9%), linear-gradient(to right, rgba(80,60,30,0.05), rgba(80,60,30,0) 4%)"
      : "linear-gradient(to right, rgba(80,60,30,0.16), rgba(80,60,30,0) 9%), linear-gradient(to left, rgba(80,60,30,0.05), rgba(80,60,30,0) 4%)"
  return (
    <div data-side={side} className="group/page relative h-full w-full overflow-hidden bg-[#fdfbf6]" style={{ backgroundImage: shade }}>
      {/* the text block ends above the folio's rule; anything longer scrolls inside it */}
      <div className={`absolute inset-x-0 bottom-11 top-0 overflow-y-auto px-11 pb-1 pt-10 ${side === "left" ? "pr-12" : "pl-12"}`}>{children}</div>
      {number != null && (
        <>
          <span aria-hidden className={`pointer-events-none absolute bottom-9 h-px bg-[#e7dfcf] ${side === "left" ? "left-11 right-12" : "left-12 right-11"}`} />
          <span className={`pointer-events-none absolute bottom-3.5 font-serif text-[12px] text-[#6f6556] ${side === "left" ? "left-11" : "right-11"}`}>{number}</span>
        </>
      )}
    </div>
  )
}

export function PaperBook({ topic, bookView, onClose }) {
  const edition = useEdition()
  const spreads = useMemo(() => bookPages(edition)[topic] ?? [], [edition, topic])
  const box = useRef(null)
  const inner = useRef(null)
  const [ready, setReady] = useState(false)
  const [single, setSingle] = useState(false)
  const [page, setPage] = useState(0) // the first page in view, so turning the phone round keeps your place
  const [turn, setTurn] = useState(null) // { from, to, dir, single }
  const pages = spreads.flat()
  const count = single ? pages.length : spreads.length
  const at = single ? page : Math.floor(page / 2) // counted in leaves on a phone, in spreads elsewhere
  const turning = turn?.single === single ? turn : null // a leaf in the air is dropped if the layout changes

  // Follow the spread on the page every frame (it is still while you read, but follows a resize).
  useEffect(() => {
    let raf
    const readyRef = { current: false }
    const singleRef = { current: false }
    const tick = () => {
      const v = bookView.current
      const b = box.current
      const i = inner.current
      const ok = v.ready && v.id === topic && v.width > 40
      if (ok !== readyRef.current) {
        readyRef.current = ok
        setReady(ok)
      }
      if (v.single !== singleRef.current) {
        singleRef.current = Boolean(v.single)
        setSingle(Boolean(v.single))
      }
      if (b && i && ok) {
        let { left, top, width, height } = v
        if (v.single) {
          // one leaf, centred where the spread's right page would be on a wide screen
          width = Math.min(width / 2, window.innerWidth - 24)
          left = (window.innerWidth - width) / 2
        }
        const pageW = v.single ? width : width / 2
        const scale = pageW / PAGE_W
        b.style.left = `${left}px`
        b.style.top = `${top}px`
        b.style.width = `${width}px`
        b.style.height = `${height}px`
        i.style.width = `${(v.single ? 1 : 2) * PAGE_W}px`
        i.style.height = `${height / scale}px`
        i.style.transform = `scale(${scale})`
      }
      raf = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(raf)
  }, [bookView, topic])

  const go = useCallback(
    (dir) => {
      if (turn) return
      const to = at + dir
      if (to < 0 || to >= count) return
      setTurn({ from: at, to, dir, single })
      setTimeout(() => {
        setPage(single ? to : to * 2)
        setTurn(null)
      }, TURN_MS)
    },
    [at, count, single, turn],
  )

  useEffect(() => {
    // the arrows, or A and D, turn the pages
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || pageOwnsKey(e)) return
      if (e.code === "ArrowRight" || e.code === "KeyD") go(1)
      else if (e.code === "ArrowLeft" || e.code === "KeyA") go(-1)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [go])

  const spreadOf = (k) => spreads[k] ?? [null, null]
  const num = (k, side) => k * 2 + (side === "left" ? 1 : 2)

  let body
  if (single) {
    const k = turning ? turning.to : at
    body = (
      <div key={k} className="h-full w-full animate-[fadeIn_.35s_ease-out]">
        <Page side="right" number={k + 1}>
          {pages[k]}
        </Page>
      </div>
    )
  } else {
    const from = spreadOf(turning ? turning.from : at)
    const to = spreadOf(turning ? turning.to : at)
    const fwd = turning?.dir > 0
    const leftBase = turning ? (fwd ? from[0] : to[0]) : from[0]
    const rightBase = turning ? (fwd ? to[1] : from[1]) : from[1]
    const leftNum = turning ? (fwd ? num(turning.from, "left") : num(turning.to, "left")) : num(at, "left")
    const rightNum = turning ? (fwd ? num(turning.to, "right") : num(turning.from, "right")) : num(at, "right")
    body = (
      <div className="relative flex h-full w-full [perspective:2600px]">
        <div className="h-full w-1/2">
          <Page side="left" number={leftNum}>
            {leftBase}
          </Page>
        </div>
        <div className="h-full w-1/2">
          <Page side="right" number={rightNum}>
            {rightBase}
          </Page>
        </div>
        {turning && (
          <div
            className={`absolute top-0 h-full w-1/2 [transform-style:preserve-3d] ${fwd ? "left-1/2 origin-left animate-[leafForward_760ms_cubic-bezier(.45,.05,.3,1)_forwards]" : "left-0 origin-right animate-[leafBack_760ms_cubic-bezier(.45,.05,.3,1)_forwards]"}`}
          >
            <div className="absolute inset-0 [backface-visibility:hidden]">
              <Page side={fwd ? "right" : "left"} number={fwd ? num(turning.from, "right") : num(turning.from, "left")}>
                {fwd ? from[1] : from[0]}
              </Page>
              <div className="pointer-events-none absolute inset-0 animate-[leafShade_760ms_ease-in-out_forwards] bg-gradient-to-r from-black/0 to-black/25" />
            </div>
            <div className="absolute inset-0 [backface-visibility:hidden] [transform:rotateY(180deg)]">
              <Page side={fwd ? "left" : "right"} number={fwd ? num(turning.to, "left") : num(turning.to, "right")}>
                {fwd ? to[0] : to[1]}
              </Page>
            </div>
          </div>
        )}
      </div>
    )
  }

  // an arrow at the end of the book dims but keeps taking the tap, so it never falls through and closes the book
  const btn =
    "grid size-11 place-items-center rounded-full border border-white/15 bg-black/55 text-white shadow-lg backdrop-blur-md transition-colors hover:bg-black/80 disabled:cursor-default disabled:opacity-35 disabled:hover:bg-black/55"
  return (
    <>
      <div
        ref={box}
        aria-label={`${topic} book`}
        className={`absolute overflow-hidden transition-opacity duration-300 ${ready ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"}`}
      >
        <div ref={inner} className="origin-top-left">
          {body}
        </div>
      </div>
      {ready && (
        <div className="pointer-events-none absolute inset-x-0 bottom-5 flex items-center justify-center gap-4">
          {count > 1 && (
            <div className="pointer-events-auto flex items-center gap-2">
              <button type="button" className={btn} onClick={() => go(-1)} disabled={at === 0} aria-label="Previous page">
                <ChevronLeft className="size-5" />
              </button>
              <span className="rounded-full bg-black/55 px-3 py-1.5 text-xs tabular-nums text-white/85 backdrop-blur-md">
                {(turning ? turning.to : at) + 1} / {count}
              </span>
              <button type="button" className={btn} onClick={() => go(1)} disabled={at >= count - 1} aria-label="Next page">
                <ChevronRight className="size-5" />
              </button>
            </div>
          )}
          <button type="button" onClick={onClose} className="pointer-events-auto rounded-full border border-white/15 bg-black/55 px-4 py-2.5 text-xs font-medium text-white backdrop-blur-md hover:bg-black/80">
            Close the book
          </button>
        </div>
      )}
    </>
  )
}
