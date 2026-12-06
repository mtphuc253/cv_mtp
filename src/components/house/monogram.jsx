import Image from "next/image"
import { profile } from "@/data/profile"
import { cn } from "@/lib/utils"

// Phuc's MTP monogram on a white tile, for the screens and books in the office. The chat at / has its own
// Logo, branded for its assistant; the office is the portfolio itself, so the mark carries the name instead.
export function Monogram({ className }) {
  return (
    <span className={cn("inline-flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-[26%] bg-white", className)}>
      <Image src="/logo.png" alt={profile.name} width={128} height={128} className="size-full object-contain p-[6%]" />
    </span>
  )
}
