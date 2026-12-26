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
  const HEADING = "h1,h2,h3,h4,h5,h6,[role=heading]"
  const PRESSED = "button,[role=button],input", WORDS = /\p{L}/u
  const words = (text: string) => new Set(text.split(" "))
  /** What the buttons of a box about cookies are called. With any other word on one of them, `Reject all` can be about something else. */
  const CHOICES = words("accept accepting all allow agree agreeing i ok okay got it yes no thanks reject decline deny refuse without continue and only just use the necessary essential strictly non optional additional selected selection save confirm my choices choice preferences settings options manage customize customise personalize show view see hide more less details learn read about our privacy policy close back cancel partners vendors statistics marketing functional analytics performance targeting advertising consent information info let me choose select not exit to legal notice statement imprint terms conditions of "
    + "accepter acceptér acceptere alle tillad forstået godkend ja nej tak afvis afslå uden at accept fortsæt og kun brug de nødvendige strengt ikke valgfrie valgte udvalgte gem bekræft mine valg indstillinger præferencer vælg tilpas administrer vis skjul flere mere mindre detaljer læs om privatliv privatlivspolitik luk tilbage annuller partnere leverandører statistik funktionelle samtykke se muligheder oplysninger vilkår betingelser for")
  /** What stands between the question and its buttons: kinds of cookies, that the choice can be changed, and who is let in by it. */
  const KINDS = words("necessary essential strictly functional statistics analytics performance preferences marketing targeting advertising always active on off or and nødvendige strengt funktionelle statistik præferencer markedsføring altid aktiv aktive til fra eller og")
  const CHANGING = /\b(change|withdraw|manage|update)\b.*\b(choices?|consent|preferences|settings)\b|\byour (choices?|privacy|consent)\b|(ændre|træk|tilbagekald).*(valg|samtykke)|\b(dit|dine) (valg|samtykke|privatliv)|\bby clicking\b|\byou consent\b|\bour (\d+ )?partners\b|\bved at klikke\b|\bdu samtykker\b|\bvores (\d+ )?partnere\b/i
  const only = (text: string, of: Set<string>): boolean => (text.toLowerCase().match(/\p{L}+/gu) ?? []).every((w) => of.has(w))

  const shows = (el: Element): boolean => getComputedStyle(el).display === "contents" || Element.prototype.checkVisibility.call(el, { visibilityProperty: true, opacityProperty: true })
  const apart = (el: Element): boolean => matches(el, DIALOG) || ["fixed", "sticky"].includes(getComputedStyle(el).position)
  const called = (el: Element): string => clean([get.text(el), attr(el, "aria-label"), attr(el, "value")].filter(Boolean).join(" "), Infinity).toLowerCase()

  /** A paragraph, or a button or link with what the paragraph says before it. */
  interface Piece { text: string; el?: Element; link?: boolean; /** What comes after it is about it. */ heading?: boolean }
  /** What a box says, in the page's order, up to what is `enough`. A paragraph of nothing but links to policies says nothing, but a heading does. */
  function pieces(box: Element, enough?: (text: string) => boolean): Piece[] {
    const out: Piece[] = []
    let text = "", own = false, done = false, heading = false
    const flush = () => {
      if (own || heading || !(COOKIE.test(text) || only(text, CHOICES))) { out.push({ text, heading }); done ||= enough?.(text) === true }
      text = ""; own = false
    }
    const walk = (node: Node, linked: boolean): void => {
      if (done) return
      if (node instanceof Text) { text += node.data; if (!linked && WORDS.test(node.data)) own = true; return }
      if (!(node instanceof Element) || unread(get.tag(node)) || !shows(node)) return
      if (get.tag(node) === "br") { flush(); return }
      if (node !== box && matches(node, PRESSED)) {
        if (node instanceof HTMLInputElement && !["button", "submit"].includes(node.type)) return
        flush()
        out.push({ text: "", el: node })
        return
      }
      const link = get.tag(node) === "a"
      if (link) out.push({ text: own ? text : "", el: node, link })
      const over = heading, title = matches(node, HEADING), block = title || !["inline", "contents"].includes(getComputedStyle(node).display)
      if (block) flush()
      heading = over || title
      for (const child of children(node)) walk(child, linked || link)
      if (block) flush()
      heading = over
    }
    walk(box, false)
    flush()
    return out
  }
  const says = (el: Element, what: RegExp): boolean => pieces(el, (t) => what.test(t)).some((p) => !p.el && what.test(p.text))

  /**
   * The nearest thing that asks: a dialog, or something that stays in place while the page moves, or a frame of its own.
   * A row that stays in place and does not name cookies is a part of what it lies in. `known`: what has been asked already.
   */
  function boxOf(el: Element, known: Map<Element, boolean>): Element | undefined {
    let last = el
    for (let at = up(el); at; at = up(at)) {
      last = at
      if (get.tag(at) === "body") break
      if (matches(at, DIALOG)) return at
      if (!apart(at)) continue
      if (!known.has(at)) known.set(at, says(at, getComputedStyle(at).position === "sticky" ? COOKIE : WORDS))
      if (known.get(at)) return at
    }
    return top === self ? undefined : last
  }
  /** What a box says, if it is one about cookies. `sure`: all of it has been read, nothing is written in it, and it holds no other box, as the whole of an app can. */
  function asking(box: Element): { said: string; sure: boolean } | undefined {
    const said = textOf(box, [], BOX + 10), whole = said.length <= BOX
    if (!COOKIE.test(said) || !(whole || matches(box, DIALOG))) return undefined
    const any = (css: string, fits: (el: Element) => boolean) => { for (const el of every(css, box)) if (fits(el)) return true; return false }
    const other = (el: Element) => (matches(el, DIALOG) || getComputedStyle(el).position === "fixed") && !matches(el, `${PRESSED},a`) && shows(el) && says(el, WORDS)
    return { said, sure: whole && !any(WRITTEN, shows) && !any("*", other) }
  }
  /**
   * Whether a refusal that does not say what it is about is the answer about cookies. The last thing said before it must be
   * about them, and every button must be one that such a box has. In an app, `Reject all` can be about a list.
   */
  function answers(el: Element, said: Piece[]): boolean {
    const known = (name: string) => COOKIE.test(name) || /^[x✕✖×⨯]$/.test(name) || (WORDS.test(name) && only(name, CHOICES))
    if (said.some((p) => p.el && !p.link && !known(called(p.el) || (attr(p.el, "title") ?? "").toLowerCase().trim()))) return false
    const at = said.findIndex((p) => p.el === el), here = said[at]
    if (!here) return false
    /** The first that says more than which kinds there are, or that the choice can be changed. A heading just before a button is what the button is about, unless it only names kinds of cookies. */
    const about = (some: Piece[], above: boolean) => some.find((p) => p.text && (!p.el || p === here) && (COOKIE.test(p.text) || !(only(p.text, KINDS) || (!(above && p.heading) && CHANGING.test(p.text)))))
    const before = about(said.slice(0, at + 1).reverse(), true)
    // `Continue without accepting` often stands in a corner above the text.
    return COOKIE.test((before ?? (/without|uden/.test(called(el)) ? about(said.slice(at + 1), false) : undefined))?.text ?? "")
  }

  /** `asks`: there is such a box, whatever its buttons say. */
  export function cookieBox(): Answer {
    const found: { el: Element; label: string; box: Element; said: string }[] = [], boxes = new Map<Element, ReturnType<typeof asking>>()
    const known = new Map<Element, boolean>(), around = new Map<Element | null, Element | undefined>(), times = new Map<Element, Map<string, number>>(), read = new Map<Element, Piece[]>()
    let asks = false
    for (const el of every("button,a,[role=button],input[type=button],input[type=submit]")) {
      // Cheap first, since a page can have thousands of them.
      const label = called(el), less = LESS.test(label)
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
      if (times.get(f.box)?.get(f.label) !== 1) continue
      if (!NAMED.test(f.label) && !read.has(f.box)) read.set(f.box, pieces(f.box))
      if (NAMED.test(f.label) || answers(f.el, read.get(f.box)!)) choices.push(f)
    }
    return { asks, choices: choices.map(({ el, said }) => { const f = facts(el); return { ...f, ref: refer(el), deed: { ...f.deed, target: { ...f.deed.target, context: said } } } }) }
  }
}
