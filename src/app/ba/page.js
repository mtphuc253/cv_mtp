import { ChatApp } from "@/components/chat/chat-app"

// The Business Analyst edition of the portfolio chat (the Full-Stack edition lives at /): the same Phuc AI, told
// from the analyst's side. Content: src/data/ba/.
export const metadata = {
  title: "Mai Tan Phuc — Business Analyst",
  description:
    "Chat with Phuc AI to explore the business analysis experience, projects and skills of Mai Tan Phuc: requirements, BPMN and UML models, UAT, SQL and Power BI, and AI-assisted analysis.",
}

export default function BusinessAnalystPage() {
  return <ChatApp edition="ba" />
}
