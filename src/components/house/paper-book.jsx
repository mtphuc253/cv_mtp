"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import Image from "next/image"
import {
  Award,
  BadgeCheck,
  Bot,
  Brain,
  Briefcase,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  Facebook,
  GitBranch,
  Github,
  GraduationCap,
  Languages,
  Layers,
  Linkedin,
  Mail,
  MapPin,
  Medal,
  Monitor,
  Phone,
  Quote,
  Server,
  Sparkles,
  Trophy,
  Tv,
  Wrench,
} from "lucide-react"
import { TechIcon } from "@/components/chat/tech-chip"
import { certificateCount, certificateTracks, courseCount, plural, programmeCount } from "@/data/certificates"
import { education, english, profile, projects, softSkills } from "@/data/profile"
import { stackGroups, toolCount } from "@/data/stack"
import { Monogram } from "./monogram"
import { pageOwnsKey } from "./house-ui"

// The pages of an opened book: white paper laid exactly over the 3D spread (its place on the page comes from
// hero-book.jsx through `bookView`), turned like real pages: the leaf lifts at the outer edge, swings over the
// gutter and lands on the other side. On a portrait phone the book shows one leaf at a time.
//
// Each book is printed in its cover's colour (`INK`): running heads with an icon, a chapter opener with a
// drop cap, logo tiles for the tools, ornaments between sections.

const PAGE_W = 460 // design width of one page, in CSS pixels; the page is scaled onto the book
const TURN_MS = 760

const INK = { about: "#1f3150", skills: "#7a2e22", education: "#24493a", contact: "#9a6a22" }
const GOLD = "#b08d4a"
const TEXT = "#3b342b"

// ------------------------------------------------------------------------------------------------ type

function Running({ icon: Icon, ink, children }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="grid size-6 place-items-center rounded-full text-white" style={{ background: ink }}>
        <Icon className="size-3.5" />
      </span>
      <span className="text-[10px] font-semibold uppercase tracking-[0.28em] text-[#9a8f7d]">{children}</span>
      <span className="h-px flex-1 bg-[#e2d8c6]" />
    </div>
  )
}

function Chapter({ number, ink, children }) {
  return (
    <div className="mt-6">
      <p className="font-serif text-[13px] italic" style={{ color: ink }}>
        Chapter {number}
      </p>
      <h2 className="mt-1 font-serif text-[31px] font-semibold leading-[1.1] tracking-tight text-[#1f1b16]">{children}</h2>
    </div>
  )
}

function Section({ icon: Icon, ink, title, aside }) {
  return (
    <div className="mt-6 flex items-center gap-2.5">
      <span className="grid size-8 place-items-center rounded-lg text-white shadow-[0_2px_6px_rgba(60,45,25,0.25)]" style={{ background: ink }}>
        <Icon className="size-4" />
      </span>
      <h3 className="font-serif text-[19px] font-semibold text-[#1f1b16]">{title}</h3>
      {aside && <span className="ml-auto text-[11px] font-semibold uppercase tracking-[0.16em] text-[#a0957f]">{aside}</span>}
    </div>
  )
}

function P({ children, className = "" }) {
  return <p className={`mt-3 font-serif text-[15px] leading-[1.7] ${className}`} style={{ color: TEXT }}>{children}</p>
}

// The opening paragraph of a chapter, its first letter set large in the book's colour.
function DropCap({ ink, children }) {
  return (
    <p className="mt-4 font-serif text-[15px] leading-[1.7]" style={{ color: TEXT }}>
      <span className="float-left mr-2 mt-1 font-serif text-[46px] font-semibold leading-[0.8]" style={{ color: ink }}>
        {children[0]}
      </span>
      {children.slice(1)}
    </p>
  )
}

function Ornament({ ink = GOLD, className = "mt-6" }) {
  return (
    <div className={`flex items-center justify-center gap-3 ${className}`} aria-hidden>
      <span className="h-px w-14 bg-gradient-to-r from-transparent to-[#c9b48a]" />
      <span className="size-1.5 rotate-45" style={{ background: ink }} />
      <span className="size-2.5 rotate-45 border" style={{ borderColor: ink }} />
      <span className="size-1.5 rotate-45" style={{ background: ink }} />
      <span className="h-px w-14 bg-gradient-to-l from-transparent to-[#c9b48a]" />
    </div>
  )
}

// A tool's logo on a dark tile, so white and coloured logos both read on the paper. Tools without a logo file
// show their own `Icon` instead.
function LogoTile({ name, Icon, size = "size-10", icon = "size-5" }) {
  return (
    <span className={`grid ${size} shrink-0 place-items-center rounded-lg bg-gradient-to-br from-[#2b241d] to-[#40352a] shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_2px_5px_rgba(40,30,20,0.25)]`}>
      {Icon ? <Icon className={`${icon} text-[#f0dcb0]`} /> : <TechIcon name={name} className={icon} iconClassName="text-[#f0dcb0]" />}
    </span>
  )
}

function SkillTile({ item }) {
  return (
    <li className="flex items-center gap-2.5 rounded-xl border border-[#e7dfcf] bg-white/75 p-2 shadow-[0_1px_0_rgba(80,60,30,0.05)]">
      <LogoTile name={item.name} Icon={item.icon} />
      <span className="min-w-0">
        <span className="block text-[13px] font-semibold leading-tight text-[#2a241d]">{item.name}</span>
        <span className="mt-0.5 block text-[11px] leading-tight text-[#8a7f70]">{item.note}</span>
      </span>
    </li>
  )
}

function IconList({ items, ink }) {
  return (
    <ul className="mt-3 space-y-2.5">
      {items.map(([Icon, text]) => (
        <li key={text} className="flex items-start gap-3 font-serif text-[15px] leading-[1.55]" style={{ color: TEXT }}>
          <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border" style={{ borderColor: ink, color: ink }}>
            <Icon className="size-3.5" />
          </span>
          {text}
        </li>
      ))}
    </ul>
  )
}

function LinkRow({ href, icon: Icon, ink, children, external = true }) {
  return (
    <a
      href={href}
      target={external ? "_blank" : undefined}
      rel={external ? "noopener noreferrer" : undefined}
      className="mt-2.5 flex items-center gap-3 rounded-xl border border-[#e4dccd] bg-white/70 px-3 py-2 text-[14px] text-[#2c261f] transition-colors hover:border-[#b99b62] hover:bg-white"
    >
      <span className="grid size-8 shrink-0 place-items-center rounded-lg text-white" style={{ background: ink }}>
        <Icon className="size-4" />
      </span>
      <span className="min-w-0 truncate">{children}</span>
    </a>
  )
}

const tools = (...names) => (
  <div className="mt-3 flex gap-1.5">
    {names.map((n) => (
      <LogoTile key={n} name={n} size="size-8" icon="size-4" />
    ))}
  </div>
)

// ----------------------------------------------------------------------------------------------- books

const ABOUT = (() => {
  const ink = INK.about
  return [
    [
      <div key="a1" className="flex h-full flex-col items-center justify-center text-center">
        <div className="rounded-full p-1.5" style={{ boxShadow: `0 0 0 1.5px ${GOLD}` }}>
          <div className="relative size-32 overflow-hidden rounded-full shadow-[0_6px_24px_rgba(60,45,25,0.3)]" style={{ boxShadow: `0 0 0 4px ${ink}` }}>
            <Image src={profile.avatar} alt={profile.name} fill sizes="128px" className="object-cover object-[center_40%]" />
          </div>
        </div>
        <h1 className="mt-6 font-serif text-[33px] font-semibold tracking-tight text-[#1f1b16]">{profile.name}</h1>
        <p className="mt-1 text-[12px] font-semibold uppercase tracking-[0.24em]" style={{ color: GOLD }}>
          {profile.role}
        </p>
        <p className="mt-3 inline-flex items-center gap-1.5 text-[13.5px] text-[#5c5346]">
          <MapPin className="size-3.5" />
          {profile.location}
        </p>
        <div className="mt-6 flex gap-2">
          {[
            [Briefcase, "3 years shipping"],
            [Layers, "Full-stack"],
            [Sparkles, "AI-first"],
          ].map(([Icon, label]) => (
            <span key={label} className="inline-flex items-center gap-1.5 rounded-full border border-[#dcd2bf] bg-white/70 px-2.5 py-1 text-[11.5px] font-medium text-[#4a4236]">
              <Icon className="size-3.5" style={{ color: ink }} />
              {label}
            </span>
          ))}
        </div>
        <Ornament />
        <Quote className="mt-5 size-5" style={{ color: GOLD }} />
        <p className="mt-2 max-w-[310px] font-serif text-[16.5px] italic leading-relaxed text-[#4a4236]">{profile.maxim}</p>
      </div>,
      <div key="a2">
        <Running icon={Sparkles} ink={ink}>
          About me
        </Running>
        <Chapter number="I" ink={ink}>
          Hello, I&apos;m {profile.shortName}.
        </Chapter>
        <DropCap ink={ink}>{profile.summary}</DropCap>
        <p className="mt-5 text-[10px] font-semibold uppercase tracking-[0.24em] text-[#9a8f7d]">At a glance</p>
        <ul className="mt-2 divide-y divide-[#eae2d3] rounded-xl border border-[#e7dfcf] bg-white/70">
          {[
            [Monitor, "Front-end", ["ReactJS", "Next.js", "TypeScript"]],
            [Server, "Back-end & data", ["Node.js", "Python", "PostgreSQL"]],
            [Bot, "AI & automation", ["OpenAI API", "Claude", "MCP"]],
          ].map(([Icon, label, names]) => (
            <li key={label} className="flex items-center gap-3 px-3 py-2">
              <Icon className="size-4 shrink-0" style={{ color: ink }} />
              <span className="flex-1 text-[13.5px] font-semibold text-[#2a241d]">{label}</span>
              {names.map((n) => (
                <LogoTile key={n} name={n} size="size-7" icon="size-3.5" />
              ))}
            </li>
          ))}
        </ul>
      </div>,
    ],
    [
      <div key="a3">
        <Running icon={Sparkles} ink={ink}>
          About me
        </Running>
        <Section icon={Monitor} ink={ink} title="On the front end" />
        <P>{profile.frontend}</P>
        {tools("ReactJS", "Next.js", "TypeScript", "TanStack Query", "Zustand", "Astro")}
        <Section icon={Server} ink={ink} title="On the back end" />
        <P>{profile.backend}</P>
        {tools("Node.js", "Express.js", "Python", "JWT", "PostgreSQL", "Redis")}
      </div>,
      <div key="a4">
        <Running icon={Sparkles} ink={ink}>
          About me
        </Running>
        <Section icon={Bot} ink={ink} title="With AI" />
        <P>{profile.ai}</P>
        {tools("OpenAI API", "Gemini", "Claude", "MCP", "Claude Code")}
        <Section icon={Brain} ink={ink} title="How I work" />
        <IconList
          ink={ink}
          items={[
            [Brain, softSkills[0]],
            [Sparkles, softSkills[1]],
            [GitBranch, softSkills[2]],
          ]}
        />
        <LinkRow href={profile.cvUrl} icon={Download} ink={ink}>
          Download my résumé (PDF)
        </LinkRow>
      </div>,
    ],
  ]
})()

// One leaf a group of tools (src/data/stack.js), after an opener with the contents; the book always ends on a
// full spread, so an odd page count gets a closing endpaper.
const SKILLS = (() => {
  const ink = INK.skills
  const extras = [
    { name: "Git", note: "Version control" },
    { name: "Cloudinary", note: "Media" },
    { name: "Lefthook", note: "Git hooks", icon: GitBranch },
    { name: "AI-assisted development", note: "Every day" },
  ]
  const groupPage = (g) => (
    <div key={g.id}>
      <Running icon={Wrench} ink={ink}>
        Skills · {g.area}
      </Running>
      <Section icon={g.icon} ink={ink} title={g.title} aside={`${g.items.length} tools`} />
      <ul className="mt-4 grid grid-cols-2 gap-2">
        {g.items.map((item) => (
          <SkillTile key={item.name} item={item} />
        ))}
      </ul>
    </div>
  )
  const contents = [...stackGroups.map((g) => [g.icon, g.title, g.area]), [Wrench, "Also in the kit", "More"], [Languages, "Languages & learning", "More"]]
  const pages = [
    <div key="s-open">
      <Running icon={Wrench} ink={ink}>
        Skills
      </Running>
      <Chapter number="II" ink={ink}>
        The toolbox
      </Chapter>
      <DropCap ink={ink}>{`These ${toolCount + extras.length} tools ship web products end to end: the interface, the data and the AI behind it.`}</DropCap>
      <p className="mt-5 text-[10px] font-semibold uppercase tracking-[0.24em] text-[#9a8f7d]">Contents</p>
      <ol className="mt-2 space-y-1.5">
        {contents.map(([Icon, title, area], i) => (
          <li key={title} className="flex items-center gap-2.5 font-serif text-[14px] text-[#2a241d]">
            <Icon className="size-3.5 shrink-0" style={{ color: ink }} />
            <span>{title}</span>
            <span className="text-[10px] font-sans font-semibold uppercase tracking-[0.14em] text-[#a99d86]">{area}</span>
            <span className="mb-1 flex-1 border-b border-dotted border-[#c9bca3]" />
            <span className="tabular-nums text-[#8a7f70]">{i + 2}</span>
          </li>
        ))}
      </ol>
    </div>,
    ...stackGroups.map(groupPage),
    <div key="s-extra">
      <Running icon={Wrench} ink={ink}>
        Skills
      </Running>
      <Section icon={Wrench} ink={ink} title="Also in the kit" aside={`${extras.length} tools`} />
      <ul className="mt-4 grid grid-cols-2 gap-2">
        {extras.map((item) => (
          <SkillTile key={item.name} item={item} />
        ))}
      </ul>
      <Section icon={Brain} ink={ink} title="Ways of working" />
      <IconList
        ink={ink}
        items={[
          [Brain, softSkills[0]],
          [Sparkles, softSkills[1]],
          [GitBranch, softSkills[2]],
        ]}
      />
    </div>,
    <div key="s-learn">
      <Running icon={Wrench} ink={ink}>
        Skills
      </Running>
      <Section icon={Languages} ink={ink} title={english.title} />
      <P>{english.points[0]}</P>
      <Section icon={Award} ink={ink} title="Always learning" />
      <P>
        {certificateCount} certificates on Coursera, from UX research and design to project management, software development
        processes and academic writing.
      </P>
      <div className="mt-4 flex items-center gap-3 rounded-xl border border-dashed border-[#cdbf9f] bg-[#f8f3e8] px-3.5 py-3 text-[13px] text-[#5c5346]">
        <Tv className="size-5 shrink-0" style={{ color: ink }} />
        Every certificate is on the TV in the corner of the room.
      </div>
    </div>,
  ]
  if (pages.length % 2)
    pages.push(
      <div key="s-end" className="flex h-full flex-col items-center justify-center">
        <Ornament ink={ink} className="" />
        <p className="mt-4 font-serif text-[16px] italic text-[#8a7f70]">Fin.</p>
      </div>,
    )
  const spreads = []
  for (let i = 0; i < pages.length; i += 2) spreads.push([pages[i], pages[i + 1]])
  return spreads
})()

const capstone = projects.find((p) => p.capstone)

const EDUCATION = (() => {
  const ink = INK.education
  const programmes = certificateTracks.filter((t) => t.kind)
  const others = certificateTracks.filter((t) => !t.kind)
  const track = (t) => {
    const Icon = t.icon
    return (
      <li key={t.id} className="flex gap-3 rounded-xl border border-[#e7dfcf] bg-white/70 p-2.5">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg text-white" style={{ background: ink }}>
          <Icon className="size-4" />
        </span>
        <span className="min-w-0">
          <span className="block text-[13.5px] font-semibold leading-snug text-[#2a241d]">{t.title}</span>
          <span className="mt-0.5 block text-[11.5px] text-[#8a7f70]">
            {t.org} · {t.kind ? t.date : `${t.courses.length} courses, ${t.year}`}
          </span>
        </span>
      </li>
    )
  }
  return [
    [
      <div key="e1">
        <Running icon={GraduationCap} ink={ink}>
          Education
        </Running>
        <div className="mt-7 flex justify-center">
          <div className="grid size-24 place-items-center rounded-full border-2 border-dashed p-1.5" style={{ borderColor: GOLD }}>
            <div className="grid size-full place-items-center rounded-full text-white shadow-[0_4px_14px_rgba(30,50,40,0.35)]" style={{ background: ink }}>
              <GraduationCap className="size-10" />
            </div>
          </div>
        </div>
        <h2 className="mt-5 text-center font-serif text-[27px] font-semibold leading-tight text-[#1f1b16]">{education.degree}</h2>
        <p className="mt-1.5 text-center font-serif text-[18px] italic" style={{ color: ink }}>
          {education.school}
        </p>
        <Ornament ink={ink} className="mt-5" />
        <dl className="mt-5 divide-y divide-[#eae2d3] rounded-xl border border-[#e7dfcf] bg-white/70">
          {[
            [CalendarDays, "Years", education.period],
            [Award, "GPA", education.gpa],
            [MapPin, "Where", education.location],
          ].map(([Icon, k, v]) => (
            <div key={k} className="flex items-center gap-3 px-3.5 py-2.5">
              <Icon className="size-4 shrink-0" style={{ color: ink }} />
              <dt className="w-14 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#9a8f7d]">{k}</dt>
              <dd className="font-serif text-[15px] text-[#2c261f]">{v}</dd>
            </div>
          ))}
        </dl>
      </div>,
      <div key="e2">
        <Running icon={GraduationCap} ink={ink}>
          Education
        </Running>
        <Section icon={Medal} ink={ink} title="Highlights" />
        <IconList ink={ink} items={education.highlights.map((h, i) => [i ? Trophy : Medal, h])} />
        {capstone && (
          <>
            <Section icon={Trophy} ink={ink} title="Capstone project" />
            <p className="mt-3 font-serif text-[16px] font-semibold text-[#2c261f]">{capstone.title}</p>
            <P className="!mt-1">{capstone.subtitle}.</P>
            <div className="relative mt-3 aspect-[16/10] overflow-hidden rounded-lg border-4 border-white shadow-[0_4px_14px_rgba(60,45,25,0.25)] [transform:rotate(-1.2deg)]">
              <Image src={capstone.images[0]} alt={`${capstone.title} screen`} fill sizes="400px" className="object-cover object-top" />
            </div>
          </>
        )}
      </div>,
    ],
    [
      <div key="e3">
        <Running icon={GraduationCap} ink={ink}>
          Education
        </Running>
        <Chapter number="III" ink={ink}>
          Always learning
        </Chapter>
        <P>
          {plural(programmeCount, "programme certificate")} and {plural(courseCount, "course certificate")} from Coursera, earned
          alongside university.
        </P>
        <Section icon={BadgeCheck} ink={ink} title={programmes.length === 1 ? "Programme completed" : "Programmes completed"} />
        <ul className="mt-3 space-y-2">{programmes.map(track)}</ul>
      </div>,
      <div key="e4">
        <Running icon={GraduationCap} ink={ink}>
          Education
        </Running>
        <Section icon={Layers} ink={ink} title="Course series" />
        <ul className="mt-3 space-y-2">{others.map(track)}</ul>
        <div className="mt-5 flex items-center gap-3 rounded-xl border border-dashed border-[#cdbf9f] bg-[#f8f3e8] px-3.5 py-3 text-[13px] text-[#5c5346]">
          <Tv className="size-5 shrink-0" style={{ color: ink }} />
          Turn on the TV in the corner to see every certificate.
        </div>
      </div>,
    ],
  ]
})()

const CONTACT = (() => {
  const ink = INK.contact
  return [
    [
      <div key="c1">
        <Running icon={Mail} ink={ink}>
          Contact
        </Running>
        <Chapter number="IV" ink={ink}>
          Let&apos;s talk.
        </Chapter>
        <DropCap ink={ink}>The quickest way to reach me is by email. I&apos;m based in Ho Chi Minh City; write, call or find me on the links opposite.</DropCap>
        <LinkRow href={`mailto:${profile.email}`} icon={Mail} ink={ink} external={false}>
          {profile.email}
        </LinkRow>
        <LinkRow href={profile.phoneHref} icon={Phone} ink={ink} external={false}>
          {profile.phone}
        </LinkRow>
        <LinkRow href={`https://maps.google.com/?q=${encodeURIComponent(profile.location)}`} icon={MapPin} ink={ink}>
          {profile.location}
        </LinkRow>
        <Ornament ink={ink} className="mt-7" />
      </div>,
      // the back of a postcard: a stamp, a postmark, the address lines
      <div key="c2" className="relative h-full">
        <div className="flex items-start justify-between">
          <div>
            <p className="font-serif text-[22px] italic text-[#2a241d]">Post card</p>
            <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.28em] text-[#9a8f7d]">From Ho Chi Minh City</p>
          </div>
          <div className="relative">
            <div className="grid size-[74px] rotate-3 place-items-center border-[3px] border-dotted border-[#cbb894] bg-[#f6ecd8] p-1.5">
              <div className="grid size-full place-items-center bg-white">
                <Monogram className="size-9" />
              </div>
            </div>
            <div
              className="absolute -left-10 top-8 grid size-16 -rotate-12 place-items-center rounded-full border-2 text-center text-[7.5px] font-bold uppercase leading-tight tracking-[0.12em] opacity-70"
              style={{ borderColor: ink, color: ink }}
            >
              Mai Tan Phuc
              <br />
              Ho Chi Minh
              <br />
              City
            </div>
          </div>
        </div>
        <p className="mt-6 text-[10px] font-semibold uppercase tracking-[0.24em] text-[#9a8f7d]">Find me online</p>
        <LinkRow href={profile.socials.github} icon={Github} ink={ink}>
          GitHub · mtphuc253
        </LinkRow>
        <LinkRow href={profile.socials.linkedin} icon={Linkedin} ink={ink}>
          LinkedIn
        </LinkRow>
        <LinkRow href={profile.socials.facebook} icon={Facebook} ink={ink}>
          Facebook
        </LinkRow>
        <LinkRow href={profile.cvUrl} icon={Download} ink={ink}>
          Download my résumé (PDF)
        </LinkRow>
        <div className="mt-6 space-y-5" aria-hidden>
          <div className="h-px bg-[#d9cdb6]" />
          <div className="h-px bg-[#d9cdb6]" />
        </div>
        <p className="mt-4 text-right font-serif text-[22px] italic" style={{ color: ink }}>
          — {profile.shortName}
        </p>
      </div>,
    ],
  ]
})()

export const BOOK_PAGES = { about: ABOUT, skills: SKILLS, education: EDUCATION, contact: CONTACT }

// ------------------------------------------------------------------------------------------------ paper

function Page({ side, number, children }) {
  // the gutter darkens towards the spine, the outer edge a touch
  const shade =
    side === "left"
      ? "linear-gradient(to left, rgba(80,60,30,0.16), rgba(80,60,30,0) 9%), linear-gradient(to right, rgba(80,60,30,0.05), rgba(80,60,30,0) 4%)"
      : "linear-gradient(to right, rgba(80,60,30,0.16), rgba(80,60,30,0) 9%), linear-gradient(to left, rgba(80,60,30,0.05), rgba(80,60,30,0) 4%)"
  return (
    <div className="relative h-full w-full overflow-hidden bg-[#fdfbf6]" style={{ backgroundImage: shade }}>
      <div className={`h-full overflow-y-auto px-11 pb-12 pt-10 ${side === "left" ? "pr-12" : "pl-12"}`}>{children}</div>
      {number != null && (
        <span className={`pointer-events-none absolute bottom-4 font-serif text-[12px] text-[#a0957f] ${side === "left" ? "left-11" : "right-11"}`}>{number}</span>
      )}
    </div>
  )
}

export function PaperBook({ topic, bookView, onClose }) {
  const spreads = BOOK_PAGES[topic] ?? []
  const box = useRef(null)
  const inner = useRef(null)
  const [ready, setReady] = useState(false)
  const [single, setSingle] = useState(false)
  const [at, setAt] = useState(0)
  const [turn, setTurn] = useState(null) // { from, to, dir }
  const pages = spreads.flat()
  const count = single ? pages.length : spreads.length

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
      setTurn({ from: at, to, dir })
      setTimeout(() => {
        setAt(to)
        setTurn(null)
      }, TURN_MS)
    },
    [at, count, turn],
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
    const k = turn ? turn.to : at
    body = (
      <div key={k} className="h-full w-full animate-[fadeIn_.35s_ease-out]">
        <Page side="right" number={k + 1}>
          {pages[k]}
        </Page>
      </div>
    )
  } else {
    const from = spreadOf(turn ? turn.from : at)
    const to = spreadOf(turn ? turn.to : at)
    const fwd = turn?.dir > 0
    const leftBase = turn ? (fwd ? from[0] : to[0]) : from[0]
    const rightBase = turn ? (fwd ? to[1] : from[1]) : from[1]
    const leftNum = turn ? (fwd ? num(turn.from, "left") : num(turn.to, "left")) : num(at, "left")
    const rightNum = turn ? (fwd ? num(turn.to, "right") : num(turn.from, "right")) : num(at, "right")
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
        {turn && (
          <div
            className={`absolute top-0 h-full w-1/2 [transform-style:preserve-3d] ${fwd ? "left-1/2 origin-left animate-[leafForward_760ms_cubic-bezier(.45,.05,.3,1)_forwards]" : "left-0 origin-right animate-[leafBack_760ms_cubic-bezier(.45,.05,.3,1)_forwards]"}`}
          >
            <div className="absolute inset-0 [backface-visibility:hidden]">
              <Page side={fwd ? "right" : "left"} number={fwd ? num(turn.from, "right") : num(turn.from, "left")}>
                {fwd ? from[1] : from[0]}
              </Page>
              <div className="pointer-events-none absolute inset-0 animate-[leafShade_760ms_ease-in-out_forwards] bg-gradient-to-r from-black/0 to-black/25" />
            </div>
            <div className="absolute inset-0 [backface-visibility:hidden] [transform:rotateY(180deg)]">
              <Page side={fwd ? "left" : "right"} number={fwd ? num(turn.to, "left") : num(turn.to, "right")}>
                {fwd ? to[0] : to[1]}
              </Page>
            </div>
          </div>
        )}
      </div>
    )
  }

  const btn =
    "pointer-events-auto grid size-11 place-items-center rounded-full border border-white/15 bg-black/55 text-white shadow-lg backdrop-blur-md transition-all hover:bg-black/80 disabled:pointer-events-none disabled:opacity-0"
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
          <button type="button" className={btn} onClick={() => go(-1)} disabled={at === 0 || Boolean(turn)} aria-label="Previous page">
            <ChevronLeft className="size-5" />
          </button>
          <span className="pointer-events-none rounded-full bg-black/55 px-3 py-1.5 text-xs tabular-nums text-white/85 backdrop-blur-md">
            {(turn ? turn.to : at) + 1} / {count}
          </span>
          <button type="button" className={btn} onClick={() => go(1)} disabled={at >= count - 1 || Boolean(turn)} aria-label="Next page">
            <ChevronRight className="size-5" />
          </button>
          <button type="button" onClick={onClose} className="pointer-events-auto rounded-full border border-white/15 bg-black/55 px-4 py-2.5 text-xs font-medium text-white backdrop-blur-md hover:bg-black/80">
            Close the book
          </button>
        </div>
      )}
    </>
  )
}
