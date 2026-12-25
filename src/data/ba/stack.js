import {
  Boxes,
  ChartColumn,
  ChartLine,
  ClipboardList,
  Database,
  FileText,
  FlaskConical,
  Layers,
  ListChecks,
  MessagesSquare,
  Network,
  Palette,
  PenTool,
  Route,
  ShieldCheck,
  Sparkles,
  Table,
  Users,
  Workflow,
} from "lucide-react"

// The tools and methods of the Skills book in the Business Analyst edition of the 3D office. Same shape as
// stack.js: tools that have a logo in public/tech (React, PostgreSQL, Python, Claude, ...) get it through
// TechIcon; the others carry a plain lucide `icon`. No brand logos are added.

export const stackGroups = [
  {
    id: "ba-docs",
    area: "Analysis",
    title: "Requirements & documents",
    icon: FileText,
    items: [
      { name: "Elicitation", note: "Interviews, workshops", icon: MessagesSquare },
      { name: "BRD", note: "Business requirements", icon: FileText },
      { name: "FSD / SRS", note: "Functional specs", icon: FileText },
      { name: "User stories", note: "Given / When / Then", icon: ListChecks },
      { name: "Acceptance criteria", note: "Testable outcomes", icon: ShieldCheck },
      { name: "Use cases", note: "Actors and flows", icon: Users },
      { name: "Business rules", note: "Rules, edge cases", icon: ClipboardList },
      { name: "As-is / to-be", note: "Process gaps", icon: Route },
      { name: "UAT & test cases", note: "5 user roles", icon: FlaskConical },
      { name: "Impact analysis", note: "Flags, rollback", icon: Layers },
    ],
  },
  {
    id: "ba-model",
    area: "Analysis",
    title: "Modeling & design",
    icon: Workflow,
    items: [
      { name: "BPMN", note: "Process flows", icon: Workflow },
      { name: "UML", note: "Use case, sequence", icon: Network },
      { name: "State diagrams", note: "RFQ lifecycle", icon: Route },
      { name: "ERD", note: "Data model", icon: Database },
      { name: "Decision tables", note: "Rules as tables", icon: Table },
      { name: "Figma", note: "Wireframes", icon: Palette },
      { name: "Claude Design", note: "Prototypes", icon: Sparkles },
      { name: "Draw.io", note: "Diagrams", icon: PenTool },
    ],
  },
  {
    id: "ba-tools",
    area: "Delivery",
    title: "Planning & collaboration",
    icon: ClipboardList,
    items: [
      { name: "Jira", note: "Backlog, tickets", icon: ListChecks },
      { name: "Confluence", note: "Documentation", icon: FileText },
      { name: "Asana", note: "Task tracking", icon: ClipboardList },
      { name: "Miro", note: "Whiteboards", icon: Boxes },
    ],
  },
  {
    id: "ba-data",
    area: "Data",
    title: "Data & analytics",
    icon: ChartColumn,
    items: [
      { name: "SQL", note: "Funnel analysis", icon: Database },
      { name: "PostgreSQL", note: "Relational data" },
      { name: "RESTful API", note: "API contracts" },
      { name: "Excel", note: "Analysis, models", icon: Table },
      { name: "Power BI", note: "Dashboards", icon: ChartColumn },
      { name: "Python", note: "Data and automation" },
      { name: "Google Analytics", note: "GA4 events, UTM" },
      { name: "ApexCharts", note: "Dashboards in the app", icon: ChartLine },
    ],
  },
  {
    id: "ba-ai",
    area: "AI",
    title: "AI at work",
    icon: Sparkles,
    items: [
      { name: "Claude", note: "Analysis, writing" },
      { name: "Claude Code", note: "Agentic workflows" },
      { name: "Gemini API", note: "LLM pipelines" },
      { name: "OpenAI API", note: "GPT models" },
      { name: "Prompt engineering", note: "Prompt design" },
      { name: "MCP servers", note: "Model Context Protocol" },
      { name: "AI agents", note: "Tools and memory" },
    ],
  },
]

export const toolCount = stackGroups.reduce((n, g) => n + g.items.length, 0)
