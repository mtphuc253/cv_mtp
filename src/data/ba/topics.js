import { Award, BriefcaseBusiness, FolderGit2, GraduationCap, Mail, UserRound, Wrench } from "lucide-react"

// The Business Analyst edition's sidebar. Same ids and order as topics.js, because the monitors, the TV and the
// books of the 3D office open topics by id; only the wording of the titles and questions is the analyst's.
export const topics = [
  { id: "about", nav: "About", title: "Who is Phuc?", icon: UserRound, question: "Hi! Can you introduce Phuc to me?" },
  {
    id: "experience",
    nav: "Experience",
    title: "Work experience",
    icon: BriefcaseBusiness,
    question: "Tell me about Phuc's business analysis experience.",
  },
  { id: "projects", nav: "Projects", title: "Highlight projects", icon: FolderGit2, question: "What projects has Phuc worked on?" },
  { id: "skills", nav: "Skills", title: "BA skills & tools", icon: Wrench, question: "What BA skills and tools does Phuc have?" },
  { id: "education", nav: "Education", title: "Education", icon: GraduationCap, question: "Where did Phuc study?" },
  { id: "certificates", nav: "Certificates", title: "Certificates", icon: Award, question: "Does Phuc have any certificates?" },
  { id: "contact", nav: "Contact", title: "Get in touch", icon: Mail, question: "How can I get in touch with Phuc?" },
]

export const suggestions = [
  { label: "Introduce Phuc", topic: "about" },
  { label: "Show me his projects", topic: "projects" },
  { label: "Work experience", topic: "experience" },
  { label: "Is Phuc a good fit for a Business Analyst role?", prompt: "Is Phuc a good fit for a Business Analyst role?" },
]
