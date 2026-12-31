// Single source of truth for the CV. The chat UI sets it out as ready-made answers and
// the Gemini system prompt (src/lib/chat-prompt.js) is built from the same data.
// Content mirrors the PDF in public/ (MaiTanPhuc_Fullstack_Software_Engineer.pdf).

export const profile = {
  name: "Mai Tan Phuc",
  shortName: "Phuc",
  role: "Full-Stack Software Engineer",
  location: "Go Vap, Ho Chi Minh City",
  phone: "+84 903 020 347",
  phoneHref: "tel:+84903020347",
  email: "mtp20032003@gmail.com",
  avatar: "/avatar.webp",
  cvUrl: "/MaiTanPhuc_Fullstack_Software_Engineer.pdf",
  socials: {
    github: "https://github.com/mtphuc253",
    linkedin: "https://www.linkedin.com/in/tan-phuc-mai-653111309",
    facebook: "https://www.facebook.com/maitanphuc.724777/",
  },
  summary:
    "Full-Stack Software Engineer with 3 years of experience shipping web products end to end with Next.js, React, Node.js and Python. Works AI-first every day and builds AI-powered features with LLMs, agents and MCP.",
  frontend:
    "I build interfaces with React and Next.js in TypeScript, use TanStack Query, Zustand and Redux Toolkit for data and state, and Astro for content sites.",
  backend:
    "I build REST APIs with Node.js, Express.js and Python (Frappe), secure them with JWT, and store data in PostgreSQL, MongoDB and Redis.",
  ai: "I work AI-first every day: LLM APIs (OpenAI, Gemini, Claude), AI agents, MCP servers, prompt engineering and Claude Code.",
  maxim: "Fight for your dreams and your dreams will fight for you",
}

// An experience lists its bullets either flat (`description`) or under bold lead-in
// lines (`groups`). Use experienceGroups() to read either shape the same way.
//
// Optional extras shown with it:
//   logo    the company's mark, in the ring beside the job (without one, the first letters of its name)
//   tones   the company's two colours, for that ring and the job's card
//   link    company website, linked from the company's name
//   images  screenshots of it: { src, alt, caption, width, height }
//   stats   headline numbers for a flat list
//   groups  that carry a `metric` become rows of results that open instead: `tab` is the area's short name,
//           `title` heads the panel, and `icon` is one of product | design | seo | data | ai | content (see
//           topic-responses.jsx)
export const experiences = [
  {
    period: "SEP 2025 — PRESENT",
    title: "Software Engineer",
    company: "Freshdi - Global B2B Marketplace",
    short: "Freshdi",
    location: "Ho Chi Minh City, Vietnam",
    link: "https://freshdi.com/",
    logo: "/companies/logos/freshdi.webp",
    tones: ["#3fdc8f", "#c4e24b"],
    images: [
      {
        src: "/companies/freshdi/marketplace-home.webp",
        alt: "Freshdi marketplace home page",
        caption: "Marketplace home",
        width: 1440,
        height: 700,
      },
      {
        src: "/companies/freshdi/buyer-products.webp",
        alt: "Freshdi buyer view: product search and suggested products",
        caption: "Buyer view: products",
        width: 1440,
        height: 700,
      },
      {
        src: "/companies/freshdi/supplier-buying-leads.webp",
        alt: "Freshdi supplier view: buying leads (RFQs)",
        caption: "Supplier view: buying leads",
        width: 1440,
        height: 700,
      },
      {
        src: "/companies/freshdi/blog-events.webp",
        alt: "Freshdi Blog and Events website",
        caption: "Blog & Events site",
        width: 1440,
        height: 700,
      },
    ],
    groups: [
      {
        tab: "Core product",
        title: "Core product UI for suppliers and buyers",
        icon: "product",
        metric: { value: "12x", label: "New users" },
        heading:
          "Built core product UI end to end for suppliers and buyers (React 19, Next.js 16, TypeScript), driving 12x growth in new users:",
        bullets: [
          "Sign-up, account verification and business-document verification flows, plus quick posting of quotation requests and products.",
          "Built the real-time layer on socket.io (WebSocket): a typed notification registry, a socket that opens only while a feature is waiting, resync on reconnect with polling fallback, and a dev panel. First use: live review status of business documents, with unit tests.",
          "Real-time chat for inquiries and quotations (Twilio Conversations SDK), business trust scores, membership plans and payments.",
          "A supplier overview page with Free and Paid versions (store performance, to-do actions, buyers waiting for a reply), tuned for phones and covered by Vitest component tests for locked content and links.",
          "Built the dashboard and analytics charts: an ApexCharts wrapper (line, donut, bar, funnel) that lazy-loads the 576 KB library, a D3 force and circle-pack bubble chart, a world map (react-simple-maps), price-history analysis, and a custom SVG impression chart with wheel zoom, drag, hover readout and a touch scrubber.",
          "Trilingual UI (English, Vietnamese, Chinese) with next-intl and auto-translation scripts; a GA4 event system with UTM tagging for the sign-up and upgrade funnel; legal consent on dozens of screens.",
        ],
      },
      {
        tab: "Design system",
        title: "Design system and the quality gate around it",
        icon: "design",
        metric: { value: "300+", label: "Vitest test files" },
        heading: "Worked in and contributed to the design system, with a quality gate around it:",
        bullets: [
          "Built UI on Freshdi's design system: shared text, stack and box components, CSS Modules with CSS custom properties for runtime values, and written UI conventions (action hierarchy, page layouts, UX copy) so buyer and supplier screens stay consistent.",
          "Shipped inside a quality gate of pre-commit hooks (Biome, type check), 300+ Vitest test files and GitHub Actions CI.",
          "Mocked up demo UIs with Claude Design for BAs and stakeholders; wrote 8 internal AI guides so AI code follows team standards.",
        ],
      },
      {
        tab: "SEO & speed",
        title: "Core Web Vitals and technical SEO",
        icon: "seo",
        metric: { value: "2x", label: "SEO results" },
        heading: "Improved Core Web Vitals and technical SEO, doubling SEO results (2x):",
        bullets: [
          "Built 15 tools to measure speed (TBT, CLS, LCP, INP), A/B compared builds, removed about 98 KB of unnecessary JavaScript from every page, and added an automated per-route JavaScript budget check that blocks changes that bloat it.",
          "Separated public data (what Google reads) from per-user data; generated JSON-LD, meta tags and sitemaps on the server; built a Redis cache for self-refreshing static pages (ISR) on a self-hosted PM2 server.",
          "Built the Blog and Events site with Astro 5: structured data, RSS, sitemap, canonicals, on-site search and lead-capture banners.",
        ],
      },
      {
        tab: "Automation",
        title: "Content and data automation for Marketing and Sales",
        icon: "data",
        metric: { value: "5x, 3x", label: "Marketing output, Sales speed" },
        heading: "Automated content and data work, boosting Marketing productivity 5x and making Sales 3x faster:",
        bullets: [
          "Built LLM-driven blog and social pipelines and B2B marketplace scraping pipelines (multiprocessing, rotating proxies, crawl4ai, Gemini) that de-duplicate and categorize data into ready-to-use content and leads.",
        ],
      },
    ],
    technologies: [
      "React 19",
      "Next.js 16",
      "TypeScript",
      "socket.io",
      "D3",
      "Vitest",
      "GitHub Actions",
      "Astro",
      "Redis",
      "Python",
      "Gemini",
    ],
  },
  {
    period: "SEP 2024 — SEP 2025",
    title: "Fullstack Developer",
    company: "HUNGPHUC CONSTRUCTION",
    short: "HungPhuc",
    location: "Ho Chi Minh City, Vietnam",
    link: "https://www.hungphuc.io.vn/",
    logo: "/companies/logos/hungphuc.webp",
    tones: ["#ff7b72", "#7c9cff"],
    images: [
      {
        src: "/companies/hungphuc/home.webp",
        alt: "HungPhuc Construction website home page",
        caption: "Company website",
        width: 1280,
        height: 808,
      },
      {
        src: "/companies/hungphuc/cost-estimator.webp",
        alt: "HungPhuc Construction AI cost estimator page",
        caption: "AI cost estimator",
        width: 1280,
        height: 808,
      },
    ],
    stats: [
      { value: "30%+", label: "Organic traffic in 3 months" },
      { value: "50%", label: "Workflow efficiency" },
    ],
    description: [
      "Built the company's website and REST API end to end with Next.js and Express + PostgreSQL (portfolio, pricing, news, contact forms).",
      "Built a custom admin CMS with role-based access (rich-text editor, project galleries, lead pipeline, analytics dashboard), improving cross-departmental workflow efficiency by 50%.",
      "Implemented technical SEO with SSR/ISR, dynamic metadata, sitemap, JSON-LD structured data and automatic WebP image optimization, boosting organic traffic by 30%+ within 3 months.",
      "Developed an AI-powered cost estimator (pricing engine plus Gemini/Claude) that turns free-text descriptions into estimates and sales leads; secured the API with JWT refresh tokens in httpOnly cookies.",
    ],
    technologies: ["Next.js", "Node.js", "Express", "PostgreSQL", "JWT", "Gemini", "Claude", "Cloudinary"],
  },
  {
    period: "DEC 2023 — APR 2024",
    title: "Intern Frontend Developer",
    company: "FPT Software",
    short: "FPT Software",
    location: "Ho Chi Minh City, Vietnam",
    tones: ["#ff9a4d", "#ffd166"],
    description: [
      "Developed a fresher and intern management system for FPT Software used by over 100 users (ReactJS, Redux, Firebase).",
      "Increased system efficiency by 10% by optimizing code, re-rendering interfaces properly and avoiding redundant API calls.",
      "Contributed to designing and refining user interface components based on feedback and project needs.",
    ],
    technologies: ["ReactJS", "Redux", "Firebase"],
  },
]

export const experienceGroups = (experience) => experience.groups ?? [{ bullets: experience.description }]

// The highlight projects, in the CV's order.
//   kind          what kind of work it was, beside the title ("Personal project", "Capstone project")
//   summary       the lead-in line, then `bullets`
//   technologies  rows by area, any of: frontend | graphics | mobile | backend | database | others (empty ones
//                 are left out)
//   link          optional; a GitHub link gives "View on GitHub", any other "Visit <host>"
//   images        screenshots; `isMobile` lays them out as phone screens
//   capstone      the university capstone (the 3D office's education book shows it)
export const projects = [
  {
    title: "3D Portfolio",
    subtitle: "This portfolio as an office you walk round",
    kind: "Personal project",
    summary:
      "A walkable 3D portfolio set in one baked-lit office: visitors move a mochi character around and open each CV section from the monitors, a book, a TV and a shelf:",
    bullets: [
      "Lighting is baked in Blender (headless Python build and bake pipeline) and blended at runtime in a custom GLSL shader: day and night bakes plus four RGB lamp lightmaps, driven by a Lighting panel (time of day, lamp colour and strength) with no real-time lights.",
      "Draco-compressed glTF loaded with drei; the 3D scene is code-split with next/dynamic, and lighting sliders update through refs so the scene never re-renders.",
      "Click-to-walk with A* pathfinding, WASD and arrow keys with wall sliding, and a camera that flies in to face each screen square-on so the page shown on it stays crisp.",
    ],
    technologies: {
      graphics: ["Three.js", "React Three Fiber", "drei", "GLSL"],
      frontend: ["Next.js", "React"],
      others: ["Blender (Python)", "Draco glTF"],
    },
    link: "https://cv-mtp.vercel.app/house",
    images: [
      "/projects/3d-portfolio/room-violet.webp",
      "/projects/3d-portfolio/night.webp",
      "/projects/3d-portfolio/screen-chat.webp",
      "/projects/3d-portfolio/book.webp",
    ],
  },
  {
    title: "Run Story",
    subtitle: "Journey videos and posters from GPX files, made on the phone",
    kind: "Personal project",
    summary:
      "A mobile app that turns GPX files into journey videos, achievement posters and photo-tagged tracking videos, fully on the phone:",
    bullets: [
      "Draws the map itself from PMTiles vector tiles (Protomaps basemaps, Mapbox Vector Tile decoding) on a React Native Skia canvas, with chunk and path caches for smooth camera follow and video export.",
      "Own design system (Fresh Trail: theme, text, button and layout components) and a pnpm monorepo with a pure-TypeScript core package (GPX parsing, geometry, timeline) covered by 28 Vitest test files.",
    ],
    technologies: {
      mobile: ["React Native", "Expo", "Skia"],
      others: ["TypeScript", "PMTiles", "pnpm monorepo", "Vitest"],
    },
    images: [],
    isMobile: true,
  },
  {
    title: "FUC — Capstone Management System",
    subtitle: "Capstone management system for FPT University teachers and students",
    kind: "Capstone project",
    role: "Frontend Developer",
    summary: "A real-time system that helps supervisors and students manage capstone projects:",
    bullets: [
      "Supervisors create and approve topics, manage groups and review results; students form groups, pick topics and manage tasks.",
      "Defense scheduling with automated notifications and emails.",
    ],
    technologies: {
      frontend: ["Next.js", "TypeScript", "React Hook Form", "ShadcnUI"],
      backend: ["ASP.NET"],
      database: ["PostgreSQL"],
      others: ["AWS", "Sentence Transformer AI"],
    },
    link: "https://github.com/SP25SE148/FUCapstone_FE.git",
    images: [
      "/projects/fuc/login.webp",
      "/projects/fuc/manager-topic-detail.webp",
      "/projects/fuc/supervisor-group-info.webp",
      "/projects/fuc/student-my-group.webp",
    ],
    capstone: true,
  },
]

export const skillGroups = [
  {
    title: "Front-end",
    items: ["ReactJS", "Next.js", "TypeScript", "TanStack Query", "Zustand", "Redux Toolkit", "Astro"],
  },
  {
    title: "Back-end & Data",
    items: ["Node.js", "Express.js", "Python (Frappe)", "RESTful API", "JWT", "PostgreSQL", "MongoDB", "Redis"],
  },
  {
    title: "AI & Automation",
    items: [
      "OpenAI API",
      "Gemini API",
      "Claude API",
      "AI agents",
      "MCP servers",
      "Prompt engineering",
      "Claude Code",
      "AI-assisted development",
    ],
  },
  { title: "Other", items: ["Technical SEO", "Core Web Vitals", "Git", "Cloudinary"] },
]

export const softSkills = ["Strong analytical thinking", "AI-first workflow with Claude Code every day", "Git for teamwork"]

export const english = {
  title: "English for Work",
  points: ["Good English communication, including technical writing and documentation."],
}

export const education = {
  degree: "Bachelor of Software Engineering",
  school: "FPT University",
  gpa: "3.25/4",
  location: "Ho Chi Minh City, Vietnam",
  period: "09/2021 - 09/2025",
  highlights: [
    "Honorable student of multiple semesters",
    "Capstone Project Considered by University for Practical Use",
  ],
}
