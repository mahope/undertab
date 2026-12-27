/** The one way in to the page scripts. Loaded last, see `page-access.ts`. */
namespace Page {
  export interface Ask {
    do: "find" | "text" | "read" | "inspect" | "look" | "user" | "mark" | "watch" | "fill" | "select" | "check" | "checked" | "click" | "submit" | "seen" | "arm" | "disarm" | "point" | "outward" | "focus" | "masks" | "around" | "upload" | "cookies"
    /** From an outline, or a CSS selector that takes the first match. */
    ref?: string
    selector?: string
    value?: string
    /** For "select": all that are to be chosen. */
    values?: string[]
    /** For "look": what is to be done. "real" is a click with the browser's own input. */
    what?: "click" | "real" | "check" | "submit" | "upload" | "download"
    from?: string
    limit?: number
    /** For "read". */
    find?: string
    full?: boolean
    since?: number
    silent?: boolean
    /** Milliseconds after which it is to answer with what it has. */
    within?: number
    token?: string
    /** For a click: a point from the element's corner. */
    position?: { x: number; y: number }
    /** Names the question whether the call still stands, for what changes the page. */
    permit?: string
    /** For "upload". `count` is how many there will be, for the look before it; `value` then names their content. */
    files?: Upload[]
    count?: number
    /** For "around": places in the window's frame with the number `index`. */
    boxes?: Box[]
    /** For "outward": a point in the window's frame with this number. */
    index?: number
    at?: { x: number; y: number }
  }
  export interface Answer {
    /** Set if nothing was done, or if it did not hold. */
    problem?: string
    /** The protocol's code for the problem. */
    code?: string
    /** The page can make it possible by itself. */
    soon?: true
    /** Something else lies over the element. */
    covered?: true
    /** For "cookies": whether a box asks about them, and the buttons there that may take only the necessary ones. */
    asks?: boolean
    choices?: (Facts & { ref: string })[]
    /** For "find" and "text": it is on the page. */
    there?: boolean
    /** For "find": it is not there, and the page is still being written. */
    early?: boolean
    part?: Part
    facts?: Facts
    /** For "look": the choice is already made, so there is nothing to do. */
    already?: boolean
    /** For "user": what only the user can do here. */
    needs?: "login" | "code" | "robot"
    click?: Click
    changed?: string[]
    /** For "disarm": the press would have hit something else, and was stopped. */
    missed?: boolean
    /** For "disarm": the click reached the element. */
    came?: boolean
    /** For "masks" and "around": what to cover in a picture, and how wide the window is. */
    boxes?: Box[]
    width?: number
    /** For a look at a link that is to be downloaded. */
    file?: { address: string; name: string }
    /** For "upload": what the field holds now. */
    files?: { name: string; size: number }[]
    /** The page has not shown the outcome yet. */
    later?: boolean
    point?: { x: number; y: number }
  }

  export async function run(ask: Ask): Promise<Answer> {
    if (ask.do === "read") { const part = still(() => read(ask)); return "problem" in part ? part : { part } }
    if (ask.do === "seen") return { changed: seen() }
    if (ask.do === "disarm") return disarm()
    if (ask.do === "user") { const needs = onlyUser(); return needs ? { needs } : {} }
    if (ask.do === "mark") { markSecrets(); return {} }
    if (ask.do === "outward") return outward(ask.index!, ask.at!)
    if (ask.do === "masks") return masks()
    if (ask.do === "cookies") return still(cookieBox)
    if (ask.do === "around") return around(ask.index!, ask.boxes!)
    if (ask.do === "text") { const body = all(document, "body,frameset")[0]; return { there: !!body && still(() => textOf(body, [], Infinity)).includes(clean(ask.value, Infinity)) } }
    const el = (ask.do === "checked" && chosenBy(ask)) || find(ask)
    if (!(el instanceof Element) && ask.do === "find" && document.readyState === "loading") return { ...el, early: true }
    if (!(el instanceof Element)) return ask.do === "checked" ? no("failed", "the choice was made, but the page replaced the element, so the outcome is unknown; read it again") : el
    const go: Go = async () => {
      for (let until = 0; Date.now() >= until; ) {
        // No answer means that the worker is gone, and the call with it.
        until = ask.permit ? ((await chrome.runtime.sendMessage({ begin: ask.permit }).catch(() => 0)) as number) : 0
        if (!until) return no("cancelled", "the call ended before anything was done")
      }
      const now = find(ask)
      return now === el ? null : now instanceof Element ? STALE : now
    }
    switch (ask.do) {
      case "find": return { there: true }
      case "inspect": return { facts: facts(el) }
      case "look": return look(el, ask)
      // Before a click that comes from outside the page.
      case "watch": { const hit = facts(el), why = unfit(el, hit, ask.token); if (why) return why; observe(el); return { facts: hit } }
      case "arm": arm(el); return {}
      case "fill": return (await fill(el, ask.value ?? "", go)) ?? {}
      case "select": return (await select(el, ask.values!, go)) ?? {}
      case "check": choose(ask, el); return (await check(el, ask.value !== "false", go, ask.token)) ?? {}
      case "checked": return checked(el, ask.value !== "false") ? {} : { later: true }
      case "click": { const click = await Page.click(el, go, ask.token, ask.position); return "problem" in click ? click : { click } }
      case "submit": { const click = await submit(el, go, ask.token); return "problem" in click ? click : { click } }
      case "upload": return upload(el, ask.files!, ask.value!, go, ask.token)
      case "point": { const p = point(el, ask.position, true); return "problem" in p ? p : { point: { x: p.x, y: p.y } } }
      case "focus": focus(el); return activeElement() === el ? {} : no("not_supported", "the element does not take focus")
    }
  }

  // Notices what others change, so that a form can be told from an untouched one. Once per document.
  const ready = Page as { listening?: boolean }
  if (!ready.listening) {
    ready.listening = true
    for (const type of PRESS) addEventListener(type, (e) => onPress(e as MouseEvent), true)
    for (const type of ["input", "change"]) addEventListener(type, (e) => {
      // A closed shadow root shows itself in place of the field in it, which then has the focus.
      const seen = e.composedPath()[0], on = seen instanceof Element && shadow(seen) ? activeElement() ?? seen : seen
      if (on instanceof Element) { touch(on); secret(on) }
    }, true)
  }
}
