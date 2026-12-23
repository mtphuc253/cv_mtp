"use client"

import { useEffect } from "react"
import Link from "next/link"
import { AnimatePresence, MotionConfig, motion } from "framer-motion"
import { Box, Download } from "lucide-react"
import { ChatEmbedContext } from "@/components/chat/chat-embed"
import { ChatGlow } from "@/components/chat/chat-glow"
import { ChatHome } from "@/components/chat/chat-home"
import { ChatSidebar } from "@/components/chat/chat-sidebar"
import { ChatThread } from "@/components/chat/chat-thread"
import { Logo } from "@/components/chat/logo"
import { EditionProvider, useEdition } from "@/components/edition/edition-context"
import { SidebarInset, SidebarProvider, SidebarTrigger, useSidebar } from "@/components/ui/sidebar"
import { useChat } from "@/hooks/use-chat"
import { modalOpen, pageOwnsKey, sideStep } from "@/lib/page-keys"
import { cn } from "@/lib/utils"

function ChatHeader({ embedded }) {
  const { open, isMobile } = useSidebar()
  const { profile, housePath } = useEdition()
  const sidebarHidden = isMobile || !open

  return (
    <header className="relative z-10 flex h-16 shrink-0 items-center gap-2 px-3 sm:px-4">
      {sidebarHidden && (
        <>
          <SidebarTrigger className="size-10 text-muted-foreground hover:bg-white/10" />
          <div className="flex items-center gap-2.5 pl-1">
            <Logo className="size-7" />
            <span className="text-[17px] font-medium tracking-tight">Phuc AI</span>
          </div>
        </>
      )}
      {/* the same portfolio as a 3D office you walk round (not on a screen that is already in it) */}
      {!embedded && (
        <Link
          href={housePath}
          aria-label="3D office"
          className="ml-auto inline-flex h-10 items-center gap-2 rounded-full border border-white/15 px-4 text-sm font-medium text-foreground transition-colors hover:bg-white/10"
        >
          <Box className="size-4" />
          <span className="hidden sm:inline">3D office</span>
        </Link>
      )}
      {/* Same pill Gemini uses for its "Sign in" button. An edition without a résumé PDF has no button. */}
      {profile.cvUrl && (
        <a
          href={profile.cvUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            "inline-flex h-10 items-center gap-2 rounded-full bg-[#004a77] px-5 text-sm font-medium text-[#c2e7ff] transition-colors hover:bg-[#005a92]",
            embedded && "ml-auto",
          )}
        >
          <Download className="size-4" />
          Download CV
        </a>
      )}
    </header>
  )
}

// On a screen in the 3D office, A / D or the arrows open the previous / next topic in the sidebar, like a
// remote. Certificates keeps them for its own certificates (certificate-browser.jsx).
function useTopicKeys(enabled, activeId, openThread) {
  const { topics } = useEdition()
  useEffect(() => {
    if (!enabled) return
    const onKey = (e) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || pageOwnsKey(e) || modalOpen()) return
      if (activeId === "certificates") return
      const dir = sideStep(e)
      if (!dir) return
      e.preventDefault()
      const i = topics.findIndex((t) => t.id === activeId)
      const next = i < 0 ? (dir > 0 ? 0 : topics.length - 1) : (i + dir + topics.length) % topics.length
      openThread(topics[next].id)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [enabled, activeId, openThread, topics])
}

function ChatLayout({ chat, embedded }) {
  const { open, isMobile } = useSidebar()
  const { activeThread } = chat
  const activeId = activeThread?.id ?? null
  useTopicKeys(embedded, activeId, chat.openThread)

  // On a screen the sidebar is a column of the screen, not fixed to the window's side (the screen is scaled, and
  // a fixed sidebar would sit on the window). A phone still gets the drawer.
  const column = embedded && !isMobile

  return (
    <>
      {(!column || open) && (
        <ChatSidebar
          collapsible={column ? "none" : "offcanvas"}
          activeId={activeId}
          recentThreads={chat.recentThreads}
          onNewChat={chat.newChat}
          onOpenThread={chat.openThread}
        />
      )}
      <SidebarInset className={cn("min-w-0 overflow-hidden", embedded ? "h-full" : "h-svh")}>
        <ChatGlow />
        <ChatHeader embedded={embedded} />
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={activeThread?.id ?? "home"}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            className="relative z-10 flex min-h-0 flex-1 flex-col"
          >
            {activeThread ? (
              <ChatThread
                thread={activeThread}
                revealed={chat.revealed}
                onReveal={chat.reveal}
                onSend={chat.send}
                onStop={chat.stop}
                streaming={chat.streaming}
              />
            ) : (
              <ChatHome onSend={chat.send} onStop={chat.stop} streaming={chat.streaming} onOpenTopic={chat.openThread} />
            )}
          </motion.div>
        </AnimatePresence>
      </SidebarInset>
    </>
  )
}

function ChatBody({ embedded, initialTopic }) {
  const chat = useChat(initialTopic)

  return (
    <ChatEmbedContext.Provider value={embedded}>
      <MotionConfig reducedMotion="user">
        <SidebarProvider className={embedded ? "h-full min-h-0 overflow-hidden bg-background font-sans text-foreground" : undefined}>
          <ChatLayout chat={chat} embedded={embedded} />
        </SidebarProvider>
      </MotionConfig>
    </ChatEmbedContext.Provider>
  )
}

// The chat. `embedded`: it runs inside a screen of the 3D office (/house), filling its box rather than the window,
// opened on `initialTopic`. `edition` picks the telling of the CV it shows ("ba" for /ba); on a screen of the 3D
// office it is left out and the room's edition applies.
export function ChatApp({ embedded = false, initialTopic, edition }) {
  const inherited = useEdition()
  return (
    <EditionProvider id={edition ?? inherited.id}>
      <ChatBody embedded={embedded} initialTopic={initialTopic} />
    </EditionProvider>
  )
}
