/**
 * Runs inside the page through `chrome.scripting`, in the extension's isolated world. The browser
 * copies the function's source, so it may use nothing outside itself. Returns null where the
 * element is not in this frame.
 */
export type PageAction = "fill" | "select" | "click" | "click_events" | "rect"
export interface PageResult { ok: boolean; value?: string; rect?: { x: number; y: number } }

export async function act(action: PageAction, selector: string, value: string): Promise<PageResult | null> {
  const find = (root: Document | ShadowRoot): HTMLElement | null => {
    const hit = root.querySelector<HTMLElement>(selector)
    if (hit) return hit
    for (const el of root.querySelectorAll<HTMLElement>("*")) {
      const shadow = chrome.dom.openOrClosedShadowRoot(el)
      const inner = shadow && find(shadow as ShadowRoot)
      if (inner) return inner
    }
    return null
  }
  const el = find(document)
  if (!el) return null
  // Lets the page's own handlers and rendering run. Timers fire once a second in a background tab;
  // messages are not held back.
  const settle = () => new Promise((r) => {
    const { port1, port2 } = new MessageChannel()
    let turns = 0
    port1.onmessage = () => (++turns < 5 ? port2.postMessage(0) : (port1.close(), r(0)))
    port2.postMessage(0)
  })

  if (action === "fill" || action === "select") {
    const field = el as HTMLInputElement
    // From the isolated world this reaches the native setter, so a framework that tracks the
    // value on its own side sees that it changed.
    field.value = value
    field.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true, data: value, inputType: "insertText" }))
    field.dispatchEvent(new Event("change", { bubbles: true }))
    await settle()
    return { ok: field.value === value, value: field.value }
  }

  el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" })
  const box = el.getBoundingClientRect()
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  if (action === "rect") return { ok: true, rect: at }
  if (action === "click") {
    el.click()
    return { ok: true }
  }
  const mouse = { bubbles: true, cancelable: true, composed: true, view: window, clientX: at.x, clientY: at.y, button: 0 }
  const pointer = { ...mouse, pointerId: 1, pointerType: "mouse", isPrimary: true }
  el.dispatchEvent(new PointerEvent("pointerover", pointer))
  el.dispatchEvent(new PointerEvent("pointerenter", { ...pointer, bubbles: false }))
  el.dispatchEvent(new MouseEvent("mouseover", mouse))
  el.dispatchEvent(new MouseEvent("mouseenter", { ...mouse, bubbles: false }))
  el.dispatchEvent(new PointerEvent("pointerdown", { ...pointer, buttons: 1 }))
  el.dispatchEvent(new MouseEvent("mousedown", { ...mouse, buttons: 1, detail: 1 }))
  el.focus({ preventScroll: true })
  el.dispatchEvent(new PointerEvent("pointerup", pointer))
  el.dispatchEvent(new MouseEvent("mouseup", { ...mouse, detail: 1 }))
  // A link that opens a new tab would put it in front of the user's. With Ctrl held it opens behind.
  const link = el.closest("a[href]") as HTMLAnchorElement | null
  const newTab = !!link && link.target !== "" && link.target !== "_self"
  el.dispatchEvent(new MouseEvent("click", { ...mouse, detail: 1, ctrlKey: newTab }))
  return { ok: true }
}
