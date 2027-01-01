import {
  education as devEducation,
  english as devEnglish,
  experiences as devExperiences,
  profile as devProfile,
  projects as devProjects,
} from "@/data/profile"

// The Business Analyst edition of the CV (served at /ba and /ba-3d). Same person, same jobs and the same numbers as
// the main CV in profile.js, told from the analyst's side: what was specified, modelled, tested and measured.
// Contact details, photo and education are shared with the main CV, so they never drift apart. This edition shows the
// analyst's roles only: no developer or front-end titles, and the front-end internship stays on the main CV.
// Every figure here also appears in the main CV or in the BA CVs; nothing new is claimed.
//
// Same shapes as profile.js, so the chat and the 3D office render either one the same way. `cvUrl` is left out
// until a BA résumé PDF is in public/: the download buttons hide themselves without it.

export const profile = {
  ...devProfile,
  role: "Business Analyst",
  cvUrl: null,
  summary:
    "Business Analyst with 2+ years of experience in requirements, process modeling and documentation on a B2B marketplace (Freshdi) and as the sole Business Analyst at HUNGPHUC. Writes specifications and user stories with acceptance criteria, models flows with BPMN and UML, runs UAT and decides with data. Works AI-first every day.",
}

// The three areas under the introduction (and the three paragraphs of the About book).
export const areas = [
  {
    title: "Requirements & documents",
    label: "Requirements",
    text: "I turn needs from Sales, support and users into specifications: problem, scope, user roles, flows, user stories with Given/When/Then acceptance criteria, business rules and edge cases. One source of truth for the rules, traced to screens, emails and tracking.",
  },
  {
    title: "Modeling & design",
    label: "Modeling",
    text: "I model processes and systems with BPMN, flowcharts, UML and state diagrams, ERDs and decision tables, and mock up screens in Figma and Claude Design so stakeholders see something real before it is built.",
  },
  {
    title: "Data & AI",
    label: "Data and AI",
    text: "I decide with data (SQL, Excel, Power BI, Python, GA4) and work AI-first every day: Claude, LLM APIs and prompts speed up analysis, documentation and prototyping.",
  },
]

const freshdi = devExperiences[0]
const hungphuc = devExperiences[1]

export const experiences = [
  {
    period: freshdi.period,
    title: "Business Analyst",
    company: freshdi.company,
    short: freshdi.short,
    location: freshdi.location,
    link: freshdi.link,
    logo: freshdi.logo,
    tones: freshdi.tones,
    images: freshdi.images.slice(0, 3),
    groups: [
      {
        tab: "Requirements",
        title: "Requirements and specifications",
        icon: "flow",
        metric: { value: "12x", label: "Guest-to-user conversion" },
        bullets: [
          "Analyzed buyer and supplier needs and took sign-up, verification, quotation and chat flows to release in 3 languages, increasing guest-to-user conversion 12x within a year.",
          "Wrote specifications with user stories, Given/When/Then acceptance criteria and business rules for supplier verification, trust scores, membership plans and payments.",
        ],
      },
      {
        tab: "Design & delivery",
        title: "Design, backlog and UAT",
        icon: "test",
        metric: { value: "5", label: "User roles in UAT" },
        bullets: [
          "Standardized processes and data with sequence diagrams and ERD, built prototypes and designed UI/UX in Figma and Claude Design.",
          "Groomed the Jira backlog with engineers using MoSCoW and RICE, ran UAT across 5 user roles and planned feature flags and rollback.",
        ],
      },
      {
        tab: "Data & AI",
        title: "Data and AI",
        icon: "data",
        metric: { value: "5x, 3x", label: "Marketing output, Sales speed" },
        bullets: [
          "Used GA4 and SQL on BigQuery to measure feature performance and user behaviour, then adjusted features and flows based on the findings.",
          "Used Claude daily to analyze data, explore ideas and write documents; synced specifications through GitHub so developers could build features faster and more accurately; kept UI designs in Claude Design in sync with the front-end code.",
          "Delivered LLM pipelines that made Marketing 5x more productive and Sales 3x faster.",
        ],
      },
    ],
    technologies: ["Jira", "Figma", "Claude Design", "UML", "ERD", "SQL", "BigQuery", "Google Analytics", "Claude", "GitHub"],
  },
  {
    period: hungphuc.period,
    title: "Business Analyst",
    company: hungphuc.company,
    short: hungphuc.short,
    location: hungphuc.location,
    link: hungphuc.link,
    logo: hungphuc.logo,
    tones: hungphuc.tones,
    images: hungphuc.images,
    stats: hungphuc.stats,
    description: [
      "As the sole Business Analyst, gathered requirements, defined workflows, user roles and permissions, wrote the specification and took the system through to release.",
      "Delivered an admin CMS for construction and design projects, pricing and articles, improving cross-departmental workflow efficiency by 50%.",
      "Defined how customer enquiries are tracked (status, assignee, follow-up notes) and reported on a dashboard.",
      "Defined the rules and flow of an AI cost estimator that turns free-text descriptions into estimates and sales leads.",
      "Delivered the company website, where SEO work lifted organic traffic by 30%+ in 3 months.",
    ],
    technologies: ["PostgreSQL", "Gemini", "Claude"],
  },
]

// The same capstone as the main CV, without its developer role and the front-end / back-end stack rows.
const devCapstone = devProjects.find((p) => p.capstone)
const capstone = {
  ...devCapstone,
  role: undefined,
  technologies: { database: devCapstone.technologies.database, others: devCapstone.technologies.others },
}

export const projects = [
  {
    title: "Freshdi — from sign-up to quotation",
    subtitle: "The buyer and supplier journeys of a global B2B marketplace",
    kind: "Work project, business analysis",
    summary: "The journeys that take a buyer or a supplier from a first visit to a quotation, specified and followed through to release:",
    bullets: [
      "Specified roles, flows, business rules and edge cases for sign-up, account verification, posting quotation requests and replying with quotations.",
      "Standardized processes and data with sequence diagrams and ERD, and built prototypes in Figma and Claude Design.",
      "Ran UAT across 5 user roles and measured feature performance with GA4 and SQL on BigQuery.",
    ],
    technologies: {
      others: ["Figma", "Claude Design", "Jira", "Google Analytics", "BigQuery"],
    },
    link: freshdi.link,
    images: ["/companies/freshdi/buyer-products.webp", "/companies/freshdi/supplier-buying-leads.webp"],
  },
  {
    title: "AI cost estimator — HUNGPHUC",
    subtitle: "From a free-text description to an estimate and a sales lead",
    kind: "Work project, sole Business Analyst",
    summary:
      "A tool on the company website that turns a customer's free-text description of a job into a price estimate and a sales lead:",
    bullets: [
      "Defined the rules and the flow with the business side: what the customer types, what the estimate shows and what Sales receives as a lead.",
      "Took it from the rules to a working tool on the website, combining a pricing engine with Gemini/Claude.",
    ],
    technologies: {
      database: ["PostgreSQL"],
      others: ["Gemini", "Claude"],
    },
    link: "https://www.hungphuc.io.vn/bang-gia",
    images: ["/companies/hungphuc/cost-estimator.webp"],
  },
  {
    title: "Phuc AI — this portfolio's assistant",
    subtitle: "An assistant that answers questions about Phuc, and only about Phuc",
    kind: "Personal project",
    summary: "The chat on this page, designed from its requirements:",
    bullets: [
      "Wrote the rules first: answer only questions about Phuc, decline everything else in the visitor's language, and say it doesn't have the information instead of inventing facts.",
      "Kept the CV as one source of truth: the same data feeds the chat's answers, the 3D office and the assistant's prompt, so the three never disagree.",
      "Defined the limits that protect the free quota: a per-visitor rate limit, input limits and a fallback when a key or model is unavailable.",
    ],
    technologies: {
      others: ["Gemini", "Prompt engineering"],
    },
    link: "https://cv-mtp.vercel.app/ba",
    images: ["/projects/3d-portfolio/screen-chat-ba.webp"],
  },
  capstone,
]

export const skillGroups = [
  {
    title: "Analysis & documentation",
    items: [
      "Requirements elicitation",
      "BRD",
      "FSD / SRS",
      "User stories",
      "Acceptance criteria",
      "Use cases",
      "Business rules",
      "As-is / to-be",
      "UAT & test cases",
    ],
  },
  {
    title: "Modeling & tools",
    items: ["BPMN", "UML", "ERD", "Figma", "Claude Design", "Draw.io", "Miro", "Jira", "Confluence", "Asana"],
  },
  {
    title: "Data & AI",
    items: [
      "SQL",
      "Excel",
      "Power BI",
      "Python",
      "Google Analytics",
      "Claude",
      "Gemini API",
      "OpenAI API",
      "Prompt engineering",
      "MCP servers",
      "Claude Code",
    ],
  },
  { title: "Technical knowledge", items: ["RESTful API", "JSON", "PostgreSQL"] },
]

export const softSkills = [
  "Strong analytical thinking",
  "Writes specs, diagrams and acceptance criteria that developers and testers can work from",
  "AI-first workflow with Claude every day",
]

export const english = devEnglish

export const education = devEducation
