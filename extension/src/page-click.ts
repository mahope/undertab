/** `click`: pointer and mouse events in the page, and an honest account of what came of them. */
namespace Page {
  /** A click that was sent. The `click` event reached the element; what the page did with it is not known. */
  export interface Click {
    /** What was hit. */
    hit: Facts
    /**
     * What was seen to change after the click: "address", "content", "value", "focus" or "left" when
     * the page went away. Empty means that nothing was seen, not that nothing happened. A page that
     * changes by itself can be the cause as well.
     */
    changed: string[]
    /** What was pressed was gone before the `click`, so it only got the press. */
    unclicked?: true
  }

  /** The innermost element at a point of the window. */
  export function at(x: number, y: number): Element | null {
    let hit = Document.prototype.elementFromPoint.call(document, x, y)
    for (let inside = hit && shadow(hit); inside; inside = hit && shadow(hit)) {
      const inner = DocumentFragment.prototype.isPrototypeOf(inside) ? inside.elementFromPoint(x, y) : null
      if (!inner || inner === hit) break
      hit = inner
    }
    return hit
  }
  const call = (el: Element) => { const { all: [name] } = names(el); return `${kind(el) ?? get.tag(el)}${name ? ` "${clean(name, 80).replaceAll('"', "'")}"` : ""}` }

  /**
   * Whether a press on what lies at some point counts as one on the element. `real`: with the browser's own
   * input, which can also hit a link inside a drawing that cannot be looked into.
   */
  function counts(el: Element, real = false): (on: Element) => boolean {
    const target = pressed(el), mine = new Set([...names(el).all, ...names(target).all]), wanted = reach(el)
    // What lies inside is as good as the element if it is no button of its own, or one that is called
    // the same, and if a click on it can get to the same things.
    const alike = (a: Element[], b: Element[]) => { const x = new Set(a), y = new Set(b); return x.size === y.size && a.every((e) => y.has(e)) }
    const same = (on: Element) => {
      const { targets, controls, unseen } = reach(on)
      return !(real && unseen) && alike(targets, wanted.targets) && alike([...controls, target], [...wanted.controls, target])
    }
    const part = (on: Element) => {
      for (let at: Element | null = on; at && at !== el && at !== target; at = over(at)) if (kind(at)) {
        const called = names(at).all
        if (!called.length || !called.every((name) => mine.has(name))) return false
      }
      return true
    }
    // The label around a hidden control is as good as the control.
    return (on) => ((within(on, el) || within(on, target)) ? part(on) : on instanceof HTMLLabelElement && within(el, on)) && same(on)
  }

  const UNSEEN = no("not_supported", "the element shows a drawing that cannot be looked into, such as one from another file, so there may be a link in it")
  const hidden = (by: string): Problem => ({ ...no("not_supported", `the element is covered by ${by}. Use or close that first`), covered: true })
  /** When what lies on top is a part of the element that leads somewhere else, such as a link in its own drawing. */
  function ownLink(el: Element, on: Element | null): Problem | null {
    if (!on || !(within(on, el) || within(on, pressed(el)))) return null
    const wanted = reach(el).targets, other = reach(on).targets.find((t) => !wanted.includes(t))
    return other ? no("not_supported", `a drawing or another part of the element holds a ${describe(other)}, and a click there could set that off instead`) : null
  }
  export interface Point { x: number; y: number; on: Element }
  /**
   * A point where the element is on top, trying its middle first. Otherwise what covers the middle.
   * `position` is the one point to try, from the element's corner. `real` as for `counts`.
   */
  export function point(el: Element, position?: { x: number; y: number }, real = false): Point | Problem {
    Element.prototype.scrollIntoView.call(el, { block: "center", inline: "center", behavior: "instant" })
    const good = counts(el, real), unseen = (on: Element | null) => real && on && reach(on).unseen && counts(el)(on)
    if (position) {
      const b = box(el), x = b.x + position.x, y = b.y + position.y, on = at(x, y)
      if (on && good(on)) return { x, y, on }
      if (unseen(on)) return UNSEEN
      return ownLink(el, on) ?? (on && !(position.x < 0 || position.y < 0 || position.x > b.width || position.y > b.height) ? hidden(call(on)) : no("not_supported", "the position is not on the element, or outside the window"))
    }
    let covered = "", dark = false, linked: Problem | null = null
    // A link over two lines is two boxes, and the middle of both together can be outside it.
    for (const b of [...Element.prototype.getClientRects.call(el)].filter((r) => r.width && r.height).slice(0, 3)) {
      for (const [fx, fy] of [[0.5, 0.5], [0.25, 0.5], [0.75, 0.5], [0.5, 0.25], [0.5, 0.75]] as const) {
        const x = b.x + b.width * fx, y = b.y + b.height * fy, on = at(x, y)
        if (on && good(on)) return { x, y, on }
        if (unseen(on)) dark = true
        linked ??= ownLink(el, on)
        if (on) covered ||= call(kind(pressed(on)) ? pressed(on) : on)
      }
    }
    // What is folded away has a place all the same, and there lies the page itself.
    const shown = Element.prototype.checkVisibility.call(el, { visibilityProperty: true })
    return dark ? UNSEEN : linked ?? (covered && shown ? hidden(covered) : no("not_supported", "the element is not shown. It may lie in something that has to be opened first"))
  }

  /**
   * A press from the debugger goes to a point, and the page can put something else there at the last
   * moment. Armed, the page scripts stop a press that lands on anything else. They hear nothing of one
   * that lands in another frame, so they also tell whether the click came.
   */
  let guard: { good: (on: Element) => boolean; until: number; missed: boolean; came: boolean } | null = null
  export const arm = (el: Element): void => { guard = { good: counts(el, true), until: performance.now() + 3000, missed: false, came: false } }
  /** Ends the guard. `missed`: it stopped the press. `came`: the click reached the element. Neither is said by a new document. */
  export const disarm = (): { missed?: boolean; came?: boolean } => { const { missed, came } = guard ?? {}; guard = null; return missed === undefined ? {} : { missed, came: came! } }
  export const PRESS = ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]
  export function onPress(e: MouseEvent): void {
    // Expires by itself, or a click of the user's could meet it if the worker is gone.
    if (!guard || !e.isTrusted || e.timeStamp > guard.until) return
    // The rest of the press goes where this one went. The page may have heard it first and moved things
    // since, so its own target counts. Only what lies in a closed shadow root has to be looked up.
    const { good } = guard, lands = () => {
      const on = e.composedPath()[0], inner = on instanceof Element && shadow(on) ? at(e.clientX, e.clientY) : null
      return on instanceof Element && (good(on) || (!!inner && within(inner, on) && good(inner)))
    }
    if (e.type === "pointerdown") guard.missed = !lands()
    // A click that ends up elsewhere, because the page moved things between press and release, stops here.
    const astray = e.type === "click" && !guard.missed && !lands()
    if (e.type === "click" && !guard.missed && !astray) guard.came = true
    if (guard.missed || astray) { e.preventDefault(); e.stopImmediatePropagation() }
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
    if (!el) return no("not_found", "the page changed on the way to the element")
    const b = box(el), style = getComputedStyle(el), sx = b.width / el.offsetWidth, sy = b.height / el.offsetHeight
    const x = b.x + (el.clientLeft + parseFloat(style.paddingLeft) + from.x) * sx, y = b.y + (el.clientTop + parseFloat(style.paddingTop) + from.y) * sy
    const on = at(x, y)
    return on === el ? { point: { x, y } } : on ? hidden(call(on)) : no("not_supported", "the element is outside the window")
  }

  export interface Box { x: number; y: number; width: number; height: number }
  const boxOf = ({ x, y, width, height }: DOMRect): Box => ({ x, y, width, height })
  /** Where in the window the fields are whose content is never shown, for a picture of the page. */
  export const masks = (): Answer => still(hiddenPlaces)
  function hiddenPlaces(): Answer {
    const boxes: Box[] = []
    for (const el of every("input,textarea,select,[contenteditable]:not([contenteditable=false])")) {
      // What the browser has filled in itself is on the screen before it is in `value`.
      const field = el as HTMLInputElement, holds = field.value || field.type === "password" || matches(el, ":autofill") || get.text(el)
      if (!holds || !secret(el)) continue
      boxes.push(boxOf(box(el)))
      // Rich text can stick out of its box.
      if (!takesText(el)) { const inside = document.createRange(); inside.selectNodeContents(el); boxes.push(boxOf(inside.getBoundingClientRect())) }
    }
    return { boxes: boxes.filter((b) => b.width > 0 && b.height > 0), width: innerWidth }
  }
  /** Turned, mirrored or in perspective, so that a place in it cannot be found by scaling. */
  function askew(el: Element): boolean {
    for (let at: Element | null = el; at; at = over(at)) {
      const { transform, rotate, scale, offsetPath, zoom } = getComputedStyle(at)
      if ((transform !== "none" && !/^matrix\([\d.]+, 0, 0, [\d.]+,/.test(transform)) || rotate !== "none" || scale.includes("-") || (offsetPath && offsetPath !== "none") || (zoom && zoom !== "1")) return true
    }
    return false
  }
  /** Turns places in a frame into places in this window. All of the frame when they cannot be found. */
  export function around(index: number, boxes: Box[]): Answer {
    const el = [...all(document, "iframe,frame")].find((f) => frameNumber(f) === index) as HTMLElement | undefined
    if (!el) return no("not_found", "the page changed on the way to the element")
    const b = box(el)
    if (askew(el)) return { boxes: [boxOf(b)] }
    const style = getComputedStyle(el), sx = b.width / el.offsetWidth, sy = b.height / el.offsetHeight
    const left = b.x + (el.clientLeft + parseFloat(style.paddingLeft)) * sx, top = b.y + (el.clientTop + parseFloat(style.paddingTop)) * sy
    return { boxes: boxes.map((i) => ({ x: left + i.x * sx, y: top + i.y * sy, width: i.width * sx, height: i.height * sy })) }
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
    for (const root of inner.roots) if (root.isConnected) observer.observe(root, deep)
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

  export const CHANGED = no("approval_void", "the element or its form has changed since the click was allowed")
  /** Why this is not something to click, whoever does it. `token`: only if it is still what was looked at when the click was allowed. */
  export function unfit(el: Element, hit: Facts, token?: string): Problem | null {
    const target = pressed(el), { controls } = reach(el)
    if (token && token !== hit.token) return CHANGED
    if (matches(target, ":disabled")) return notYet("not_supported", "the element is disabled. Something else on the page may have to be chosen or filled in first")
    if (/^(?!(https?|javascript|blob|data|about|file):)[a-z][a-z0-9+.-]*:/i.test(hit.target ?? "")) return no("not_supported", `this starts another program, such as the one for mail or calls, in front of the user: ${clean(hit.target, 200)}. Use handoff if the user is to do it`)
    if (hit.download) return no("use_download", "a download link is not clicked; use download")
    if (hit.reaches.length > 1) return no("not_supported", `a click here could set off more than one thing: ${hit.reaches.slice(0, 4).join("; ")}${hit.reaches.length > 4 ? `; and ${hit.reaches.length - 4} more` : ""}`)
    if ([target, ...controls].some((x) => x instanceof HTMLInputElement && x.type === "file")) return no("not_supported", "a click opens no file chooser here; use upload")
    if (target instanceof HTMLInputElement && target.type === "range") return no("not_supported", "a click moves no slider here; use fill with a number")
    return target instanceof HTMLSelectElement ? no("not_supported", "a click opens no list here; use select") : null
  }

  export async function click(el: Element, go: Go, token?: string, position?: { x: number; y: number }): Promise<Click | Problem> {
    const first = facts(el), early = unfit(el, first, token) ?? point(el, position)
    if ("problem" in early) return early
    const ended = await go()
    if (ended) return ended
    // Everything once more: the page can have changed while we asked. From here on it gets no turn.
    const hit = facts(el), place = unfit(el, hit, first.token) ?? point(el, position)
    if ("problem" in place) return place
    const { x, y, on } = place
    observe(el)

    const mouse = { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, screenX: screenX + x, screenY: screenY + y, button: 0 }
    const pointer = { ...mouse, pointerId: 1, pointerType: "mouse", isPrimary: true, width: 1, height: 1 }
    const text = get.text(on)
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
    if (!get.connected(on)) {
      // A list of suggestions takes the one that is pressed and is gone. Drawn anew in its place it was not taken.
      const there = at(x, y)
      if (there && text?.trim() && get.text(there) === text) return no("failed", "the page drew the element anew as it was pressed, and the click was not sent")
      await settle()
      return { hit, changed: [...new Set([...seen(), "content"])], unclicked: true }
    }
    const now = facts(el)
    if (!counts(el)(on) || now.type !== hit.type || now.target !== hit.target || now.newTab !== hit.newTab || now.download !== hit.download || now.labels.join("\n") !== hit.labels.join("\n") || now.reaches.join("\n") !== hit.reaches.join("\n") || now.form?.method !== hit.form?.method)
      return no("failed", "the page changed the element as it was pressed")
    // A link or form that opens a new tab would put it in front of the user's. With Ctrl held it opens
    // behind, but Chromium believes an extension's Ctrl on a MouseEvent only.
    send(hit.newTab ? new MouseEvent("click", { ...mouse, detail: 1, ctrlKey: true }) : new PointerEvent("click", { ...pointer, detail: 1 }))
    await settle()
    return { hit, changed: seen() }
  }

  /** The form an element is in, and the button that Enter would press there, or the button that is named. */
  function sending(el: Element): { form: HTMLFormElement; button: Element | null } | Problem {
    const sends = (x: Element) => ["submit", "image"].includes(buttonType(x) ?? "") && formOf(x)
    let form = el instanceof HTMLFormElement ? el : formOf(el)
    for (let at: Element | null = el; at && !form; at = up(at)) if (at instanceof HTMLFormElement) form = at
    if (!form) return no("not_supported", "the element is not in a form")
    const on = pressed(el)
    return { form, button: sends(on) === form ? on : [...all(rootOf(form) as Root, "button,input")].find((x) => sends(x) === form) ?? null }
  }
  const factsOf = ({ form, button }: { form: HTMLFormElement; button: Element | null }): Facts => (button ? facts(button) : facts(form, form))

  /** Sends a form the way Enter does: with its first button, also one that is hidden, so that the page's own checks run. */
  export async function submit(el: Element, go: Go, token?: string): Promise<Click | Problem> {
    const why = () => { const s = sending(el); if ("problem" in s) return s; const hit = factsOf(s); return (s.button ? unfit(s.button, hit, token) : token && token !== hit.token ? CHANGED : null) ?? { ...s, hit } }
    const first = why()
    if ("problem" in first) return first
    const ended = await go()
    if (ended) return ended
    const now = why()
    if ("problem" in now) return now
    const { form, button, hit } = now
    if (hit.token !== first.hit.token) return CHANGED
    observe(form)
    // As for a click: with Ctrl held, what it opens stays behind the user's tab.
    if (button) EventTarget.prototype.dispatchEvent.call(button, new MouseEvent("click", { bubbles: true, cancelable: true, composed: true, view: window, detail: 1, ctrlKey: hit.newTab }))
    else HTMLFormElement.prototype.requestSubmit.call(form)
    await settle()
    return { hit, changed: seen() }
  }

  /**
   * What the policy core and the user are told before anything is done. What could not be carried out
   * anyway is said at once, so that nobody is asked about it.
   */
  export function look(el: Element, ask: Ask): Answer {
    if (ask.what === "upload") return lookUpload(el, ask.count!, ask.value!)
    if (ask.what === "download") return lookDownload(el)
    if (ask.what === "submit") {
      const s = sending(el)
      if ("problem" in s) return s
      const hit = factsOf(s)
      return (s.button && unfit(s.button, hit)) || { facts: hit }
    }
    const hit = facts(el)
    if (ask.what === "check") {
      const on = ask.value !== "false"
      return checked(el, on) ? { already: true } : uncheckable(el, on) ?? { facts: hit }
    }
    const place = unfit(el, hit) ?? point(el, ask.position, ask.what === "real")
    return "problem" in place ? place : { facts: hit }
  }
}
