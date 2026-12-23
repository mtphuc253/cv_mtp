"use client"

import dynamic from "next/dynamic"
import { Component } from "react"
import { EditionProvider } from "@/components/edition/edition-context"
import { HouseUnavailable } from "./house-unavailable"

// three.js is only ever fetched on this route, and only in the browser.
const HouseExperience = dynamic(() => import("./house-experience"), {
  ssr: false,
  loading: () => (
    <div className="fixed inset-0 grid place-items-center bg-[#1b1b1f] text-sm text-white/60">Setting up the office…</div>
  ),
})

// Anything that throws while the room loads or renders (the renderer refusing to start, a model or texture that
// fails to download, a chunk missing after a new deploy) ends here, on a page that explains itself, instead of the
// framework's blank "Application error".
class HouseBoundary extends Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error) {
    console.error("[house] the 3D office failed:", error)
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    return (
      <HouseUnavailable
        reason="Something went wrong while setting up the office."
        detail={String(error?.message ?? error)}
        onReload={() => window.location.reload()}
      />
    )
  }
}

// `edition` is the telling of the CV the room's screens and books show ("ba" for /ba-3d). The provider sits outside
// the error boundary so the fallback page also links back to the right chatbot.
export function HouseLoader({ edition }) {
  return (
    <EditionProvider id={edition}>
      <HouseBoundary>
        <HouseExperience />
      </HouseBoundary>
    </EditionProvider>
  )
}
