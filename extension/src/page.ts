/** The one way in to the page scripts. Loaded last, see `page-access.ts`. */
namespace Page {
  export interface Ask {
    do: "find" | "read" | "inspect" | "watch" | "fill" | "select" | "check" | "checked" | "click" | "seen" | "arm" | "disarm" | "point" | "place" | "outward" | "focus"
    /** From an outline, or a CSS selector that takes the first match. */
    ref?: string
    selector?: string
    value?: string
    from?: string
    limit?: number
    token?: string
    /** For "outward": a point in the window's frame with this number. */
    index?: number
    at?: { x: number; y: number }
  }
  export interface Answer {
    /** Set if nothing was done, or if it did not hold. */
    problem?: string
    part?: Part
    facts?: Facts
    click?: Click
    changed?: string[]
    /** For "disarm": the press would have hit something else, and was stopped. */
    missed?: boolean
    /** For "disarm": the click reached the element. */
    came?: boolean
    /** The page has not shown the outcome yet. */
    later?: boolean
    point?: { x: number; y: number }
    place?: string
  }

  export async function run(ask: Ask): Promise<Answer> {
    if (ask.do === "read") { const part = read(ask); return typeof part === "string" ? { problem: part } : { part } }
    if (ask.do === "seen") return { changed: seen() }
    if (ask.do === "disarm") return disarm()
    if (ask.do === "outward") return outward(ask.index!, ask.at!)
    const el = (ask.do === "checked" && chosenBy(ask)) || find(ask)
    if (typeof el === "string") return { problem: ask.do === "checked" ? "the choice was made, but the page replaced the element, so the outcome is unknown; read it again" : el }
    const said = (problem: string | null): Answer => (problem ? { problem } : {})
    switch (ask.do) {
      case "find": return {}
      case "inspect": return { facts: facts(el) }
      // Before a click that comes from outside the page.
      case "watch": observe(el); return { facts: facts(el) }
      case "arm": arm(el); return {}
      case "fill": return said(await fill(el, ask.value ?? ""))
      case "select": return said(await select(el, ask.value ?? ""))
      case "check": { choose(ask, el); const r = await check(el, ask.value !== "false"); return r && typeof r === "object" ? r : said(r) }
      case "checked": return checked(el, ask.value !== "false") ? {} : { later: true }
      case "click": return { click: await click(el, ask.token) }
      case "point": { const p = point(el); return "covered" in p ? { problem: `the element is covered by ${p.covered}` } : { point: { x: p.x, y: p.y } } }
      case "place": { const i = frameNumber(el); return i < 0 ? { problem: "frame not found" } : { place: String(i) } }
      case "focus": focus(el); return activeElement() === el ? {} : { problem: "the element does not take focus" }
    }
  }

  // Notices what others change, so that a form can be told from an untouched one. Once per document.
  const ready = Page as { listening?: boolean }
  if (!ready.listening) {
    ready.listening = true
    for (const type of PRESS) addEventListener(type, (e) => onPress(e as MouseEvent), true)
    for (const type of ["input", "change"]) addEventListener(type, (e) => { const on = e.composedPath()[0]; if (on instanceof Element) touch(on) }, true)
  }
}
