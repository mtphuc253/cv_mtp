import { ClipboardList, Feather, PenTool, Workflow } from "lucide-react"

// Phuc's Coursera certificates, grouped into the programmes they belong to. `code` is the
// certificate's verification code: its picture is /certificates/<code>.webp (480px wide: -sm.webp) and
// Coursera verifies it at verifyUrl(). A programme with `kind` set earned its own certificate on top of
// its courses ("specialization" or "professional-cert"); the others list courses taken one by one.

export const certificateTracks = [
  {
    id: "ux",
    title: "UX Research & Design",
    org: "University of Michigan",
    icon: PenTool,
    year: "2024",
    courses: [
      { code: "7N0GRTDN3UBD", title: "UX (User Experience) Capstone", date: "Nov 2024" },
      { code: "3GY1RPUHNM9E", title: "UX Research at Scale: Surveys, Analytics, Online Testing", date: "Nov 2024" },
      { code: "TSG5FTI8034H", title: "UX Design: From Concept to Prototype", date: "Oct 2024" },
      { code: "HBHSTFP3RTEM", title: "Evaluating Designs with Users", date: "Oct 2024" },
      { code: "3OLPDBFROZMR", title: "Understanding User Needs", date: "Oct 2024" },
      { code: "P3P0EFZ9H57N", title: "Introduction to User Experience Principles and Processes", date: "Sep 2024" },
    ],
  },
  {
    id: "pm",
    title: "Project Management",
    org: "University of California, Irvine",
    icon: ClipboardList,
    year: "2024",
    courses: [
      { code: "XUQSXZWERE8M", title: "Project Management Project", date: "Jul 2024" },
      { code: "4ZVCNPWNRSEN", title: "Managing Project Risks and Changes", date: "Jun 2024" },
      { code: "LNJH6SZL2PJU", title: "Budgeting and Scheduling Projects", date: "May 2024" },
      { code: "J9Q2HP32RWHR", title: "Initiating and Planning Projects", date: "May 2024" },
    ],
  },
  {
    id: "writing",
    title: "Academic English: Writing",
    org: "University of California, Irvine",
    icon: Feather,
    year: "2024",
    kind: "specialization",
    code: "XGREUU7RZWTP",
    date: "Apr 2024",
    courses: [
      { code: "VY6UD5D7SWLA", title: "Project: Writing a Research Paper", date: "Mar 2024" },
      { code: "9MH4Q3ED6WX9", title: "Introduction to Research for Essay Writing", date: "Jan 2024" },
      { code: "FRG93KBRW9CV", title: "Advanced Writing", date: "Jan 2024" },
      { code: "FRYEDJQGLTJN", title: "Getting Started with Essay Writing", date: "Jan 2024" },
      { code: "ZEFPXD6NLUQK", title: "Grammar and Punctuation", date: "Jan 2024" },
    ],
  },
  {
    id: "software",
    title: "Software Development Processes",
    org: "University of Minnesota",
    icon: Workflow,
    year: "2023",
    courses: [
      { code: "TM2KW553SVKW", title: "Engineering Practices for Building Quality Software", date: "Jun 2023" },
      { code: "QLGENTE7D8BD", title: "Lean Software Development", date: "Jun 2023" },
      { code: "KUXZTCCLLVVM", title: "Agile Software Development", date: "Jun 2023" },
      { code: "ES6RPA5T82X7", title: "Software Development Processes and Methodologies", date: "May 2023" },
    ],
  },
]

export const verifyUrl = (code, kind) => `https://coursera.org/verify/${kind ? `${kind}/` : ""}${code}`
export const certificateImage = (code, small = false) => `/certificates/${code}${small ? "-sm" : ""}.webp`

export const programmeCount = certificateTracks.filter((t) => t.kind).length
export const courseCount = certificateTracks.reduce((n, t) => n + t.courses.length, 0)
export const certificateCount = programmeCount + courseCount

// "1 programme certificate", "19 course certificates"
export const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`

// Every certificate of a track, its own programme certificate first.
export function trackItems(track) {
  const items = track.courses.map((c) => ({ ...c, kind: null }))
  if (track.kind) items.unshift({ code: track.code, title: track.title, date: track.date, kind: track.kind })
  return items
}
