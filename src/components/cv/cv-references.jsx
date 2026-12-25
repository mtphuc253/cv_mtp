"use client"

import { ChevronRight } from "lucide-react"
import { CV_REFERENCES } from "@/lib/cv-references"

// Tucked at the bottom of "My CVs" and closed until asked for.
export function CvReferences() {
  return (
    <details className="group text-xs text-muted-foreground">
      <summary className="flex cursor-pointer list-none items-center gap-1 py-1 hover:text-foreground [&::-webkit-details-marker]:hidden">
        <ChevronRight className="size-3.5 transition-transform group-open:rotate-90" />
        Reference CVs
      </summary>
      <div className="grid gap-3 pt-2">
        {CV_REFERENCES.map(({ role, links }) => (
          <section key={role}>
            <h3 className="font-medium text-foreground">
              {role} <span className="font-normal text-muted-foreground">({links.length})</span>
            </h3>
            <ul className="mt-1.5 grid gap-1.5">
              {links.map(({ name, url, note }) => (
                <li key={url}>
                  <a href={url} target="_blank" rel="noopener noreferrer" className="text-brand-ink underline underline-offset-2">
                    {name}
                  </a>
                  <span className="block">{note}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </details>
  )
}
