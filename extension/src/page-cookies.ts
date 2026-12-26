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
  const LONGEST = 80, MOST = 8

  /** What asks: a dialog, or something that stays in place while the page moves, or a frame that holds nothing else. */
  function asking(el: Element): string | undefined {
    let last = el
    for (let at = up(el); at; at = up(at)) {
      last = at
      if (get.tag(at) === "body") break
      if (!matches(at, "dialog,[role=dialog],[role=alertdialog],[aria-modal=true]") && !["fixed", "sticky"].includes(getComputedStyle(at).position)) continue
      const said = textOf(at, [], 1000)
      if (COOKIE.test(said)) return said
    }
    if (top === self) return undefined
    const said = textOf(last, [], 1000)
    return COOKIE.test(said) ? said : undefined
  }

  /** `asks`: there is such a box, whatever its buttons say. */
  export function cookieBox(): Answer {
    const choices: NonNullable<Answer["choices"]> = []
    let asks = false
    for (const el of every("button,a,[role=button],input[type=button],input[type=submit]")) {
      // Cheap first, since a page can have thousands of them.
      const said = clean([get.text(el), attr(el, "aria-label"), attr(el, "value")].filter(Boolean).join(" "), Infinity), less = LESS.test(said)
      if (said.length > LONGEST || (!less && (asks || !MORE.test(said)))) continue
      if (!Element.prototype.checkVisibility.call(el, { visibilityProperty: true, opacityProperty: true })) continue
      const context = asking(el)
      if (context === undefined) continue
      asks = true
      if (!less || choices.length === MOST) continue
      const found = facts(el)
      choices.push({ ...found, ref: refer(el), deed: { ...found.deed, target: { ...found.deed.target, context } } })
    }
    return { asks, choices }
  }
}
