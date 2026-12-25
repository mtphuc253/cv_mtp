"use client"

import { ChevronRight } from "lucide-react"
import { CV_REFERENCES } from "@/lib/cv-references"

// A native disclosure, closed until asked for. `group/x` names keep a nested arrow from turning with its parent.
function Dropdown({ label, arrow, className, children }) {
  return (
    <details className={className}>
      <summary className="flex cursor-pointer list-none items-center gap-1 py-1 hover:text-foreground [&::-webkit-details-marker]:hidden">
        <ChevronRight className={`size-3.5 transition-transform ${arrow}`} />
        {label}
      </summary>
      {children}
    </details>
  )
}

// Tucked at the bottom of "My CVs": one dropdown for the section, one for each role inside it.
export function CvReferences() {
  return (
    <Dropdown label="Reference CVs" arrow="group-open/refs:rotate-90" className="group/refs text-xs text-muted-foreground">
      <div className="grid gap-1 pt-1 pl-4">
        {CV_REFERENCES.map(({ role, links }) => (
          <Dropdown
            key={role}
            className="group/role"
            arrow="group-open/role:rotate-90"
            label={
              <>
                <span className="font-medium text-foreground">{role}</span> ({links.length})
              </>
            }
          >
            <ul className="grid gap-1.5 py-1 pl-[18px]">
              {links.map(({ name, url, note }) => (
                <li key={url}>
                  <a href={url} target="_blank" rel="noopener noreferrer" className="text-brand-ink underline underline-offset-2">
                    {name}
                  </a>
                  <span className="block">{note}</span>
                </li>
              ))}
            </ul>
          </Dropdown>
        ))}
      </div>
    </Dropdown>
  )
}
