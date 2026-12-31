"use client"

import { useCallback, useEffect, useReducer, useRef } from "react"
import { useEdition } from "@/components/edition/edition-context"

export const MAX_INPUT = 500

const GENERIC_ERROR = "Couldn't reach the AI assistant. Please check your connection and try again."

let counter = 0
const uid = () => `turn-${Date.now().toString(36)}-${counter++}`

// One conversation. A turn is a question and its answer: either a part of the CV (`topic`, a ready-made answer) or
// something the visitor typed, answered by the assistant. `topic` is the part on the stage, and `focus` is the turn
// to bring into view (`n` changes each time, so the same turn can be asked for twice).
const topicTurn = (t) => ({ id: t.id, topic: t.id, question: t.question })

function createInitialState(initialTopic, topicById) {
  const first = topicById[initialTopic]
  return { turns: first ? [topicTurn(first)] : [], topic: first ? first.id : "home", focus: null, streaming: null }
}

const patch = (turns, id, change) => turns.map((t) => (t.id === id ? { ...t, ...change(t) } : t))
const bring = (state, id) => ({ id, n: (state.focus?.n ?? 0) + 1 })

function reducer(state, action) {
  switch (action.type) {
    case "OPEN": {
      const { id } = action.turn
      const asked = state.turns.some((t) => t.id === id)
      return { ...state, turns: asked ? state.turns : [...state.turns, action.turn], topic: id, focus: bring(state, id) }
    }

    case "SHOW":
      return state.topic === action.id ? state : { ...state, topic: action.id }

    case "RESET":
      return { turns: [], topic: "home", focus: null, streaming: null }

    case "START":
      return { ...state, turns: [...state.turns, action.turn], focus: bring(state, action.turn.id), streaming: action.turn.id }

    case "CHUNK":
      return { ...state, turns: patch(state.turns, action.id, (t) => ({ content: t.content + action.text })) }

    case "FINISH":
      return {
        ...state,
        streaming: state.streaming === action.id ? null : state.streaming,
        turns: patch(state.turns, action.id, (t) => ({
          status: action.error ? "error" : "done",
          error: action.error ?? (t.content ? undefined : "Response stopped."),
        })),
      }

    default:
      return state
  }
}

// Only text goes to the API. A ready-made answer is summarised in one line; Gemini already has the full CV in its
// system prompt.
function toHistory(turns, topicById) {
  return turns.flatMap((t) => {
    const answer = t.topic ? `(Showed the "${topicById[t.topic].title}" section of Phuc's portfolio.)` : t.content
    return [{ role: "user", content: t.question }, ...(answer ? [{ role: "assistant", content: answer }] : [])]
  })
}

export function useChat(initialTopic) {
  const { id: editionId, topicById } = useEdition()
  const [state, dispatch] = useReducer(reducer, undefined, () => createInitialState(initialTopic, topicById))
  const stateRef = useRef(state)
  const abortRef = useRef(null)

  useEffect(() => {
    stateRef.current = state
  }, [state])

  useEffect(() => () => abortRef.current?.abort(), [])

  const openTopic = useCallback(
    (id) => {
      if (topicById[id]) dispatch({ type: "OPEN", turn: topicTurn(topicById[id]) })
    },
    [topicById],
  )
  const showTopic = useCallback((id) => dispatch({ type: "SHOW", id }), [])
  const newChat = useCallback(() => {
    abortRef.current?.abort()
    dispatch({ type: "RESET" })
  }, [])
  const stop = useCallback(() => abortRef.current?.abort(), [])

  const send = useCallback(
    async (raw) => {
      const question = raw.trim().slice(0, MAX_INPUT)
      const { turns, streaming } = stateRef.current
      if (!question || streaming) return

      const id = uid()
      const history = [...toHistory(turns, topicById), { role: "user", content: question }]
      dispatch({ type: "START", turn: { id, topic: null, question, content: "", status: "streaming" } })

      const controller = new AbortController()
      abortRef.current = controller
      const finish = (error) => dispatch({ type: "FINISH", id, error })

      try {
        const response = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ messages: history, edition: editionId }),
          signal: controller.signal,
        })

        if (!response.ok || !response.body) {
          const data = await response.json().catch(() => null)
          finish(data?.error || GENERIC_ERROR)
          return
        }

        const reader = response.body.getReader()
        const decoder = new TextDecoder()
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          const text = decoder.decode(value, { stream: true })
          if (text) dispatch({ type: "CHUNK", id, text })
        }
        finish()
      } catch (error) {
        finish(error?.name === "AbortError" ? undefined : GENERIC_ERROR)
      } finally {
        if (abortRef.current === controller) abortRef.current = null
      }
    },
    [editionId, topicById],
  )

  return {
    turns: state.turns,
    topic: state.topic,
    focus: state.focus,
    streaming: Boolean(state.streaming),
    openTopic,
    showTopic,
    newChat,
    send,
    stop,
  }
}
