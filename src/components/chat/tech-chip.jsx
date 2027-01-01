import Image from "next/image"
import {
  ArrowLeftRight,
  Bot,
  Braces,
  ChartColumn,
  ClipboardCheck,
  ClipboardList,
  Database,
  FileText,
  Gauge,
  GitBranch,
  ListChecks,
  MessageSquareText,
  MessagesSquare,
  Network,
  Palette,
  PenTool,
  Search,
  ShieldCheck,
  Sparkles,
  SquareKanban,
  StickyNote,
  Users,
  Workflow,
} from "lucide-react"

// Brand logos are static files in public/tech (mostly from Simple Icons, recoloured for dark
// backgrounds). Names are matched loosely: "Next.js", "NextJS", "next.js" and "Next.js 16" all find the same logo.
const BRAND_ICONS = {
  "react.svg": ["React", "ReactJS"],
  "nextjs.svg": ["Next.js", "NextJS"],
  "typescript.svg": ["TypeScript"],
  "redux.svg": ["Redux", "Redux Toolkit"],
  "tanstack-query.svg": ["TanStack Query"],
  "zustand.png": ["Zustand"],
  "astro.svg": ["Astro"],
  "react-hook-form.svg": ["React Hook Form"],
  "shadcnui.svg": ["ShadcnUI", "Shadcn/ui"],
  "nodejs.svg": ["Node.js", "NodeJS"],
  "express.svg": ["Express", "Express.js"],
  "python.svg": ["Python", "Python (Frappe)"],
  "dotnet.svg": ["ASP.NET"],
  "jwt.svg": ["JWT"],
  "postgresql.svg": ["PostgreSQL"],
  "mongodb.svg": ["MongoDB"],
  "redis.svg": ["Redis"],
  "firebase.svg": ["Firebase"],
  "cloudinary.svg": ["Cloudinary"],
  "aws.svg": ["AWS"],
  "excel.svg": ["Excel", "XLSX"],
  "git.svg": ["Git"],
  "google-analytics.svg": ["Google Analytics"],
  "openai.svg": ["OpenAI API", "ChatGPT"],
  "gemini.svg": ["Gemini", "Gemini API"],
  "claude.svg": ["Claude", "Claude API"],
  "claude-code.svg": ["Claude Code"],
  "mcp.svg": ["MCP", "MCP servers"],
  "sentence-transformers.png": ["Sentence Transformer AI", "Sentence Transformers"],
}

// The logos are drawn for dark backgrounds. On paper (`onLight`) the white ones are printed black, the pale ones
// a shade darker, and the AWS one loses its dark square.
const LIGHT_INK = {
  "brightness-0": ["express.svg", "jwt.svg", "mcp.svg", "nextjs.svg", "openai.svg", "shadcnui.svg"],
  "brightness-[0.7]": ["react.svg", "react-hook-form.svg"],
}
const ON_LIGHT = { "aws.svg": "aws-on-light.svg" }

// Skills that are practices rather than products have no logo; they get a plain icon instead.
const GENERIC_ICONS = [
  [Network, ["RESTful API"]],
  [Bot, ["AI agents"]],
  [MessageSquareText, ["Prompt engineering"]],
  [Sparkles, ["AI-assisted development"]],
  [Search, ["Technical SEO"]],
  [Gauge, ["Core Web Vitals"]],
  // the analyst's methods and tools
  [MessagesSquare, ["Requirements elicitation"]],
  [FileText, ["BRD", "FSD / SRS", "Confluence"]],
  [ListChecks, ["User stories"]],
  [ShieldCheck, ["Acceptance criteria"]],
  [Users, ["Use cases"]],
  [ClipboardList, ["Business rules", "Asana"]],
  [ArrowLeftRight, ["As-is / to-be"]],
  [ClipboardCheck, ["UAT & test cases"]],
  [Workflow, ["BPMN"]],
  [Network, ["UML"]],
  [Database, ["ERD", "SQL", "BigQuery"]],
  [Palette, ["Figma"]],
  [PenTool, ["Claude Design", "Draw.io"]],
  [StickyNote, ["Miro"]],
  [SquareKanban, ["Jira"]],
  [ChartColumn, ["Power BI"]],
  [Braces, ["JSON"]],
  [GitBranch, ["GitHub"]],
]

// a version number is not part of the name
const normalize = (name) => name.replace(/\s+\d+(\.\d+)?$/, "").toLowerCase().replace(/[^a-z0-9]/g, "")

const BRAND_BY_NAME = new Map(
  Object.entries(BRAND_ICONS).flatMap(([file, names]) => names.map((name) => [normalize(name), file])),
)
const GENERIC_BY_NAME = new Map(
  GENERIC_ICONS.flatMap(([Icon, names]) => names.map((name) => [normalize(name), Icon])),
)

// A skill's logo file, for code that draws it itself (the stage's tiles); `white` logos need inking on a pale ground.
export function logoOf(name) {
  const file = BRAND_BY_NAME.get(normalize(name))
  return file ? { src: `/tech/${file}`, white: LIGHT_INK["brightness-0"].includes(file) } : null
}

// The logo (or the plain icon) for a skill, sized by `className`; null when it has neither. `tile`: on a ground of
// any colour, a logo that isn't white stands on a white square.
export function TechIcon({ name, className = "size-6", iconClassName = "", onLight = false, tile = false }) {
  const file = BRAND_BY_NAME.get(normalize(name))
  const GenericIcon = GENERIC_BY_NAME.get(normalize(name))
  if (file) {
    const src = (onLight && ON_LIGHT[file]) || file
    const ink = onLight ? (Object.keys(LIGHT_INK).find((filter) => LIGHT_INK[filter].includes(file)) ?? "") : ""
    const ground = tile && !LIGHT_INK["brightness-0"].includes(file) ? "bg-white p-0.5" : ""
    return <Image src={`/tech/${src}`} alt="" width={48} height={48} unoptimized className={`shrink-0 object-contain ${ink} ${ground} ${className}`} />
  }
  if (GenericIcon) return <GenericIcon className={`shrink-0 ${className} ${iconClassName}`} />
  return null
}
