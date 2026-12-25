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
  /** `focus` and `blur` are there once for each language, and throw on an element of another. */
  const own = (el: Element): HTMLOrSVGElement | null =>
    el instanceof HTMLElement ? HTMLElement.prototype : el instanceof SVGElement ? SVGElement.prototype : el instanceof MathMLElement ? MathMLElement.prototype : null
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
    if (el && own(el)) own(el)!.focus.call(el, { preventScroll: true })
    const now = activeElement()
    if (before === now && before && get.tag(before) !== "body") own(before)?.blur.call(before)
    for (const type of ["focus", "blur"]) removeEventListener(type, hear, true)
    if (told) return
    const tell = (on: Element | null, away: Element | null, names: string[]) => {
      if (on && get.connected(on) && get.tag(on) !== "body") for (const type of names) EventTarget.prototype.dispatchEvent.call(on, new FocusEvent(type, { bubbles: type.startsWith("focus") && type !== "focus", composed: true, relatedTarget: away }))
    }
    const reached = now === before ? null : now
    tell(before, reached, ["blur", "focusout"])
    tell(reached, before, ["focus", "focusin"])
  }

  /** Asks whether the call still stands and the element is still the one that was found. */
  export type Go = () => Promise<Problem | null>
  /** Looks for a reason not to, asks, and looks again: the page can have changed things meanwhile. */
  const cleared = async (why: () => Problem | null, go: Go) => why() ?? (await go()) ?? why()

  const SAME = "the field did not keep the value"
  /** The page may space out a number, such as that of a phone. All that was given is still there, and what has come cannot change it. */
  const spaced = (held: string, given: string) => {
    const signs = given.replace(/\s/g, "")
    let at = 0
    for (const sign of held) if (sign === signs[at]) at++; else if (!(at ? /[-\s()/]/ : /[\s(]/).test(sign)) return false
    return at === signs.length && /^[\d()/+-]*\d[\d()/+-]*$/.test(signs)
  }
  /** Why a user could not change it either, or null. */
  const locked = (el: Element): Problem | null =>
    matches(el, ":disabled") || attr(el, "aria-disabled") === "true" ? notYet("not_supported", "the field is disabled. Something else on the page may have to be chosen or filled in first")
      : (takesText(el) && el.readOnly) || attr(el, "aria-readonly") === "true" ? no("not_supported", "the field is read only") : null
  /** What a field of its type takes. The browser empties it if it gets anything else. */
  const LIKE: Record<string, string> = { date: "2026-12-24", time: "09:30", "datetime-local": "2026-12-24T09:30", month: "2026-12", week: "2026-W52", color: "#10262b", number: "12.5" }
  /** What the field will hold when it gets `value`, tried on one that nobody sees so that nothing is lost, or why it cannot take it. */
  function taken(el: HTMLInputElement | HTMLTextAreaElement, value: string): string | Problem {
    if (el instanceof HTMLTextAreaElement) return value.replace(/\r\n?/g, "\n")
    if (el.type !== "range" && (!value || !(el.type in LIKE))) return value
    const like = Document.prototype.createElement.call(document, "input") as HTMLInputElement
    like.type = el.type
    if (el.type === "range") {
      for (const name of ["min", "max", "step"]) like[name as "min"] = attr(el, name) ?? ""
      like.value = value
      return value.trim() && Number(like.value) === Number(value) ? like.value : no("not_supported", `the slider takes a number from ${like.min || 0} to ${like.max || 100}${like.step === "any" ? "" : ` in steps of ${like.step || 1}`}`)
    }
    like.value = value
    return like.value && (el.type !== "color" || like.value === value.toLowerCase()) ? like.value : no("not_supported", `the field takes a ${el.type} written like ${LIKE[el.type]}`)
  }
  const tellChange = (el: Element, data: string | null) => {
    el.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true, data, inputType: "insertText" }))
    el.dispatchEvent(new Event("change", { bubbles: true }))
  }

  export async function fill(el: Element, value: string, go: Go): Promise<Problem | null> {
    const rich = editingHost(el)
    if (rich) return (await cleared(() => locked(rich), go)) ?? fillRich(rich, value, go)
    if (el instanceof HTMLSelectElement) return select(el, [value], go)
    // On anything else `value` is just a new property: it reads back fine and the page never sees it.
    if (!takesText(el) && !(el instanceof HTMLInputElement && el.type === "range")) return no("not_supported", isOn(el) !== null ? "the element takes no text; use check" : "the element does not take text")
    let want = value
    const why = await cleared(() => {
      const it = taken(el, value)
      if (typeof it === "string") want = it
      return locked(el) ?? (el.maxLength >= 0 && value.length > el.maxLength ? no("not_supported", `the field takes at most ${el.maxLength} characters, and this is ${value.length}`) : typeof it === "string" ? null : it)
    }, go)
    if (why) return why
    focus(el)
    // From the isolated world this reaches the browser's own setter, so a framework that keeps an eye
    // on the value from its side sees that it changed.
    el.value = value
    touch(el)
    tellChange(el, value)
    await settle()
    if (el.value === want || (!secret(el) && spaced(el.value, want))) return null
    return no("not_kept", secret(el) || !el.value ? SAME : `${SAME}; it now holds "${clean(el.value, 100).replaceAll('"', "'")}"`)
  }

  /** So many are named when the one that was asked for is not there. */
  const OPTIONS = 20
  export async function select(el: Element, values: readonly string[], go: Go): Promise<Problem | null> {
    if (!(el instanceof HTMLSelectElement)) return no("not_supported", "the element is not a select; click it and then the option")
    if (values.length > 1 && !el.multiple) return no("not_supported", "the select takes one choice")
    let options: HTMLOptionElement[] = [], picks: HTMLOptionElement[] = []
    const find = (value: string): Problem | HTMLOptionElement => {
      // By what the outline shows first: frameworks put their own codes in `value`.
      const hits = options.filter((o) => clean(o.label) === clean(value))
      const pick = hits.length === 1 ? hits[0] : (options.find((o) => o.value === value) ?? hits[0])
      if (!pick || pick.index < 0) return locked(el) ?? notYet("not_supported", `the select has no such option. It has: ${options.slice(0, OPTIONS).map((o) => `"${clean(o.label, 40)}"`).join(", ")}${options.length > OPTIONS ? ` and ${options.length - OPTIONS} more, which a full read of it shows` : ""}`)
      return locked(el) ?? (pick.disabled || (pick.parentElement instanceof HTMLOptGroupElement && pick.parentElement.disabled) ? notYet("not_supported", "the option is disabled") : pick)
    }
    const why = await cleared(() => {
      options = [...el.options]
      const found = values.map(find)
      picks = found.filter((x) => x instanceof HTMLOptionElement)
      return found.find((x) => "problem" in x) as Problem | undefined ?? null
    }, go)
    if (why) return why
    focus(el)
    if (el.multiple) for (const o of options) o.selected = picks.includes(o)
    else el.selectedIndex = picks[0]!.index
    touch(el)
    el.dispatchEvent(new Event("input", { bubbles: true, composed: true }))
    el.dispatchEvent(new Event("change", { bubbles: true }))
    await settle()
    // By name: AngularJS drops the empty option once there is a choice, and moves the others up.
    // Two with one name are told apart by their value.
    const names = (chosen: Iterable<HTMLOptionElement>, among: HTMLOptionElement[]) => JSON.stringify([...new Set([...chosen].map((o) => clean(o.label) + (among.some((x) => x.value !== o.value && clean(x.label) === clean(o.label)) ? `\n${o.value}` : "")))].sort())
    return names(el.selectedOptions, [...el.options]) === names(picks, options) ? null : no("not_kept", SAME)
  }

  const isOn = (el: Element): boolean | null =>
    el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio") ? el.checked
      : attr(el, "aria-checked") !== null ? attr(el, "aria-checked") === "true" : attr(el, "aria-pressed") !== null ? attr(el, "aria-pressed") === "true" : null

  /** `later`: the page has not drawn the answer yet. Ask again with `checked`. */
  const box_ = (el: Element) => (isOn(el) === null ? pressed(el) : el)
  /** Why the choice cannot be made here, or null. */
  export const uncheckable = (el: Element, on: boolean): Problem | null => {
    const it = box_(el)
    return (isOn(it) === null ? no("not_supported", "the element cannot be checked") : locked(it)
      ?? (reach(it).targets.length ? no("not_supported", "the element lies in a link or a button that acts; use click, which says what that is") : null)
      ?? (!on && (it instanceof HTMLInputElement ? it.type === "radio" : attr(it, "role") === "radio") ? no("not_supported", "a radio button is turned off by choosing another") : null))
  }
  /** `token`: only if it is still what was looked at when the choice was allowed. */
  export async function check(el: Element, on: boolean, go: Go, token?: string): Promise<Problem | null | { later: true }> {
    const it = box_(el)
    if (isOn(it) === on) return null
    const why = await cleared(() => (token && facts(el).token !== token ? CHANGED : uncheckable(el, on)), go)
    if (why || isOn(it) === on) return why
    focus(it)
    touch(it)
    ;(it as HTMLElement).click()
    await settle()
    return isOn(it) === on ? null : it instanceof HTMLInputElement ? no("not_kept", "the page did not keep the choice") : { later: true }
  }
  export const checked = (el: Element, on: boolean): boolean => isOn(box_(el)) === on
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
  async function fillRich(el: HTMLElement, value: string, go: Go): Promise<Problem | null> {
    focus(el)
    const all = () => { const s = getSelection()!; s.selectAllChildren(el); document.dispatchEvent(new Event("selectionchange")) }
    all()
    await settle()
    // The page has had a turn, and the call may have ended in it. That the focus changed something around is no matter.
    const ended = await go()
    if (ended?.code === "cancelled") return ended
    const data = new DataTransfer()
    data.setData("text/plain", value)
    const taken = !el.dispatchEvent(new ClipboardEvent(value ? "paste" : "cut", { bubbles: true, cancelable: true, composed: true, clipboardData: data }))
    if (!taken) document.execCommand(value ? "insertText" : "delete", false, value)
    touch(el)
    await settle(10)
    return shownIn(el) === lines(value) ? null : no("not_kept", "the editor did not take the text; it may hold part of it")
  }
}
