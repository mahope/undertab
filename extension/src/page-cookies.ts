/**
 * Finds boxes about cookies, and the buttons in them that may leave only the necessary ones. It presses nothing: the policy
 * core says of each button whether it does that and nothing else, and then it is clicked like any other.
 */
namespace Page {
  const COOKIE = /cookie/i
  /** Wide on purpose: what the core does not know is left alone. */
  const LESS = /necessary|essential|optional|additional|reject|decline|deny|refuse|without|nødvendig|påkræv|valgfri|afvis|afslå|uden/i
  const MORE = /accept|agree|allow|got it|^ok(ay)?$|tillad|godkend|forstået/i
  /** A button says little. Longer texts are links in articles about cookies. */
  const LONGEST = 80, MOST = 8, MOST_LOOKED = 60
  /** A box that says more than this may say something further down that nobody has looked at, such as a price. */
  const BOX = 8000
  const DIALOG = "dialog,[role=dialog],[role=alertdialog],[aria-modal=true]"
  /** What is written in is something else than an answer about cookies. */
  const WRITTEN = "input:not([type=checkbox],[type=radio],[type=button],[type=submit],[type=image],[type=hidden]),textarea"

  /** The nearest thing that asks: a dialog, or something that stays in place while the page moves, or a frame of its own. */
  function boxOf(el: Element): Element | undefined {
    let last = el
    for (let at = up(el); at; at = up(at)) {
      last = at
      if (get.tag(at) === "body") break
      if (matches(at, DIALOG) || ["fixed", "sticky"].includes(getComputedStyle(at).position)) return at
    }
    return top === self ? undefined : last
  }
  /** What a box says, if it is one about cookies. `sure`: all of it has been read, and nothing is written in it. */
  function asking(box: Element): { said: string; sure: boolean } | undefined {
    const said = textOf(box, [], BOX + 10), whole = said.length <= BOX
    return COOKIE.test(said) && (whole || matches(box, DIALOG)) ? { said, sure: whole && every(WRITTEN, box).next().done === true } : undefined
  }

  /** `asks`: there is such a box, whatever its buttons say. */
  export function cookieBox(): Answer {
    const found: { el: Element; label: string; box: Element; said: string }[] = [], boxes = new Map<Element, ReturnType<typeof asking>>()
    let asks = false, looked = 0
    for (const el of every("button,a,[role=button],input[type=button],input[type=submit]")) {
      // Cheap first, since a page can have thousands of them.
      const label = clean([get.text(el), attr(el, "aria-label"), attr(el, "value")].filter(Boolean).join(" "), Infinity), less = LESS.test(label)
      if (label.length > LONGEST || (!less && (asks || !MORE.test(label)))) continue
      if (!Element.prototype.checkVisibility.call(el, { visibilityProperty: true, opacityProperty: true })) continue
      if (++looked > MOST_LOOKED) break
      const box = boxOf(el)
      if (!box) continue
      if (!boxes.has(box)) boxes.set(box, asking(box))
      const about = boxes.get(box)
      if (!about) continue
      asks = true
      if (less && about.sure) found.push({ el, label: label.toLowerCase(), box, said: about.said })
    }
    // The same answer more than once in one box is about the lines of a list.
    const once = found.filter((f) => !found.some((g) => g !== f && g.box === f.box && g.label === f.label)).slice(0, MOST)
    return { asks, choices: once.map(({ el, said }) => { const f = facts(el); return { ...f, ref: refer(el), deed: { ...f.deed, target: { ...f.deed.target, context: said } } } }) }
  }
}
