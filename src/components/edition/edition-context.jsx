"use client"

import { createContext, useContext } from "react"
import { editions, getEdition } from "@/data/editions"

// Which telling of the CV the page in front of the visitor shows (src/data/editions.js). The main site never sets
// it and gets the Full-Stack edition; /ba and /ba-3d set "ba". Everything that shows CV content reads it from here.
const EditionContext = createContext(editions.dev)

export function EditionProvider({ id, children }) {
  return <EditionContext.Provider value={getEdition(id)}>{children}</EditionContext.Provider>
}

export const useEdition = () => useContext(EditionContext)
