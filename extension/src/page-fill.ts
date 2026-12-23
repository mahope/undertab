/** `fill`, `select` and `check`: change a field the way a user's input would, then read it back. */
namespace Page {
  /**
   * Lets the page's own handlers and rendering run. Timers fire once a second in a background tab;
   * messages are not held back.
   */
  export const settle = (rounds = 5) => new Promise<void>((done) => {
    const { port1, port2 } = new MessageChannel()
    let turns = 0
    port1.onmessage = () => (++turns < rounds ? port2.postMessage(0) : (port1.close(), done()))
    port2.postMessage(0)
  })

  export const activeElement = (): Element | null => {
    let at = get.active(document)
    for (let inside = at && shadow(at); inside; inside = at && shadow(at)) { const inner = get.activeInside(inside); if (!inner) break; at = inner }
    return at
  }
  /**
   * Moves the page's own focus, which the user's tab does not notice. In a background tab the browser
   * keeps the focus events back until the tab is shown, so the page gets them from here.
   */
  export function focus(el: Element | null): void {
    const before = activeElement()
    if (el === before) return
    let told = false
    const hear = () => { told = true }
    for (const type of ["focus", "blur"]) addEventListener(type, hear, true)
    if (el instanceof HTMLElement || el instanceof SVGElement) HTMLElement.prototype.focus.call(el, { preventScroll: true })
    const now = activeElement()
    if (before === now && before && get.tag(before) !== "body") HTMLElement.prototype.blur.call(before)
    for (const type of ["focus", "blur"]) removeEventListener(type, hear, true)
    if (told) return
    const tell = (on: Element | null, away: Element | null, names: string[]) => {
      if (on && get.connected(on) && get.tag(on) !== "body") for (const type of names) EventTarget.prototype.dispatchEvent.call(on, new FocusEvent(type, { bubbles: type.startsWith("focus") && type !== "focus", composed: true, relatedTarget: away }))
    }
    const reached = now === before ? null : now
    tell(before, reached, ["blur", "focusout"])
    tell(reached, before, ["focus", "focusin"])
  }

  const SAME = "the field did not keep the value"
  /** Why a user could not change it either, or null. */
  const locked = (el: Element): string | null =>
    matches(el, ":disabled") || attr(el, "aria-disabled") === "true" ? "the field is disabled"
      : (takesText(el) && el.readOnly) || attr(el, "aria-readonly") === "true" ? "the field is read only" : null
  const tellChange = (el: Element, data: string | null) => {
    el.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true, data, inputType: "insertText" }))
    el.dispatchEvent(new Event("change", { bubbles: true }))
  }

  export async function fill(el: Element, value: string): Promise<string | null> {
    const rich = editingHost(el)
    if (rich) return locked(rich) ?? fillRich(rich, value)
    if (el instanceof HTMLSelectElement) return select(el, value)
    // On anything else `value` is just a new property: it reads back fine and the page never sees it.
    if (!takesText(el)) return "the element does not take text"
    const no = locked(el)
    if (no) return no
    if (el.maxLength >= 0 && value.length > el.maxLength) return `the field takes at most ${el.maxLength} characters`
    focus(el)
    // From the isolated world this reaches the browser's own setter, so a framework that keeps an eye
    // on the value from its side sees that it changed.
    el.value = value
    touch(el)
    tellChange(el, value)
    await settle()
    // A text area turns every line ending into one line feed.
    if (el.value === value.replace(/\r\n?/g, "\n")) return null
    return secret(el) || !el.value ? SAME : `${SAME}; it now holds "${clean(el.value, 100)}"`
  }

  export async function select(el: Element, value: string): Promise<string | null> {
    if (!(el instanceof HTMLSelectElement)) return "the element is not a select; click it and then the option"
    const no = locked(el)
    if (no) return no
    // By what the outline shows first: frameworks put their own codes in `value`.
    const options = [...el.options], hits = options.filter((o) => clean(o.label) === clean(value))
    const pick = hits.length === 1 ? hits[0] : (options.find((o) => o.value === value) ?? hits[0])
    if (!pick) return "the select has no such option"
    if (pick.disabled || (pick.parentElement instanceof HTMLOptGroupElement && pick.parentElement.disabled)) return "the option is disabled"
    focus(el)
    if (el.multiple) for (const o of options) o.selected = o === pick
    else el.selectedIndex = pick.index
    touch(el)
    el.dispatchEvent(new Event("input", { bubbles: true, composed: true }))
    el.dispatchEvent(new Event("change", { bubbles: true }))
    await settle()
    // By name: AngularJS drops the empty option once there is a choice, and moves the others up.
    return el.selectedOptions[0] && clean(el.selectedOptions[0].label) === clean(pick.label) ? null : SAME
  }

  const isOn = (el: Element): boolean | null =>
    el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio") ? el.checked
      : attr(el, "aria-checked") !== null ? attr(el, "aria-checked") === "true" : attr(el, "aria-pressed") !== null ? attr(el, "aria-pressed") === "true" : null

  /** `later`: the page has not drawn the answer yet. Ask again with `checked`. */
  export async function check(el: Element, on: boolean): Promise<string | null | { later: true }> {
    const it = isOn(el) === null ? pressed(el) : el, now = isOn(it)
    if (now === null) return "the element cannot be checked"
    if (now === on) return null
    const no = locked(it)
    if (no) return no
    if (!on && (it instanceof HTMLInputElement ? it.type === "radio" : attr(it, "role") === "radio")) return "a radio button is turned off by choosing another"
    focus(it)
    touch(it)
    ;(it as HTMLElement).click()
    await settle()
    return isOn(it) === on ? null : it instanceof HTMLInputElement ? "the page did not keep the choice" : { later: true }
  }
  export const checked = (el: Element, on: boolean): boolean => isOn(isOn(el) === null ? pressed(el) : el) === on
  /** The element a choice was made on, for the looks after it: with the choice its name may change. */
  let chosen: { by: string; el: WeakRef<Element> } | null = null
  const by = (ask: { ref?: string; selector?: string }) => JSON.stringify([ask.ref, ask.selector])
  export const choose = (ask: { ref?: string; selector?: string }, el: Element): void => { chosen = { by: by(ask), el: new WeakRef(el) } }
  export const chosenBy = (ask: { ref?: string; selector?: string }): Element | null => {
    const el = chosen?.by === by(ask) ? chosen.el.deref() : null
    return el && get.connected(el) ? el : null
  }

  // ---- Rich text

  const lines = (text: string) => text.replace(/[\s\u200b\ufeff]+/g, " ").trim()
  const shownIn = (el: Element) => lines((el as HTMLElement).innerText ?? "")

  /**
   * Editors keep their own copy of the text and undo changes made behind their back. They do listen for
   * a paste, and for a cut when it is to be emptied, so they get one with a clipboard of our own over a
   * selection of everything. An element without an editor gets the browser's own command.
   */
  async function fillRich(el: HTMLElement, value: string): Promise<string | null> {
    focus(el)
    const all = () => { const s = getSelection()!; s.selectAllChildren(el); document.dispatchEvent(new Event("selectionchange")) }
    all()
    await settle()
    const data = new DataTransfer()
    data.setData("text/plain", value)
    const taken = !el.dispatchEvent(new ClipboardEvent(value ? "paste" : "cut", { bubbles: true, cancelable: true, composed: true, clipboardData: data }))
    if (!taken) document.execCommand(value ? "insertText" : "delete", false, value)
    touch(el)
    await settle(10)
    return shownIn(el) === lines(value) ? null : "the editor did not take the text; it may hold part of it"
  }
}
