"use client"

import { useEffect, useRef, useState } from "react"
import Image from "next/image"
import {
  ArrowUpRight,
  Check,
  Copy,
  Download,
  Facebook,
  Github,
  Globe,
  Images,
  Linkedin,
  Mail,
  MapPin,
  Maximize2,
  Phone,
} from "lucide-react"
import css from "@/components/chat/stage.module.css"
import { TechIcon } from "@/components/chat/tech-chip"
import { useEdition } from "@/components/edition/edition-context"
import { certificateImage, plural, trackItems, verifyUrl } from "@/data/certificates"
import { experienceGroups } from "@/data/profile"
import { formatDuration, formatPeriod, periodMonths } from "@/lib/utils"

// The ready-made answers, one for each part of the CV. `stage` is what they can do to the scene behind them:
// focusProject(i), highlight(group), cert / setCert, open(shots, index), and `flat` when there is no scene.

// each block of an answer rises in after the one above it
const after = (n) => ({ "--d": n })
const hostOf = (url) => new URL(url).hostname.replace(/^www\./, "")
// the last part of a profile's address
const handleOf = (url) => url.split("/").filter(Boolean).pop()
const outward = { target: "_blank", rel: "noopener noreferrer" }

// A figure such as "12x" or "5x, 3x" counting up as it appears.
function CountUp({ value }) {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const start = performance.now()
    let frame
    const tick = (now) => {
      const t = Math.min(1, (now - start) / 1200)
      const e = 1 - Math.pow(1 - t, 3)
      el.textContent = t < 1 ? value.replace(/\d+(\.\d+)?/g, (n, d) => (Number(n) * e).toFixed(d ? d.length - 1 : 0)) : value
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [value])
  return <b ref={ref}>{value}</b>
}

function Tools({ items, ...props }) {
  return (
    <ul className={css.tools} {...props}>
      {items.map((name) => (
        <li key={name}>
          <TechIcon name={name} className="size-[18px]" iconClassName="" tile />
          {name}
        </li>
      ))}
    </ul>
  )
}

function About() {
  const { profile, areas } = useEdition()
  return (
    <div className={css.split}>
      <div>
      <div className={css.who} style={after(0)}>
        <span className={css.portrait}>
          <Image src={profile.avatar} alt={profile.name} fill sizes="200px" />
        </span>
        <div>
          <h2 className={css.big}>{profile.name}</h2>
          <p className={css.meta}>{profile.role}</p>
          <p className={css.meta}>{profile.location}</p>
        </div>
      </div>
      <p className={css.contacts} style={after(1)}>
        <a href={`mailto:${profile.email}`}>
          <Mail />
          {profile.email}
        </a>
        <a href={profile.phoneHref}>
          <Phone />
          {profile.phone}
        </a>
        <a href={profile.socials.github} {...outward}>
          <Github />
          GitHub
        </a>
        <a href={profile.socials.linkedin} {...outward}>
          <Linkedin />
          LinkedIn
        </a>
      </p>
      <p className={css.text} style={after(2)}>
        {profile.summary}
      </p>
      </div>
      <div>
      <div style={after(3)}>
        {areas.map((area, i) => (
          <section key={area.title} data-area={i}>
            <h4 className={css.heading}>{area.title}</h4>
            <p>{area.text}</p>
          </section>
        ))}
      </div>
      <p className={css.maxim} style={after(4)}>
        “{profile.maxim}”
      </p>
      </div>
    </div>
  )
}

function Experience({ stage }) {
  const { experiences } = useEdition()
  return experiences.map((job, i) => {
    const months = periodMonths(job.period)
    const groups = experienceGroups(job)
    // jobs told in groups carry one headline figure each; a flat list has its own
    const figures = job.groups?.every((g) => g.metric) ? job.groups.map((g) => g.metric) : (job.stats ?? [])
    const shots = (job.images ?? []).map((image) => ({ src: image.src, alt: image.alt }))
    return (
      <section key={`${job.company}-${job.period}`} data-role={i} style={after(i)}>
        {i > 0 && <hr className={css.rule} />}
        <div className={css.split}>
        <div>
        <div className={css.job}>
          {job.logo && <Image src={job.logo} alt="" width={96} height={96} className={css.mark} />}
          <div>
            <h3 className={css.title}>{job.title}</h3>
            <p className={css.meta}>
              {job.link ? (
                <a href={job.link} {...outward}>
                  {job.short ?? job.company}
                </a>
              ) : (
                (job.short ?? job.company)
              )}
              , {formatPeriod(job.period)} ({formatDuration(months)})
            </p>
          </div>
        </div>
        {figures.length > 0 && (
          <ul className={css.stats}>
            {figures.map((figure) => (
              <li key={figure.label}>
                <CountUp value={figure.value} />
                <span>{figure.label}</span>
              </li>
            ))}
          </ul>
        )}
        {shots.length > 0 && (
          <ul className={css.shots}>
            {shots.map((shot, n) => (
              <li key={shot.src}>
                <button type="button" onClick={() => stage.open(shots, n)} aria-label={`Enlarge: ${shot.alt}`}>
                  <Image src={shot.src} alt={shot.alt} fill sizes="200px" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <Tools items={job.technologies} />
        </div>
        <div>
        {groups.map((group, g) => (
          <details key={group.title ?? g} className={css.fold} open={g === 0}>
            <summary>{group.title ?? "What I did"}</summary>
            {group.heading && <p>{group.heading}</p>}
            <ul>
              {group.bullets.map((bullet) => (
                <li key={bullet}>{bullet}</li>
              ))}
            </ul>
          </details>
        ))}
        </div>
        </div>
      </section>
    )
  })
}

function Projects({ stage }) {
  const { projects, copy } = useEdition()
  return projects.map((project, i) => {
    const shots = project.images.map((src, n) => ({ src, alt: `${project.title} screenshot ${n + 1}` }))
    const github = project.link && hostOf(project.link) === "github.com"
    return (
      <section key={project.title} data-project={i} style={after(i)}>
        {i > 0 && <hr className={css.rule} />}
        <div className={css.split}>
          <div>
            <h3 className={css.title}>
              <button type="button" onClick={() => stage.focusProject(i)}>
                {project.title}
              </button>
            </h3>
            <p className={css.meta}>
              {project.kind}
              {project.role ? `, ${project.role}` : ""}
            </p>
            <p className={css.text}>{project.summary}</p>
            {(shots.length > 0 || project.link) && (
              <p className={css.row}>
                {shots.length > 0 && (
                  <button type="button" onClick={() => stage.open(shots, 0)}>
                    <Images />
                    {plural(shots.length, "screenshot")}
                  </button>
                )}
                {project.link && (
                  <a href={project.link} {...outward}>
                    {github ? <Github /> : <Globe />}
                    {github ? "View on GitHub" : `Visit ${hostOf(project.link)}`}
                    <ArrowUpRight />
                  </a>
                )}
              </p>
            )}
          </div>
          <div>
            <details className={css.fold} open={i === 0}>
              <summary>{copy.projectsDetail}</summary>
              <ul>
                {project.bullets.map((bullet) => (
                  <li key={bullet}>{bullet}</li>
                ))}
              </ul>
            </details>
            <Tools items={Object.values(project.technologies).flat()} />
          </div>
        </div>
      </section>
    )
  })
}

function Skills({ stage }) {
  const { skillGroups, softSkills, english } = useEdition()
  return (
    <div className={css.pairs}>
      {skillGroups.map((group, i) => (
        <div
          key={group.title}
          className={css.group}
          style={after(i)}
          onPointerEnter={() => stage.highlight(i)}
          onPointerLeave={() => stage.highlight(null)}
        >
          <h4 className={css.heading}>{group.title}</h4>
          <Tools items={group.items} />
        </div>
      ))}
      <div style={after(4)}>
        <h4 className={css.heading}>Ways of working</h4>
        <ul className={css.list}>
          {softSkills.map((skill) => (
            <li key={skill}>{skill}</li>
          ))}
        </ul>
      </div>
      <div style={after(5)}>
        <h4 className={css.heading}>{english.title}</h4>
        <ul className={css.list}>
          {english.points.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
      </div>
    </div>
  )
}

function Education() {
  const { education } = useEdition()
  const [score, scale] = education.gpa.split("/")
  return (
    <div className={css.split}>
      <div>
      <h2 className={css.big} style={after(0)}>
        {education.school}
      </h2>
      <p className={css.meta} style={after(1)}>
        {education.degree}, {formatPeriod(education.period)}
      </p>
      <p className={css.meta} style={after(1)}>
        {education.location}
      </p>
      <p className={css.gpa} style={after(2)}>
        {score}
      </p>
      <p className={css.meta} style={after(2)}>
        GPA out of {scale}
      </p>
      </div>
      <div>
      <ul className={css.list} style={after(3)}>
        {education.highlights.map((highlight) => (
          <li key={highlight}>{highlight}</li>
        ))}
      </ul>
      </div>
    </div>
  )
}

const KIND = { specialization: "Specialization certificate", "professional-cert": "Professional certificate" }

function Certificates({ stage }) {
  const { tracks, certificateCount } = useEdition().certificates
  const track = tracks[stage.cert.track]
  const items = trackItems(track)
  const item = items[stage.cert.index] ?? items[0]
  const full = [{ src: certificateImage(item.code), alt: `${item.title} certificate` }]
  // left and right walk the certificates while the focus is in here
  const onKeyDown = (e) => {
    const dir = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0
    if (!dir) return
    e.preventDefault()
    stage.setCert({ track: stage.cert.track, index: Math.max(0, Math.min(items.length - 1, stage.cert.index + dir)) })
  }
  return (
    <div className={css.split} onKeyDown={onKeyDown}>
      <div>
        <h2 className={css.big} style={after(0)}>
          {certificateCount} certificates
        </h2>
        <p className={css.meta} style={after(1)}>
          All from Coursera, each one verifiable.
        </p>
        <div className={css.tracks} style={after(2)} role="tablist" aria-label="Certificate tracks">
          {tracks.map((t, i) => (
            <button key={t.id} type="button" role="tab" aria-selected={i === stage.cert.track} onClick={() => stage.setCert({ track: i, index: 0 })}>
              {t.title}
            </button>
          ))}
        </div>
        <h3 className={css.heading} style={{ ...after(3), marginTop: 4 }}>
          {item.title}
        </h3>
        <p className={css.meta} style={after(3)}>
          {track.org}. {item.kind ? KIND[item.kind] : "Course certificate"}, {item.date}.
        </p>
        {stage.flat && <Image src={full[0].src} alt={full[0].alt} width={960} height={742} className={css.flat} />}
        <p className={css.row} style={after(4)}>
          <a href={verifyUrl(item.code, item.kind)} {...outward}>
            Verify on Coursera
            <ArrowUpRight />
          </a>
          <button type="button" onClick={() => stage.open(full, 0)}>
            <Maximize2 />
            Enlarge
          </button>
        </p>
      </div>
      <div>
        <ul className={css.courses} style={after(2)}>
          {items.map((c, i) => (
            <li key={c.code}>
              <button type="button" aria-current={i === stage.cert.index} onClick={() => stage.setCert({ track: stage.cert.track, index: i })}>
                {c.title}
                <small>
                  {c.date}
                  {c.kind ? ", programme certificate" : ""}
                </small>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

/* Contact */

function Contact() {
  const { profile } = useEdition()
  const [copied, setCopied] = useState(false)
  const links = [
    { term: "Phone", href: profile.phoneHref, text: profile.phone, icon: Phone },
    { term: "GitHub", href: profile.socials.github, text: handleOf(profile.socials.github), icon: Github, external: true },
    { term: "LinkedIn", href: profile.socials.linkedin, text: `in/${handleOf(profile.socials.linkedin)}`, icon: Linkedin, external: true },
    { term: "Facebook", href: profile.socials.facebook, text: handleOf(profile.socials.facebook), icon: Facebook, external: true },
    { term: "Location", href: `https://maps.google.com/?q=${encodeURIComponent(profile.location)}`, text: profile.location, icon: MapPin, external: true },
  ]
  const copy = () => navigator.clipboard?.writeText(profile.email).then(() => setCopied(true), () => {})
  return (
    <div className={css.split}>
      <div>
      <h2 className={css.big} style={after(0)}>
        Send me a note.
      </h2>
      <a className={css.mail} style={after(1)} href={`mailto:${profile.email}`}>
        {profile.email}
      </a>
      <div style={after(2)}>
        <button type="button" className={css.button} onClick={copy}>
          {copied ? <Check /> : <Copy />}
          {copied ? "Address copied" : "Copy address"}
        </button>
      </div>
      {profile.cvUrl && (
        <div style={after(3)}>
          <a className={css.button} href={profile.cvUrl} {...outward}>
            <Download />
            Download CV
          </a>
        </div>
      )}
      </div>
      <div>
      <div className={css.links} style={after(3)}>
        {links.map(({ term, href, text, icon: Icon, external }) => (
          <a key={term} href={href} {...(external ? outward : {})}>
            <small>{term}</small>
            <span>{text}</span>
            <Icon />
          </a>
        ))}
      </div>
      <p className={css.text} style={after(4)}>
        Thank you for taking the time to review my CV. If you think I may be a good fit, I&apos;d love to connect and learn more about your team and projects.
      </p>
      </div>
    </div>
  )
}

const ANSWERS = {
  about: About,
  experience: Experience,
  projects: Projects,
  skills: Skills,
  education: Education,
  certificates: Certificates,
  contact: Contact,
}

export function TopicAnswer({ topic, stage }) {
  const Answer = ANSWERS[topic]
  return Answer ? <Answer stage={stage} /> : null
}
