import { toHref } from "@/lib/cv-url"

// Links inside the one-line fields (titles, organizations, periods, skills, certificate names...).
// These fields stay plain strings, so old data and imported files keep working; a link is written
// the Markdown way: "Project Management [(verify)](https://coursera.org/verify/ABC)". Text with no
// such token is just text. Stored data can come from an imported file, so an address is only used
// when `toHref` accepts it (http, https, mailto, tel); anything else stays literal text.
//
//   parseInline("See [my site](example.com)")  ->  [{ text: "See " }, { text: "my site", href: "https://example.com" }]

const TOKEN = /\[((?:\\.|[^\]\\])+)\]\(([^()\s]+)\)/g

export function parseInline(value) {
  const text = typeof value === "string" ? value : ""
  const parts = []
  let last = 0
  for (const match of text.matchAll(TOKEN)) {
    const href = toHref(match[2])
    if (!href) continue
    if (match.index > last) parts.push({ text: text.slice(last, match.index) })
    parts.push({ text: match[1].replace(/\\(.)/g, "$1"), href })
    last = match.index + match[0].length
  }
  if (last < text.length) parts.push({ text: text.slice(last) })
  return parts
}

// What a reader sees, links removed: used for the collapsed rows in the editor and for list splitting.
export const inlineText = (value) =>
  parseInline(value)
    .map((part) => part.text)
    .join("")

// One link as it is stored.
export const linkToken = (label, href) => `[${label.replace(/[\\[\]]/g, "\\$&")}](${href.replace(/[()\s]/g, (c) => encodeURIComponent(c))})`

// Splits on a separator (a RegExp) that is not part of a link: "React, [Next.js](a,b), Node" has 3 items.
export function splitInline(value, separator) {
  const text = typeof value === "string" ? value : ""
  const tokens = []
  const masked = text.replace(TOKEN, (token) => `\u0000${tokens.push(token) - 1}\u0000`)
  return masked
    .split(separator)
    .map((part) => part.replace(/\u0000(\d+)\u0000/g, (_, index) => tokens[Number(index)]).trim())
    .filter(Boolean)
}

// Editor <-> stored string. The editor works on a ProseMirror document: one paragraph whose text
// nodes may carry a `link` mark.
export function inlineToDoc(value) {
  const content = parseInline(value)
    .filter((part) => part.text)
    .map((part) => ({ type: "text", text: part.text, ...(part.href ? { marks: [{ type: "link", attrs: { href: part.href } }] } : {}) }))
  return { type: "doc", content: [{ type: "paragraph", ...(content.length ? { content } : {}) }] }
}

export function docToInline(doc) {
  return (doc?.content ?? [])
    .map((block) =>
      (block.content ?? [])
        .map((node) => {
          if (node.type !== "text") return ""
          const mark = node.marks?.find((m) => m.type === "link")
          return mark?.attrs?.href ? linkToken(node.text, mark.attrs.href) : node.text
        })
        .join(""),
    )
    .join(" ")
}
