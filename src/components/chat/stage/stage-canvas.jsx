"use client"

import { useEffect, useRef } from "react"
import css from "@/components/chat/stage.module.css"
import { logoOf } from "@/components/chat/tech-chip"
import { useEdition } from "@/components/edition/edition-context"
import { certificateImage, trackItems } from "@/data/certificates"
import { formatDuration, periodMonths } from "@/lib/utils"
import { stageFont } from "./font"

// What the stage draws, taken from the edition's CV.
function stageData({ profile, areas, experiences, projects, education, skillGroups, certificates }) {
  return {
    name: profile.shortName.toUpperCase(),
    areas: areas.map(({ title, figure }) => ({ title, figure })),
    // the towers stand oldest first
    roles: experiences
      .map((job, index) => {
        const months = periodMonths(job.period)
        const [from, to] = job.period.split(/\s+[—–-]\s+/).map((end) => (/present/i.test(end) ? "now" : end.split(/\s+/)[1]))
        return { index, months, label: job.short ?? job.company, span: `${formatDuration(months)}, ${from} to ${to}`, current: to === "now" }
      })
      .reverse(),
    projects: projects.map(({ title, images }) => ({ title, images })),
    school: education.school.split(" ")[0],
    skills: skillGroups.flatMap((g, group) =>
      g.items.map((name) => {
        const logo = logoOf(name)
        return { name, group, logo: logo?.src ?? null, white: logo?.white ?? false }
      }),
    ),
    certs: certificates.tracks.map((track) => trackItems(track).map((c) => certificateImage(c.code))),
  }
}

// The three.js stage (engine.js) in React: loaded on its own so the page's first paint doesn't wait for three.js.
// `engine` receives it once it stands; `lite` is for a screen in the 3D office.
export function StageCanvas({ engine, topic, cert, lite, onArea, onRole, onProject, onCert, onUnavailable }) {
  const edition = useEdition()
  const host = useRef(null)
  // the latest of everything the engine asks about or calls back into
  const latest = useRef(null)
  useEffect(() => {
    latest.current = { topic, cert, onArea, onRole, onProject, onCert, onUnavailable }
  })

  useEffect(() => {
    let stage = null
    let cancelled = false
    import("./engine").then(({ createStage }) => {
      if (cancelled) return
      const box = host.current
      stage = createStage(box, {
        data: stageData(edition),
        family: stageFont.style.fontFamily,
        css,
        lite,
        still: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        narrow: () => box.parentElement.clientWidth <= 860,
        onArea: (i) => latest.current.onArea(i),
        onRole: (i) => latest.current.onRole(i),
        onProject: (...args) => latest.current.onProject(...args),
        onCert: (...args) => latest.current.onCert(...args),
      })
      if (!stage) return latest.current.onUnavailable()
      engine.current = stage
      stage.setCert(latest.current.cert.track, latest.current.cert.index)
      stage.show(latest.current.topic)
    })
    return () => {
      cancelled = true
      stage?.dispose()
      engine.current = null
    }
  }, [edition, lite, engine])

  useEffect(() => {
    engine.current?.show(topic)
  }, [topic, engine])

  useEffect(() => {
    engine.current?.setCert(cert.track, cert.index)
  }, [cert, engine])

  return <div ref={host} className={css.stage} />
}
