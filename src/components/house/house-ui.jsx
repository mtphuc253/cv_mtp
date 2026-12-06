// Small pieces the /house page shares: the amber buttons, key names, and which key presses
// belong to the page (a text field, a focused slider) rather than to the game.

// The page's buttons: small amber pills, like the prompt that says what E does.
export const amberButton =
  "pointer-events-auto inline-flex items-center gap-2 rounded-full bg-amber-300 px-3.5 py-2 text-xs font-semibold text-zinc-950 shadow-lg ring-1 ring-black/10 transition hover:bg-amber-200 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-200"

// A key name, small, inside a button or a line of help.
export function Kbd({ children, className = "bg-black/15" }) {
  return <kbd className={`rounded px-1.5 py-px font-sans text-[10px] font-bold leading-4 ${className}`}>{children}</kbd>
}

const KEYLESS_INPUTS = ["range", "color", "checkbox", "radio", "button", "submit"]

// Should the game leave this key alone? Typing in a field, the arrows on a focused slider, and Space or Enter
// on a button reached with the keyboard all belong to the page. A button that was just clicked keeps focus but
// doesn't take the game's keys.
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
