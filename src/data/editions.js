import {
  Bot,
  Briefcase,
  ClipboardList,
  Database,
  FileText,
  GitBranch,
  Globe,
  Layers,
  ListChecks,
  Monitor,
  Network,
  Palette,
  PenTool,
  Server,
  Sparkles,
  Table,
  ChartColumn,
  Users,
  Workflow,
} from "lucide-react"
import * as baProfile from "@/data/ba/profile"
import * as baStack from "@/data/ba/stack"
import * as baTopics from "@/data/ba/topics"
import { certificateTracks } from "@/data/certificates"
import * as devProfile from "@/data/profile"
import { stackGroups, toolCount } from "@/data/stack"
import * as devTopics from "@/data/topics"

// An edition is one telling of the same CV: the content, the sidebar, the certificates on show, the stack book and the
// few lines of copy that differ. The chat (/, /ba), the 3D office (/house, /ba-3d) and the assistant's prompt all
// read the edition they are given (components/edition/edition-context.jsx) instead of importing the data directly,
// so a second edition needs no second copy of any screen.
//
//   dev   the Full-Stack Software Engineer CV: what / and /house show.
//   ba    the Business Analyst CV: /ba and /ba-3d.

const byId = (topics) => Object.fromEntries(topics.map((t) => [t.id, t]))

// "1 programme certificate" needs the counts of whatever tracks an edition shows.
function certificateSet(tracks) {
  const programmeCount = tracks.filter((t) => t.kind).length
  const courseCount = tracks.reduce((n, t) => n + t.courses.length, 0)
  return { tracks, programmeCount, courseCount, certificateCount: programmeCount + courseCount }
}

const devAreas = [
  { title: "Front-end", label: "Front-end", icon: Globe, text: devProfile.profile.frontend },
  { title: "Back-end & Data", label: "Back-end", icon: Server, text: devProfile.profile.backend },
  { title: "AI & Automation", label: "AI & automation", icon: Sparkles, text: devProfile.profile.ai },
]

const dev = {
  id: "dev",
  chatPath: "/",
  housePath: "/house",
  ...devProfile,
  areas: devAreas,
  topics: devTopics.topics,
  topicById: byId(devTopics.topics),
  suggestions: devTopics.suggestions,
  certificates: certificateSet(certificateTracks),
  stack: { groups: stackGroups, toolCount },
  promptNote: "",
  copy: {
    experienceHint: "Select an area to see what was built there",
    skillsIntro: "Here's Phuc's tech stack, grouped by area, plus how he likes to work.",
    skillsHeading: "Tech stack",
    projectsIntro: "Here are the highlight projects Phuc has worked on. Click a screenshot to enlarge it.",
    projectsLoading: "loading personal projects",
    // the About book
    aboutPills: [
      [Briefcase, "3 years shipping"],
      [Layers, "Full-stack"],
      [Sparkles, "AI-first"],
    ],
    aboutGlance: [
      [Monitor, "Front-end", ["ReactJS", "Next.js", "TypeScript"]],
      [Server, "Back-end & data", ["Node.js", "Python", "PostgreSQL"]],
      [Bot, "AI & automation", ["OpenAI API", "Claude", "MCP"]],
    ],
    aboutSections: [
      { icon: Monitor, title: "On the front end", text: devProfile.profile.frontend, tools: ["ReactJS", "Next.js", "TypeScript", "TanStack Query", "Zustand", "Astro"] },
      { icon: Server, title: "On the back end", text: devProfile.profile.backend, tools: ["Node.js", "Express.js", "Python", "JWT", "PostgreSQL", "Redis"] },
      { icon: Bot, title: "With AI", text: devProfile.profile.ai, tools: ["OpenAI API", "Gemini", "Claude", "MCP", "Claude Code"] },
    ],
    // the Skills book
    stackExtras: [
      { name: "Git", note: "Version control" },
      { name: "Cloudinary", note: "Media" },
      { name: "Lefthook", note: "Git hooks", icon: GitBranch },
      { name: "AI-assisted development", note: "Every day" },
    ],
    skillsOpener: (n) => `These ${n} tools ship web products end to end: the interface, the data and the AI behind it.`,
    learning: (n) =>
      `${n} certificates on Coursera, from UX research and design to project management, software development processes and academic writing.`,
  },
}

// The certificates a BA reader cares about, in the order they read: how software is made and tested, how users are
// understood, how a project is run. (The academic-writing specialisation stays on the main CV.)
const baTracks = ["software", "ux", "pm"].map((id) => certificateTracks.find((t) => t.id === id))

const ba = {
  id: "ba",
  chatPath: "/ba",
  housePath: "/ba-3d",
  ...baProfile,
  areas: [
    { ...baProfile.areas[0], icon: FileText },
    { ...baProfile.areas[1], icon: Workflow },
    { ...baProfile.areas[2], icon: ChartColumn },
  ],
  topics: baTopics.topics,
  topicById: byId(baTopics.topics),
  suggestions: baTopics.suggestions,
  certificates: certificateSet(baTracks),
  stack: { groups: baStack.stackGroups, toolCount: baStack.toolCount },
  promptNote:
    "This is the Business Analyst edition of the portfolio. Present Phuc as a Business Analyst, with about 2 years of BA work (September 2024 to now) at Freshdi and at HUNGPHUC, and do not bring up development work on your own. If a visitor asks directly whether he codes or has worked as a developer, or whether he was a full-time Business Analyst, answer truthfully: he did the analysis alongside front-end development at Freshdi, and was both the only analyst and the only developer at HUNGPHUC. The profile shows no banking, finance or insurance domain experience and no BA certification (such as CBAP or CCBA): say so plainly if asked, and point to the money-related flows he specified at Freshdi (membership plans, payments, trust scores) only as far as the profile states them.",
  copy: {
    experienceHint: "Select an area to see the work in it",
    skillsIntro: "Here are Phuc's analysis skills and tools, grouped by area, plus how he likes to work.",
    skillsHeading: "Skills & tools",
    projectsIntro: "Here are the projects Phuc has worked on. Click a screenshot to enlarge it.",
    projectsLoading: "loading case studies",
    aboutPills: [
      [Briefcase, "2+ years as BA"],
      [Workflow, "Specs & models"],
      [Sparkles, "AI-first"],
    ],
    aboutGlance: [
      [FileText, "Requirements", [{ name: "Jira", icon: ListChecks }, { name: "Confluence", icon: FileText }, { name: "Asana", icon: ClipboardList }]],
      [Workflow, "Modeling", [{ name: "BPMN", icon: Workflow }, { name: "Figma", icon: Palette }, { name: "Miro", icon: Users }]],
      [ChartColumn, "Data & AI", ["PostgreSQL", "Python", "Claude"]],
    ],
    aboutSections: [
      {
        icon: FileText,
        title: "On requirements",
        text: baProfile.areas[0].text,
        tools: [
          { name: "Jira", icon: ListChecks },
          { name: "Confluence", icon: FileText },
          { name: "Asana", icon: ClipboardList },
          { name: "Miro", icon: Users },
          { name: "Figma", icon: Palette },
        ],
      },
      {
        icon: Workflow,
        title: "On modeling",
        text: baProfile.areas[1].text,
        tools: [
          { name: "BPMN", icon: Workflow },
          { name: "UML", icon: Network },
          { name: "ERD", icon: Database },
          { name: "Figma", icon: Palette },
          { name: "Claude Design", icon: Sparkles },
          { name: "Draw.io", icon: PenTool },
        ],
      },
      {
        icon: Bot,
        title: "With data and AI",
        text: baProfile.areas[2].text,
        tools: [{ name: "SQL", icon: Database }, { name: "Excel", icon: Table }, { name: "Power BI", icon: ChartColumn }, "Python", "Claude", "Claude Code"],
      },
    ],
    stackExtras: [
      { name: "AI-assisted analysis", note: "Every day", icon: Sparkles },
      { name: "Technical writing", note: "Specs and guides", icon: PenTool },
      { name: "GA4 funnels", note: "Sign-up to upgrade", icon: ChartColumn },
    ],
    skillsOpener: (n) => `These ${n} tools and methods take a request from the first conversation to a tested release: the requirement, the model, the data and the AI that helps.`,
    learning: (n) => `${n} certificates on Coursera, from software development processes and UX research to project management.`,
  },
}

export const editions = { dev, ba }
export const editionIds = Object.keys(editions)
// Unknown ids (a hand-made request to /api/chat) get the main edition.
export const getEdition = (id) => (typeof id === "string" && Object.hasOwn(editions, id) ? editions[id] : editions.dev)
