/** Buttons that must not be hit by a press on its way to something else. */

/** Before this a yes, Continue or letting agents go on is not taken: the user may have been typing, or pressing something else at that spot. */
const ARM_MS = 1000

/** With where they were last. */
const guarded = new Map<HTMLButtonElement, { at: number; timer?: ReturnType<typeof setTimeout>; ready: (yes: boolean) => void }>()
export function guard(b: HTMLButtonElement, ready: (yes: boolean) => void = () => {}): HTMLButtonElement {
  b.disabled = true
  // A key that was held down before the window came may not say yes.
  b.addEventListener("keydown", (e) => { if (e.repeat) e.preventDefault() })
  guarded.set(b, { at: NaN, ready })
  return b
}
/** Those that are new, or have moved since the last time, wait once more. `top` stays where it is when the rest is scrolled. */
export function arm(top?: HTMLElement): void {
  for (const [b, it] of guarded) {
    if (!b.isConnected) { clearTimeout(it.timer); guarded.delete(b); continue }
    const at = b.getBoundingClientRect().top + (top?.contains(b) ? 0 : scrollY)
    if (Math.abs(at - it.at) < 4) continue
    const seen = !Number.isNaN(it.at)
    it.at = at
    // Whoever has gone to it with the keyboard cannot miss it.
    if (seen && b.matches(":focus-visible")) continue
    clearTimeout(it.timer)
    b.disabled = true; it.ready(false)
    it.timer = setTimeout(() => { b.disabled = false; it.ready(true) }, ARM_MS)
  }
}
// A window that comes to the front is as new to the user as one that has just been made.
function again(): void {
  if (document.hidden) return
  for (const it of guarded.values()) it.at = NaN
  arm()
}
document.addEventListener("visibilitychange", again)
// One that lay behind another window was never hidden. It only gets the focus back.
window.addEventListener("focus", again)
/** A card comes up from under the edge, so that one sees where it is from. */
export const rise = <T extends HTMLElement>(el: T): T => { el.classList.add("rises"); return el }
