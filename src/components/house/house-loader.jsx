"use client"

import dynamic from "next/dynamic"

// three.js is only ever fetched on this route, and only in the browser.
const HouseExperience = dynamic(() => import("./house-experience"), {
  ssr: false,
  loading: () => (
    <div className="fixed inset-0 grid place-items-center bg-[#1b1b1f] text-sm text-white/60">Setting up the office…</div>
  ),
})

export function HouseLoader() {
  return <HouseExperience />
}
