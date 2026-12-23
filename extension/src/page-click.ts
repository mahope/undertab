/** `click`: pointer and mouse events in the page, and an honest account of what came of them. */
namespace Page {
  export interface Click {
    /** The `click` event reached the element. Says nothing about what the page did with it. */
    sent: boolean
    /** What was hit, or would have been. */
    hit: Facts
    /** Why it was not sent. */
    problem?: string
    /** What lies on top, if that is why. */
    covered?: string
    /**
     * What was seen to change after the click: "address", "content", "value", "focus" or "left" when
     * the page went away. Empty means that nothing was seen, not that nothing happened. A page that
     * changes by itself can be the cause as well.
     */
    changed: string[]
  }

  /** The innermost element at a point of the window. */
  function at(x: number, y: number): Element | null {
    let hit = Document.prototype.elementFromPoint.call(document, x, y)
    for (let inside = hit && shadow(hit); inside; inside = hit && shadow(hit)) {
      const inner = DocumentFragment.prototype.isPrototypeOf(inside) ? inside.elementFromPoint(x, y) : null
      if (!inner || inner === hit) break
      hit = inner
    }
    return hit
  }
  const call = (el: Element) => { const { all: [name] } = names(el); return `${kind(el) ?? get.tag(el)}${name ? ` "${clean(name, 80)}"` : ""}` }

  export interface Point { x: number; y: number; on: Element }
  /** A point where the element is on top, trying its middle first. Otherwise what covers the middle. */
  export function point(el: Element): Point | { covered: string } {
    Element.prototype.scrollIntoView.call(el, { block: "center", inline: "center", behavior: "instant" })
    const target = pressed(el)
    let covered = ""
    // A link over two lines is two boxes, and the middle of both together can be outside it.
    for (const b of [...Element.prototype.getClientRects.call(el)].filter((r) => r.width && r.height).slice(0, 3)) {
      for (const [fx, fy] of [[0.5, 0.5], [0.25, 0.5], [0.75, 0.5], [0.5, 0.25], [0.5, 0.75]] as const) {
        const x = b.x + b.width * fx, y = b.y + b.height * fy, on = at(x, y)
        if (on && (within(on, el) || within(on, target)) && pressed(on) === target) return { x, y, on }
        // The label around a hidden control is as good as the control.
        if (on && within(el, on) && on instanceof HTMLLabelElement) return { x, y, on }
        covered ||= on ? call(kind(pressed(on)) ? pressed(on) : on) : "nothing: it is outside the window"
      }
    }
    return { covered: covered || "nothing: it has no size" }
  }

  /** Which of the window's frames an element shows. Frames in a shadow root have no number. */
  export const frameNumber = (el: Element): number => {
    if (!(el instanceof HTMLIFrameElement || el instanceof HTMLFrameElement)) return -1
    for (let i = 0; i < length; i++) if (window[i] === el.contentWindow) return i
    return -1
  }
  /** Turns a point in a frame into a point in this window, if nothing covers the frame there. */
  export function outward(index: number, from: { x: number; y: number }): Answer {
    const el = [...all(document, "iframe,frame")].find((f) => frameNumber(f) === index) as HTMLElement | undefined
    if (!el) return { problem: "the page changed on the way to the element" }
    const b = box(el), style = getComputedStyle(el), sx = b.width / el.offsetWidth, sy = b.height / el.offsetHeight
    const x = b.x + (el.clientLeft + parseFloat(style.paddingLeft) + from.x) * sx, y = b.y + (el.clientTop + parseFloat(style.paddingTop) + from.y) * sy
    const on = at(x, y)
    return on === el ? { point: { x, y } } : { problem: `the element is covered by ${on ? call(on) : "nothing: it is outside the window"}` }
  }

  /** The click whose effects are being looked for. One is enough: the next click starts over. */
  let watch: { seen: Set<string>; active: Element | null; look: () => void; stop: () => void } | null = null
  export function observe(el: Element): void {
    watch?.stop()
    const seen = new Set<string>(), address = location.href, before = fieldText()
    const observer = new MutationObserver(() => seen.add("content"))
    const deep = { subtree: true, childList: true, characterData: true, attributes: true }
    observer.observe(document, deep)
    // Changes in a shadow root are not seen from outside it.
    for (let root = rootOf(el); root instanceof ShadowRoot; root = rootOf(root.host)) observer.observe(root, deep)
    const look = () => {
      if (observer.takeRecords().length) seen.add("content")
      if (location.href !== address) seen.add("address")
      if (activeElement() !== watch?.active) seen.add("focus")
      if (fieldText() !== before) seen.add("value")
    }
    watch = { seen, active: activeElement(), look, stop: () => observer.disconnect() }
  }
  const fieldText = () => hash([...all(document, "input,textarea,select")].map((f) => (f instanceof HTMLInputElement && /^(checkbox|radio)$/.test(f.type) ? f.checked : (f as HTMLInputElement).value)).join("\n"))
  /** What has changed since the last click. The worker asks again for a while: it has timers, we have not. */
  export const seen = (): string[] => { watch?.look(); return [...(watch?.seen ?? [])] }

  /** `token`: act only if this is still what was looked at when the click was allowed. */
  export async function click(el: Element, token?: string): Promise<Click> {
    const hit = facts(el), target = pressed(el), no = (problem: string, more = {}): Click => ({ sent: false, hit, problem, changed: [], ...more })
    if (token && token !== hit.token) return no("the element or its form has changed since the click was allowed")
    if (matches(target, ":disabled")) return no("the element is disabled")
    if (hit.download) return no("a download link is not clicked; use download")
    if (target instanceof HTMLInputElement && target.type === "file") return no("a click opens no file chooser here; use upload")
    if (target instanceof HTMLSelectElement) return no("a click opens no list here; use select")
    const place = point(el)
    if ("covered" in place) return no("the element is covered", { covered: place.covered })
    const { x, y, on } = place
    observe(el)

    const mouse = { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, screenX: screenX + x, screenY: screenY + y, button: 0 }
    const pointer = { ...mouse, pointerId: 1, pointerType: "mouse", isPrimary: true, width: 1, height: 1 }
    const send = (event: Event) => EventTarget.prototype.dispatchEvent.call(on, event)
    const path: Element[] = []
    for (let up_: Element | null = on; up_; up_ = up(up_)) path.unshift(up_)
    send(new PointerEvent("pointerover", pointer))
    for (const p of path) EventTarget.prototype.dispatchEvent.call(p, new PointerEvent("pointerenter", { ...pointer, bubbles: false, cancelable: false }))
    send(new MouseEvent("mouseover", mouse))
    for (const p of path) EventTarget.prototype.dispatchEvent.call(p, new MouseEvent("mouseenter", { ...mouse, bubbles: false, cancelable: false }))
    send(new PointerEvent("pointermove", pointer))
    send(new MouseEvent("mousemove", mouse))
    const legacy = send(new PointerEvent("pointerdown", { ...pointer, buttons: 1, pressure: 0.5 }))
    if (!legacy || send(new MouseEvent("mousedown", { ...mouse, buttons: 1, detail: 1 }))) {
      let focusable: Element | null = on
      while (focusable && !matches(focusable, "a[href],button,input,select,textarea,summary,[tabindex],[contenteditable]:not([contenteditable=false])")) focusable = up(focusable)
      focus(focusable)
      if (watch) watch.active = activeElement() // Our doing, not the page's.
    }
    send(new PointerEvent("pointerup", pointer))
    if (legacy) send(new MouseEvent("mouseup", { ...mouse, detail: 1 }))

    // The page has had the press. If it used it to turn this into another button, stop here.
    if (!get.connected(on)) { await settle(); return no("the page took the element away as it was pressed", { changed: seen() }) }
    const now = facts(el)
    if (now.type !== hit.type || now.target !== hit.target || now.newTab !== hit.newTab || now.labels.join("\n") !== hit.labels.join("\n") || now.form?.method !== hit.form?.method)
      return no("the page changed the element as it was pressed", { changed: seen() })
    // A link or form that opens a new tab would put it in front of the user's. With Ctrl held it opens
    // behind, but Chromium believes an extension's Ctrl on a MouseEvent only.
    send(hit.newTab ? new MouseEvent("click", { ...mouse, detail: 1, ctrlKey: true }) : new PointerEvent("click", { ...pointer, detail: 1 }))
    await settle()
    return { sent: true, hit, changed: seen() }
  }
}
