import { createContext, useContext } from "react"

// True when the chat runs inside a screen of the 3D office (/house) rather than as the page at /: the screen's
// keys (A / D and the arrows) then work without clicking into it first.
export const ChatEmbedContext = createContext(false)

export const useChatEmbedded = () => useContext(ChatEmbedContext)
