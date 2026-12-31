import ReactMarkdown from "react-markdown"
import css from "@/components/chat/stage.module.css"

// react-markdown passes the hast `node` to every renderer; drop it so it never reaches the DOM.
const components = {
  a: function MarkdownLink({ node, ...props }) {
    return <a {...props} target="_blank" rel="noopener noreferrer" />
  },
}

export function Markdown({ children }) {
  return (
    <div className={css.markdown}>
      <ReactMarkdown components={components}>{children}</ReactMarkdown>
    </div>
  )
}
