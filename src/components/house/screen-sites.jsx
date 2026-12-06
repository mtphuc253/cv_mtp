"use client"

import { ChatApp } from "@/components/chat/chat-app"

// What the monitors and the TV show once they are on: the chat from /, each opened on its own topic (the first
// monitor on Work experience, the second on Highlight projects, the TV on Certificates). The visitor can open any
// other topic from its sidebar, or with A / D, and ask Phuc AI a question in the box.
//
// It is laid out at a desktop width (house-overlay.jsx scales it onto the glass); on a phone it fills the screen
// at the phone's own width.

function ExperienceScreen() {
  return <ChatApp embedded initialTopic="experience" />
}

function ProjectsScreen() {
  return <ChatApp embedded initialTopic="projects" />
}

function CertificatesScreen() {
  return <ChatApp embedded initialTopic="certificates" />
}

export const SCREEN_SITES = {
  experience: ExperienceScreen,
  projects: ProjectsScreen,
  certificates: CertificatesScreen,
}
