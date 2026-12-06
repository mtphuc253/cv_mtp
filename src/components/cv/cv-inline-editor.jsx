"use client"

import { useEffect, useRef, useState } from "react"
import { EditorContent, Extension, useEditor, useEditorState } from "@tiptap/react"
import StarterKit from "@tiptap/starter-kit"
import { Link2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { docToInline, inlineToDoc } from "@/lib/cv-inline"
import { toHref } from "@/lib/cv-url"
import { cn } from "@/lib/utils"

// One-line text with links: for the titles, organizations, periods, skills and certificate names
// that are plain strings. Select some words and press the link button to turn them into a link;
// with nothing selected the address itself is inserted. The stored value is the string described
// in lib/cv-inline.js ("[label](address)" for each link, plain text otherwise).

// Only text and links: no formatting, no lists, and Enter never starts a new line.
const SINGLE_LINE = Extension.create({
  name: "singleLine",
  priority: 1000,
  addKeyboardShortcuts: () => ({ Enter: () => true, "Shift-Enter": () => true, "Mod-Enter": () => true }),
})

const EXTENSIONS = [
  StarterKit.configure({
    heading: false,
    blockquote: false,
    bulletList: false,
    orderedList: false,
    listItem: false,
    listKeymap: false,
    code: false,
    codeBlock: false,
    horizontalRule: false,
    bold: false,
    italic: false,
    underline: false,
    strike: false,
    hardBreak: false,
    trailingNode: false,
    link: { openOnClick: false, autolink: true, defaultProtocol: "https" },
  }),
  SINGLE_LINE,
]

function LinkBar({ editor, onClose }) {
  const [url, setUrl] = useState(() => editor.getAttributes("link").href ?? "")

  const apply = () => {
    const text = url.trim()
    if (!text) editor.chain().focus().extendMarkRange("link").unsetLink().run()
    else {
      const href = toHref(text)
      if (!href) return
      if (editor.state.selection.empty && !editor.isActive("link")) {
        editor.chain().focus().insertContent({ type: "text", text, marks: [{ type: "link", attrs: { href } }] }).run()
      } else {
        editor.chain().focus().extendMarkRange("link").setLink({ href }).run()
      }
    }
    onClose()
  }

  return (
    <div className="flex items-center gap-2 border-t bg-secondary/50 p-1.5">
      <Input
        autoFocus
        aria-label="Link address"
        placeholder="https://example.com"
        value={url}
        onChange={(event) => setUrl(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault()
            apply()
          } else if (event.key === "Escape") onClose()
        }}
        className="h-8 bg-card"
      />
      <Button size="sm" onClick={apply}>
        {url.trim() ? "Apply" : "Remove"}
      </Button>
    </div>
  )
}

// `value` and `onChange` are the stored string. The editor keeps its own state while typing and
// only loads `value` again when it was changed from outside (another CV opened, a file imported).
export function CvInlineEditor({ value, onChange, label, placeholder, rows = 1 }) {
  const emitted = useRef(value)
  const onChangeRef = useRef(onChange)
  const [linkOpen, setLinkOpen] = useState(false)

  useEffect(() => {
    onChangeRef.current = onChange
  })

  const editor = useEditor({
    extensions: EXTENSIONS,
    content: inlineToDoc(value),
    immediatelyRender: false,
    editorProps: { attributes: { role: "textbox", "aria-label": label } },
    onUpdate: ({ editor: e }) => {
      emitted.current = docToInline(e.getJSON())
      onChangeRef.current(emitted.current)
    },
  })

  useEffect(() => {
    if (!editor || value === emitted.current) return
    emitted.current = value
    editor.commands.setContent(inlineToDoc(value), { emitUpdate: false })
  }, [editor, value])

  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({ link: Boolean(e?.isActive("link")) }),
  })

  return (
    <div className="cv-inline overflow-hidden rounded-md border border-input bg-card shadow-xs transition-[color,box-shadow] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50">
      <div className="flex items-start">
        <div className="relative min-w-0 flex-1" style={{ "--rows": rows }}>
          {!value && placeholder && (
            <span aria-hidden className="pointer-events-none absolute left-3 top-[0.4rem] truncate text-sm text-muted-foreground/70">
              {placeholder}
            </span>
          )}
          <EditorContent editor={editor} />
        </div>
        <button
          type="button"
          title="Link: select some text first, then press this"
          aria-label={`Add a link to ${label}`}
          aria-pressed={state.link || linkOpen}
          disabled={!editor}
          // Keep the selection in the editor when the button is pressed.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => setLinkOpen((open) => !open)}
          className={cn(
            "m-1 grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-30",
            (state.link || linkOpen) && "bg-brand-soft text-brand-ink hover:bg-brand-soft",
          )}
        >
          <Link2 className="size-4" />
        </button>
      </div>
      {editor && linkOpen && <LinkBar editor={editor} onClose={() => setLinkOpen(false)} />}
    </div>
  )
}
