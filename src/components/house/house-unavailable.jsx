"use client"

import Link from "next/link"
import { useEdition } from "@/components/edition/edition-context"

// What the page shows when the 3D office can't run here (no WebGL 2, a blocked asset, a stale cached build): the
// way back to the chatbot, instead of the framework's blank "Application error". `detail` is the technical reason,
// small, so it can be quoted when someone reports it.
export function HouseUnavailable({ reason = "WebGL 2 is unavailable here.", detail, onReload }) {
  const { chatPath } = useEdition()
  return (
    <div className="fixed inset-0 grid place-items-center bg-[#1b1b1f] p-6 text-center text-white">
      <div className="max-w-sm">
        <p className="text-lg font-medium">This browser can&apos;t show the 3D house.</p>
        <p className="mt-2 text-sm text-white/60">{reason} The PHUC AI chatbot has everything.</p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <Link href={chatPath} className="inline-flex rounded-full bg-[#004a77] px-5 py-2.5 text-sm font-medium text-[#c2e7ff]">
            Open the PHUC AI chatbot
          </Link>
          {onReload && (
            <button
              type="button"
              onClick={onReload}
              className="inline-flex rounded-full border border-white/20 px-5 py-2.5 text-sm font-medium text-white/80 hover:bg-white/10"
            >
              Try again
            </button>
          )}
        </div>
        {detail && <p className="mt-4 break-words text-[11px] leading-snug text-white/35">{detail}</p>}
      </div>
    </div>
  )
}
