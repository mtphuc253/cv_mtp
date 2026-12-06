const KEYLESS_INPUTS = ["range", "color", "checkbox", "radio", "button", "submit"]

// Should a page-wide shortcut leave this key alone? Typing in a field, the arrows on a focused slider, and Space or
// Enter on a button reached with the keyboard all belong to the page. A button that was just clicked keeps focus
// but doesn't take the shortcut keys.
export function pageOwnsKey(e) {
  const el = e.target
  if (!(el instanceof HTMLElement)) return false
  if (el.isContentEditable || el.tagName === "TEXTAREA" || el.tagName === "SELECT") return true
  if (el.tagName === "INPUT") {
    if (!KEYLESS_INPUTS.includes(el.type)) return true
    return el.type === "range" && e.code.startsWith("Arrow")
  }
  if (el.tagName === "BUTTON" || el.tagName === "A") return (e.code === "Space" || e.code === "Enter") && el.matches(":focus-visible")
  return false
}

// A modal picture (a screenshot opened full size) takes the keys first.
export const modalOpen = () => Boolean(document.querySelector('[role="dialog"][aria-modal="true"]'))

// A / D or the left and right arrows: -1, 1, or 0 for any other key.
export const sideStep = (e) => (e.code === "KeyA" || e.code === "ArrowLeft" ? -1 : e.code === "KeyD" || e.code === "ArrowRight" ? 1 : 0)
