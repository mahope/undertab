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
  /** A box that says more than this may say something further down that nobody has looked at, such as a price. */
  const BOX = 8000
  const DIALOG = "dialog,[role=dialog],[role=alertdialog],[aria-modal=true]"
  /** What is written in is something else than an answer about cookies. */
  const WRITTEN = "input:not([type=checkbox],[type=radio],[type=button],[type=submit],[type=image],[type=hidden]),textarea"

  /** What a refusal is about, or what it leaves. */
  const NAMED = /cookie|necessary|essential|nødvendig|påkræv/i
  const PRESSED = "button,a,[role=button],input", WORDS = /\p{L}/u

  const shows = (el: Element): boolean => getComputedStyle(el).display === "contents" || Element.prototype.checkVisibility.call(el, { visibilityProperty: true, opacityProperty: true })
  const apart = (el: Element): boolean => matches(el, DIALOG) || ["fixed", "sticky"].includes(getComputedStyle(el).position)
  /** What `el` says in pieces, in the page's order, without its buttons and links and the boxes in it. `after`: it comes after `mark`. */
  function* pieces(el: Element, mark?: Element): Generator<{ text: string; after: boolean }> {
    let after = false
    function* walk(node: Node): Generator<{ text: string; after: boolean }> {
      if (node === mark) after = true
      else if (node instanceof Text) { if (WORDS.test(node.data)) yield { text: node.data, after } }
      else if (node instanceof Element && !unread(get.tag(node)) && shows(node) && (node === el || !(matches(node, PRESSED) || (apart(node) && !(mark && within(mark, node)))))) {
        for (const child of children(node)) yield* walk(child)
      }
    }
    yield* walk(el)
  }
  /** Whether it says anything besides what its buttons and links are called. */
  const speaks = (el: Element): boolean => !pieces(el).next().done

  /**
   * The nearest thing that asks: a dialog, or something that stays in place while the page moves, or a frame of its own.
   * A row of buttons that stays in place is a part of what it lies in. `known`: which elements have been asked whether they speak.
   */
  function boxOf(el: Element, known: Map<Element, boolean>): Element | undefined {
    let last = el
    for (let at = up(el); at; at = up(at)) {
      last = at
      if (get.tag(at) === "body") break
      if (matches(at, DIALOG)) return at
      if (!apart(at)) continue
      if (!known.has(at)) known.set(at, speaks(at))
      if (known.get(at)) return at
    }
    return top === self ? undefined : last
  }
  /** What a box says, if it is one about cookies. `sure`: all of it has been read, nothing is written in it, and it holds no other box, as the whole of an app can. */
  function asking(box: Element): { said: string; sure: boolean } | undefined {
    const said = textOf(box, [], BOX + 10), whole = said.length <= BOX
    if (!COOKIE.test(said) || !(whole || matches(box, DIALOG))) return undefined
    const any = (css: string, fits: (el: Element) => boolean) => { for (const el of every(css, box)) if (fits(el)) return true; return false }
    const other = (el: Element) => (matches(el, DIALOG) || getComputedStyle(el).position === "fixed") && shows(el) && speaks(el)
    return { said, sure: whole && !any(WRITTEN, shows) && !any("*", other) }
  }
  /** Whether what stands before a button, in the nearest thing around it that says something, is about cookies. In an app `Reject all` can be about the list above it. */
  function follows(el: Element, box: Element): boolean {
    for (let at = up(el); at; at = up(at)) {
      const said = [...pieces(at, el)]
      if (said.length) return said.some(({ text, after }) => !after && COOKIE.test(text))
      if (at === box) return false
    }
    return false
  }

  /** `asks`: there is such a box, whatever its buttons say. */
  export function cookieBox(): Answer {
    const found: { el: Element; label: string; box: Element; said: string }[] = [], boxes = new Map<Element, ReturnType<typeof asking>>()
    const known = new Map<Element, boolean>(), around = new Map<Element | null, Element | undefined>(), times = new Map<Element, Map<string, number>>()
    let asks = false
    for (const el of every("button,a,[role=button],input[type=button],input[type=submit]")) {
      // Cheap first, since a page can have thousands of them.
      const label = clean([get.text(el), attr(el, "aria-label"), attr(el, "value")].filter(Boolean).join(" "), Infinity).toLowerCase(), less = LESS.test(label)
      if (label.length > LONGEST || (!less && (asks || !MORE.test(label)))) continue
      if (!Element.prototype.checkVisibility.call(el, { visibilityProperty: true, opacityProperty: true })) continue
      const parent = up(el)
      if (!around.has(parent)) around.set(parent, boxOf(el, known))
      const box = around.get(parent)
      if (!box) continue
      if (!boxes.has(box)) boxes.set(box, asking(box))
      const about = boxes.get(box)
      if (!about) continue
      asks = true
      if (!less || !about.sure) continue
      const labels = times.get(box) ?? new Map<string, number>()
      times.set(box, labels.set(label, (labels.get(label) ?? 0) + 1))
      found.push({ el, label, box, said: about.said })
    }
    const choices: typeof found = []
    for (const f of found) {
      if (choices.length === MOST) break
      // The same answer more than once in one box is about the lines of a list.
      if (times.get(f.box)?.get(f.label) === 1 && (NAMED.test(f.label) || follows(f.el, f.box))) choices.push(f)
    }
    return { asks, choices: choices.map(({ el, said }) => { const f = facts(el); return { ...f, ref: refer(el), deed: { ...f.deed, target: { ...f.deed.target, context: said } } } }) }
  }
}
