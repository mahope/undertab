/**
 * What every page script needs: reaching elements, telling what they are called, and references.
 *
 * The `page-*.ts` files without imports are plain scripts. `page-access.ts` injects them into the
 * extension's isolated world, where the page's own functions do not exist. The elements are shared,
 * though, and a page can hide a form's or the document's properties behind an element of the same name
 * (`<input name=action>`). Everything that may meet a form or the document goes through `Page.get` and
 * the functions built on it, which take the property from the browser's own prototype.
 */
namespace Page {
  export type Root = Document | ShadowRoot

  /** Why something was not done, with the protocol's code for it. */
  /** `soon`: the page can make it possible by itself, such as a list that is filled once another has been chosen. */
  export interface Problem { code: string; problem: string; soon?: true; covered?: true }
  export const no = (code: string, problem: string): Problem => ({ code, problem })
  export const notYet = (code: string, problem: string): Problem => ({ code, problem, soon: true })

  /**
   * An element that our scripts met in a frame keeps that frame's types when the page moves it out here,
   * and `instanceof` would say that a link is none. The browser's own properties know better: each works
   * on its own kind of element and throws on all others, wherever the element is from. Every type that
   * these scripts ask for must be in the list; `tests/page-types.test.mjs` sees to that.
   */
  const KNOWN_BY: [{ prototype: object }, string][] = [
    [Document, "compatMode"], [DocumentFragment, "childElementCount"], [ShadowRoot, "host"], [Text, "wholeText"], [Element, "localName"], [HTMLElement, "lang"], [SVGElement, "ownerSVGElement"], [SVGAElement, "href"], [SVGUseElement, "href"], [MathMLElement, "tabIndex"],
    [HTMLAnchorElement, "href"], [HTMLAreaElement, "href"], [HTMLButtonElement, "type"], [HTMLDetailsElement, "open"], [HTMLFormElement, "method"], [HTMLFrameElement, "src"], [HTMLIFrameElement, "src"], [HTMLInputElement, "type"],
    [HTMLLabelElement, "htmlFor"], [HTMLOptGroupElement, "label"], [HTMLOptionElement, "selected"], [HTMLSelectElement, "type"], [HTMLSlotElement, "name"], [HTMLTextAreaElement, "type"],
  ]
  const ours = Function.prototype[Symbol.hasInstance], OurNode = Node
  if (!Object.hasOwn(Element, Symbol.hasInstance)) for (const [type, property] of KNOWN_BY) {
    const get = Object.getOwnPropertyDescriptor(type.prototype, property)!.get!
    Object.defineProperty(type, Symbol.hasInstance, { value(this: unknown, x: unknown): boolean {
      // A type without a line of its own inherits this from the one it extends, and is not that one.
      if (this !== type) return ours.call(this as typeof type, x) as boolean
      if (ours.call(type, x)) return true
      if (typeof x !== "object" || x === null || ours.call(OurNode, x)) return false
      try { get.call(x); return true } catch { return false }
    } })
  }

  const native = <T, R>(proto: T, name: keyof T) => {
    const get = Object.getOwnPropertyDescriptor(proto, name)!.get!
    return (on: unknown) => get.call(on) as R
  }
  export const get = {
    first: native<Node, Node | null>(Node.prototype, "firstChild"),
    next: native<Node, Node | null>(Node.prototype, "nextSibling"),
    parent: native<Node, Node | null>(Node.prototype, "parentNode"),
    text: native<Node, string | null>(Node.prototype, "textContent"),
    connected: native<Node, boolean>(Node.prototype, "isConnected"),
    tag: native<Element, string>(Element.prototype, "localName"),
    className: native<Element, string>(Element.prototype, "className"),
    before: native<Element, Element | null>(Element.prototype, "previousElementSibling"),
    after: native<Element, Element | null>(Element.prototype, "nextElementSibling"),
    fields: native<HTMLFormElement, HTMLFormControlsCollection>(HTMLFormElement.prototype, "elements"),
    title: native<Document, string>(Document.prototype, "title"),
    base: native<Node, string>(Node.prototype, "baseURI"),
    width: native<HTMLElement, number>(HTMLElement.prototype, "offsetWidth"),
    positioned: native<HTMLElement, Element | null>(HTMLElement.prototype, "offsetParent"),
    active: native<Document, Element | null>(Document.prototype, "activeElement"),
    activeInside: native<ShadowRoot, Element | null>(ShadowRoot.prototype, "activeElement"),
  }
  export const attr = (el: Element, name: string): string | null => Element.prototype.getAttribute.call(el, name)
  export const box = (el: Element): DOMRect => Element.prototype.getBoundingClientRect.call(el)
  export const matches = (el: Element, css: string): boolean => Element.prototype.matches.call(el, css)
  export const all = (root: Root | Element, css: string): NodeListOf<Element> =>
    (root instanceof Document ? Document : root instanceof ShadowRoot ? DocumentFragment : Element).prototype.querySelectorAll.call(root, css)
  const byId = (root: Node, id: string): Element | null =>
    root instanceof Document ? Document.prototype.getElementById.call(root, id) : root instanceof DocumentFragment ? DocumentFragment.prototype.getElementById.call(root, id) : null
  export const rootOf = (node: Node): Node => Node.prototype.getRootNode.call(node)

  /** The only elements that can have a shadow root, besides custom ones. */
  const HOSTS = "article,aside,blockquote,body,div,footer,h1,h2,h3,h4,h5,h6,header,main,nav,p,section,span"
  const hosts = new Set(HOSTS.split(","))
  export const shadow = (el: Element): ShadowRoot | null => {
    const tag = get.tag(el)
    return (hosts.has(tag) || tag.includes("-")) && el instanceof HTMLElement ? (chrome.dom.openOrClosedShadowRoot(el) as ShadowRoot | null) : null
  }
  /** Parent as the page is drawn: from a shadow root to the element that holds it. */
  export const up = (node: Node): Element | null => {
    const parent = get.parent(node)
    return parent instanceof ShadowRoot ? parent.host : parent instanceof Element ? parent : null
  }
  /** The animations in each tree, and by the element they are on once that has been asked for, while `still` runs. */
  let moving: Map<Node, { all: Animation[]; on?: Map<Element, Animation[]> }> | null = null
  /** The labels in each tree by the `id` they are for, and how many fields of one character each element holds, while `still` runs. */
  let labels: Map<Node, Map<string, Element[]>> | null = null, digits: Map<Node, number> | null = null
  /**
   * For work that looks at many elements and changes nothing on the page. The browser goes through every animation there is
   * each time an element is asked for its own, so here they are all asked for once. So are the labels, which else are gone
   * through for every field: 4,000 fields took four seconds, and twice as many four times as long.
   */
  export function still<T>(work: () => T): T {
    if (moving) return work()
    moving = new Map(); labels = new Map(); digits = new Map()
    try { return work() } finally { moving = labels = digits = null }
  }
  function tree(root: Document | ShadowRoot): { all: Animation[]; on?: Map<Element, Animation[]> } {
    let known = moving?.get(root)
    if (!known) {
      known = { all: (root instanceof Document ? Document : ShadowRoot).prototype.getAnimations.call(root) }
      moving?.set(root, known)
    }
    return known
  }
  export const anyMove = (): boolean => tree(document).all.length > 0
  function animationsOf(el: Element): Animation[] {
    const root = moving && rootOf(el)
    if (!(root instanceof Document || root instanceof ShadowRoot)) return Element.prototype.getAnimations.call(el)
    const known = tree(root)
    if (!known.on) {
      known.on = new Map()
      for (const a of known.all) {
        const { target, pseudoElement } = (a.effect ?? {}) as Partial<KeyframeEffect>
        if (!target || pseudoElement) continue
        const of = known.on.get(target)
        if (of) of.push(a); else known.on.set(target, [a])
      }
    }
    // The browser may not have looked at the style of what is far outside the window until it is asked, and then it begins.
    return known.on.get(el) ?? (getComputedStyle(el).animationName === "none" ? [] : Element.prototype.getAnimations.call(el))
  }
  /**
   * It is unseen now, and an animation of its own that runs ends with it seen. A tab that has never been in front draws no
   * frames, so there that animation stands at its start for as long as an agent works. We judge by the last keyframe also
   * when the animation does not stay there: what the style is without it cannot be asked without touching the page.
   */
  export const fadesIn = (el: Element): boolean => {
    let seen = false
    // The last of those that have a say now is the one that counts. One that has not begun can only add.
    for (const { effect, playState, playbackRate, currentTime } of animationsOf(el)) {
      const time = effect?.getComputedTiming(), frames = (effect as KeyframeEffect | null)?.getKeyframes().filter((f) => f.opacity !== undefined)
      if (!time || !frames?.length) continue
      const { delay = 0, activeDuration, iterationStart = 0, iterations = 1, direction } = time, rounds = iterationStart + iterations
      const turned = direction === "reverse" || (direction === "alternate" && rounds % 2 === 0) || (direction === "alternate-reverse" && rounds % 2 === 1)
      const at = (offset: number) => frames.filter((f) => f.computedOffset === offset).at(-1)?.opacity
      const end = at(turned ? 0 : 1)
      // Not one that never ends or goes by how far the page is scrolled. Nor a slow one, which could tell us what no user waits to see.
      const ends = playState === "running" && playbackRate > 0 && typeof activeDuration === "number" && (typeof currentTime === "number" || currentTime === null)
        && (delay + activeDuration - Math.min(0, currentTime ?? 0)) / playbackRate <= SOON
        && iterations > 0 && Number.isInteger(rounds)
        && (end === undefined ? at(turned ? 1 : 0) !== undefined : parseFloat(String(end)) >= FAINT)
      seen = ends || (seen && time.progress === null)
    }
    return seen
  }
  /** Under this an opacity hides what it is on. */
  export const FAINT = 0.05
  /** Milliseconds that something may take to fade in, its delay counted in. */
  const SOON = 10_000
  /** A user sees it, or would once it has faded in. */
  export function shows(el: Element): boolean {
    const visible = (opacityProperty: boolean) => Element.prototype.checkVisibility.call(el, { visibilityProperty: true, opacityProperty })
    if (visible(true) || !visible(false)) return visible(true)
    let fading = false
    for (let at: Element | null = el; at; at = over(at)) if (getComputedStyle(at).opacity === "0") { if (!fadesIn(at)) return false; fading = true }
    return fading
  }
  /** Where an event goes next. What a shadow root shows in a slot passes through that slot. */
  export const over = (node: Node): Element | null => {
    const parent = up(node), inside = parent && get.parent(node) === parent ? shadow(parent) : null
    return (inside && [...all(inside, "slot")].find((s) => s instanceof HTMLSlotElement && s.assignedNodes().includes(node as Element))) || parent
  }
  export const within = (inner: Node, outer: Element): boolean => {
    for (let at: Node | null = inner; at; at = over(at)) if (at === outer) return true
    return false
  }
  /** A link's address as written. Links in a drawing have an older way to write it, and can be animated. */
  export const hrefOf = (el: Element): string | null => {
    if (el instanceof SVGAElement) return el.href.animVal || (attr(el, "href") ?? Element.prototype.getAttributeNS.call(el, "http://www.w3.org/1999/xlink", "href"))
    return el instanceof HTMLAnchorElement || el instanceof HTMLAreaElement || el instanceof MathMLElement ? attr(el, "href") : null
  }

  export const clean = (text: string | null | undefined, limit = 200): string => {
    // Private use characters are icons. Quotes and brackets are the outline's own marks.
    const flat = (text ?? "").replace(/[\s\u200b\ufeff\ue000-\uf8ff]+/g, " ").trim()
    return flat.length > limit ? `${flat.slice(0, limit - 1)}…` : flat
  }
  /** Quick, for telling whether something is the same as before. Not for what a page may try to match. */
  export const hash = (text: string): string => {
    let a = 0xdeadbeef, b = 0x41c6ce57
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i)
      a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677)
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36)
  }

  /** What must survive if two calls load these files at the same time. */
  interface State {
    /** Names this document. A reference from an earlier page has another one. */
    nonce: string
    /** How many times the user has had the tab and given it back. */
    times: number
    /** Goes into every digest and nowhere else, so that nobody can find a short code by trying them all. */
    readonly salt: string
    readonly ids: WeakMap<Element, string>
    readonly refs: Map<string, { el: WeakRef<Element>; print: string }>
    known: WeakMap<Element, string>
    /** Fields that changed since we came, and fields that have held a password. */
    readonly touched: WeakSet<Element>
    readonly secret: WeakSet<Element>
    count: number
    looseTouched: boolean
  }
  const random = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (n) => "abcdefghjkmnpqrstuvwxyz23456789"[n % 31]).join("")
  export const state: State = (Page as { state?: State }).state
    ?? { nonce: random(), times: 0, salt: crypto.getRandomValues(new Uint32Array(8)).join(), ids: new WeakMap(), refs: new Map(), known: new WeakMap(), touched: new WeakSet(), secret: new WeakSet(), count: 0, looseTouched: false }

  /** Kills every reference and handle from before the user had the tab. What has been secret stays so. */
  export function renew(times: number): void {
    if (state.times === times) return
    state.times = times
    state.nonce = random()
    state.refs.clear()
    state.known = new WeakMap()
    forgetLooks()
  }

  // ---- What an element is

  const TEXT_TYPES = new Set(["text", "search", "tel", "url", "email", "password", "number", "date", "time", "datetime-local", "month", "week", "color"])
  const BUTTON_TYPES = new Set(["submit", "button", "reset", "image"])
  const ROLES = new Set(["button", "link", "checkbox", "radio", "switch", "tab", "menuitem", "menuitemcheckbox", "menuitemradio", "option", "combobox", "textbox", "searchbox", "slider", "spinbutton", "treeitem"])
  export const ACTIONABLE = `a[*|href],area[href],button,input:not([type=hidden]),select,textarea,summary,canvas,[contenteditable]:not([contenteditable=false]),[onclick],${[...ROLES].map((r) => `[role=${r}]`).join()}`

  export const takesText = (el: Element): el is HTMLInputElement | HTMLTextAreaElement =>
    el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && TEXT_TYPES.has(el.type))
  export const editingHost = (el: Element): HTMLElement | null => {
    if (!(el instanceof HTMLElement) || !el.isContentEditable) return null
    let host = el
    for (let at = up(el); at instanceof HTMLElement && at.isContentEditable === true; at = up(at)) host = at
    return host
  }
  /** Whether it is the `summary` that opens a `details`. Any other element of that name is only text. */
  export const opens = (el: Element): boolean => {
    const named = (x: Element) => x instanceof HTMLElement && get.tag(x) === "summary"
    if (!named(el) || !(get.parent(el) instanceof HTMLDetailsElement)) return false
    for (let at = get.before(el); at; at = get.before(at)) if (named(at)) return false
    return true
  }
  /** What kind of thing it is, or null if there is nothing to do with it. */
  export function kind(el: Element): string | null {
    const role = attr(el, "role")?.trim().split(/\s+/)[0]?.toLowerCase()
    if (el instanceof HTMLInputElement) {
      if (el.type === "hidden") return null
      if (BUTTON_TYPES.has(el.type)) return role && ROLES.has(role) ? role : "button"
      if (el.type === "checkbox" || el.type === "radio") return role === "switch" ? role : el.type
      if (el.type === "range") return "slider"
      if (el.type === "file") return "file"
      return role === "combobox" ? role : el.type === "text" ? "textbox" : `${el.type} field`
    }
    if (role && ROLES.has(role)) return role
    const tag = get.tag(el)
    if (tag === "a" || tag === "area") return hrefOf(el) !== null ? "link" : attr(el, "onclick") !== null ? "clickable" : null
    if (tag === "button" || tag === "select" || tag === "canvas" || opens(el)) return tag
    if (tag === "textarea") return "textbox"
    const edit = attr(el, "contenteditable")
    if (edit !== null && edit !== "false" && editingHost(el) === el) return "rich text"
    return attr(el, "onclick") !== null ? "clickable" : null
  }

  // ---- What it is called

  const UNREAD = new Set(["script", "style", "noscript", "template", "textarea", "select", "datalist", "iframe", "object", "head", "title"])
  export const unread = (tag: string): boolean => UNREAD.has(tag)
  const drawn = (el: Element, which: "::before" | "::after"): string => {
    const content = getComputedStyle(el, which).content
    return content.startsWith('"') ? content.slice(1, content.indexOf('"', 1) < 0 ? undefined : content.lastIndexOf('"')) : ""
  }
  export const pictureName = (el: Element): string => {
    const title = get.tag(el) === "svg" ? all(el, "title")[0] : undefined
    return clean(attr(el, "alt") ?? attr(el, "aria-label") ?? (title ? get.text(title) : attr(el, "title")))
  }
  /** The text a user sees in it, with images by their names. `images` collects those names too. */
  export function textOf(el: Element, images: string[] = [], limit = 400, without?: Element): string {
    let out = ""
    // Pages are written with much more space than text, and it must not use up the limit.
    const put = (text: string) => { const t = text.replace(/\s+/g, " "); out += !out || out.endsWith(" ") ? t.trimStart() : t }
    const walk = (node: Node, shown: boolean): void => {
      if (out.length > limit) return
      if (node instanceof Text) { if (shown) put(node.data); return }
      if (!(node instanceof Element) || node === without) return
      const tag = get.tag(node)
      if (unread(tag)) return
      const style = getComputedStyle(node)
      if (style.display === "none" || style.contentVisibility === "hidden") return
      const visible = style.visibility === "visible" && (style.opacity !== "0" || fadesIn(node)) && style.fontSize !== "0px"
      if (tag === "img" || tag === "svg" || tag === "canvas" || (node instanceof HTMLInputElement && node.type === "image")) {
        const name = pictureName(node)
        images.push(name)
        if (visible) put(` ${name} `)
        return
      }
      const apart = !style.display.startsWith("inline") || (node !== el && kind(node) !== null)
      if (apart) put(" ")
      if (visible) put(drawn(node, "::before"))
      for (const child of children(node)) walk(child, visible)
      if (visible) put(drawn(node, "::after"))
      if (apart) put(" ")
    }
    walk(el, true)
    return clean(out, limit)
  }
  /** The shadow roots that have been gone into, and how many times that or a filled slot has. What happens in there is not told to who listens outside. */
  export const inner = { count: 0, roots: new Set<ShadowRoot>() }
  /** Children as the page is drawn: a shadow root instead of the element's own, and what a slot shows. */
  export function* children(node: Node): Generator<Node> {
    if (node instanceof HTMLSlotElement) {
      const assigned = node.assignedNodes({ flatten: true })
      if (assigned.length) { inner.count++; yield* assigned; return }
    }
    const inside = node instanceof Element ? shadow(node) : null
    if (inside) { inner.count++; inner.roots.add(inside) }
    for (let at = get.first(inside ?? node); at; at = get.next(at)) yield at
  }

  const spoken = (el: Element): string => {
    const ids = attr(el, "aria-labelledby")?.trim()
    const parts = ids ? ids.split(/\s+/).map((id) => byId(rootOf(el), id)).filter((x) => x !== null).map((x) => attr(x, "aria-label") || textOf(x) || clean(get.text(x))) : []
    return clean(parts.join(" ")) || clean(attr(el, "aria-label"))
  }
  function labelsFor(root: Document | ShadowRoot, id: string): Element[] {
    let known = labels?.get(root)
    if (!known) {
      known = new Map()
      for (const l of all(root, "label[for]")) { const to = attr(l, "for")!, of = known.get(to); if (of) of.push(l); else known.set(to, [l]) }
      labels?.set(root, known)
    }
    return known.get(id) ?? []
  }
  /** Those around it and those that name it, also if a page has more than one. */
  export function labelsOf(el: Element): Element[] {
    if (el instanceof HTMLFormElement || !("labels" in el)) return []
    // `el.labels` walks the whole document for every element: seven seconds on a page with 9,000 buttons.
    const id = attr(el, "id"), root = rootOf(el), found: Element[] = []
    for (let at = up(el); at; at = up(at)) if (at instanceof HTMLLabelElement && at.control === (el as Element)) found.push(at)
    if (id && (root instanceof Document || root instanceof ShadowRoot)) found.push(...labelsFor(root, id).filter((l) => !found.includes(l)))
    return found
  }
  const labelled = (el: Element): string => clean(labelsOf(el).map((l) => textOf(l)).join(" "))
  /** Every name it goes by, the one to show first. A page can give a button one text and another label. */
  export function names(el: Element): { all: string[]; images: string[]; text: string } {
    const images: string[] = [], button = el instanceof HTMLInputElement && BUTTON_TYPES.has(el.type)
    const value = button ? (el.type === "image" ? "" : clean(el.value) || (el.type === "submit" ? "Submit" : el.type === "reset" ? "Reset" : "")) : ""
    const field = takesText(el) || el instanceof HTMLSelectElement || editingHost(el) === el
    const text = field ? "" : textOf(el, images)
    const found = [spoken(el), labelled(el), value, text, clean(attr(el, "alt")), clean(attr(el, "title")), clean(attr(el, "placeholder")), clean(attr(el, "aria-placeholder"))]
    const shown = found.filter((x, i) => x && found.indexOf(x) === i)
    if (!shown.length && (field || el instanceof HTMLInputElement)) shown.push(...[clean(attr(el, "name"))].filter(Boolean))
    return { all: shown, images, text }
  }

  // ---- Fields whose content is never shown

  const SECRET_NAME = /pass(word|wd|code|phrase)|adgangs?kode|kode ?ord|card.?(number|no\b|num)|kort.?(nummer|nr)|\bcc.?(num|csc|cvc|exp)|\b(cvc|cvv|csc)\d?\b|security.?code|kontrol.?(cifre|kode)|sikkerheds.?kode|one.?time|\botp\b|engangs|verification.?code|bekræftelses.?kode|\bpin\b|pin.?(code|kode)|\b(2fa|mfa|totp)\b/i
  const SECRET_AUTOFILL = /(^|\s)(cc-(number|csc|exp|exp-month|exp-year)|one-time-code|(current|new)-password)(\s|$)/i
  const cardNumber = (text: string): boolean => {
    const digits = text.replace(/[ -]/g, "")
    if (!/^\d{13,19}$/.test(digits)) return false
    let sum = 0
    for (let i = 0; i < digits.length; i++) { const d = Number(digits[digits.length - 1 - i]) * (i % 2 ? 2 : 1); sum += d > 9 ? d - 9 : d }
    return sum % 10 === 0
  }
  /** A code typed into one small field per digit. */
  const digitBox = (el: Element): boolean => {
    if (!(el instanceof HTMLInputElement) || el.maxLength !== 1) return false
    const around = el.form ?? up(up(el) ?? el), root = rootOf(el), boxes = (inside: Root | Element | null): number => {
      if (!inside) return 0
      const known = digits?.get(inside), count = known ?? all(inside, "input[maxlength='1']").length
      if (known === undefined) digits?.set(inside, count)
      return count
    }
    // An element of the page's own may hold only the code. A whole page in one has many small fields of other kinds.
    const alone = root instanceof ShadowRoot ? boxes(root) : 0
    return boxes(around) >= 4 || (alone >= 4 && alone <= 12)
  }
  export function secret(el: Element): boolean {
    if (state.secret.has(el)) return true
    const field = el as HTMLInputElement, text = takesText(el)
    const named = [attr(el, "name"), attr(el, "id"), attr(el, "placeholder"), spoken(el), labelled(el), attr(el, "data-testid")].map((x) => (x ?? "").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " "))
    const yes = (el instanceof HTMLInputElement && el.type === "password")
      || SECRET_AUTOFILL.test(attr(el, "autocomplete") ?? "") || named.some((n) => SECRET_NAME.test(n))
      || !["", "none"].includes(getComputedStyle(el).getPropertyValue("-webkit-text-security")) || (text && cardNumber(field.value)) || digitBox(el)
    // Kept, so that "show password" does not show it to us.
    if (yes) state.secret.add(el)
    return yes
  }

  /** Every element that fits, also in shadow roots. */
  export function* every(css: string, root: Root | Element = document): Generator<Element> {
    yield* all(root, css)
    const own = root instanceof Element ? shadow(root) : null
    if (own) yield* every(css, own)
    for (const el of all(root, "*")) { const inside = shadow(el); if (inside) yield* every(css, inside) }
  }
  /** Notes which fields hold secrets now, before the user can make the page show one of them as plain text. */
  export const markSecrets = (): void => still(() => { for (const el of every("input,textarea")) secret(el) })

  const CODE_NAME = /one.?time|\botp\b|engangs|verification.?code|bekræftelses.?kode|\b(2fa|mfa|totp)\b/i
  const ROBOT = /^https:\/\/([^/]+\.)?(recaptcha\.net|google\.com\/recaptcha|hcaptcha\.com|challenges\.cloudflare\.com|arkoselabs\.com|funcaptcha\.com|captcha-delivery\.com)\//
  /** What on this page only the user can do. A guess, for the advice in an error; nothing is allowed or refused by it. */
  export const onlyUser = (): "login" | "code" | "robot" | undefined => still(needed)
  function needed(): "login" | "code" | "robot" | undefined {
    const shown = (el: Element, least = 1) => { const b = box(el); return b.width >= least && b.height >= least && getComputedStyle(el).visibility === "visible" }
    if ([...all(document, "iframe[src]")].some((f) => ROBOT.test((f as HTMLIFrameElement).src) && shown(f, 40)) || [...all(document, ".g-recaptcha,.h-captcha,.cf-turnstile")].some((f) => shown(f, 40))) return "robot"
    const fields = [...all(document, "input")].filter((f): f is HTMLInputElement => f instanceof HTMLInputElement && shown(f) && !matches(f, ":disabled"))
    if (fields.some((f) => attr(f, "autocomplete") === "one-time-code" || digitBox(f) || CODE_NAME.test([attr(f, "name"), attr(f, "id"), spoken(f), labelled(f)].join(" ").replace(/[_-]+/g, " ")))) return "code"
    // Beside many other fields it is a form to fill in, and not what stands in the way.
    const beside = new Map<HTMLFormElement | null, number>()
    for (const f of fields) if (!/^(checkbox|radio|submit|button|image|reset)$/.test(f.type)) beside.set(f.form, (beside.get(f.form) ?? 0) + 1)
    return fields.some((f) => f.type === "password" && attr(f, "autocomplete") !== "new-password" && beside.get(f.form)! <= 4) ? "login" : undefined
  }

  // ---- References

  const ROWS = "tr,li,article,[role=row],[role=listitem],[role=option],[role=article],[role=treeitem]"
  const twin = (a: Element, b: Element | null): boolean => !!b && get.tag(a) === get.tag(b) && get.className(a) === get.className(b)
  /** Text of the row, card or list item it belongs to. Lists reuse elements for other rows as they scroll. */
  export interface Row { text: string; print: string }
  export function rowOf(el: Element, seen?: WeakMap<Element, Row>): Row {
    let at = up(el)
    for (let level = 0; at && level < 10; level++, at = up(at)) {
      if (!matches(at, ROWS) && !twin(at, get.before(at)) && !twin(at, get.after(at))) continue
      const cached = seen?.get(at)
      if (cached) { if (cached.text) return cached; continue }
      let words = get.text(at) ?? "", own = 0
      const acts = all(at, ACTIONABLE)
      // What a list can be set to says nothing of which row it is, and often comes when another field has been filled in.
      for (const x of acts) if (x instanceof HTMLSelectElement) words = words.replace(get.text(x) ?? "", () => " ")
      const text = clean(words, Infinity)
      for (const x of acts) if (!(x instanceof HTMLSelectElement)) own += clean(get.text(x), Infinity).length
      // Only buttons: a cell or a toolbar. The row that says which one it is lies further out.
      const row = text.replace(/ /g, "").length > own ? { text: clean(text, 1000), print: hash(text) } : { text: "", print: "" }
      seen?.set(at, row)
      if (row.text) return row
    }
    return { text: "", print: "" }
  }
  /** Everything that makes it this element and not another. If one part changes, the reference is dead. */
  const print = (el: Element, seen?: WeakMap<Element, Row>, { all, images } = names(el)): string => {
    const button = el as HTMLButtonElement
    return JSON.stringify([kind(el), all, images, attr(el, "type"), hrefOf(el), attr(el, "formaction"), button.form instanceof HTMLFormElement ? attr(button.form, "action") : null, rowOf(el, seen).print])
  }
  /** `called`: its names, if they are known already. */
  export function refer(el: Element, seen?: WeakMap<Element, Row>, called?: ReturnType<typeof names>): string {
    const now = print(el, seen, called), old = state.known.get(el)
    if (old) { if (state.refs.get(old)?.print === now) return old; state.refs.delete(old) }
    const ref = `${state.nonce}-${++state.count}`
    state.known.set(el, ref)
    state.refs.set(ref, { el: new WeakRef(el), print: now })
    return ref
  }
  export function forget(): void {
    for (const [ref, { el }] of state.refs) { const it = el.deref(); if (!it || !get.connected(it)) state.refs.delete(ref) }
  }
  export const STALE = no("not_found", "the page has changed since this reference was read; read it again")

  /**
   * Whether what a selector finds could tell what a secret field holds: `[value^="a"]` one letter at a time. Read as the
   * browser has understood it, so that no other way to write the same slips by. Throws if it is no selector.
   */
  function tellsSecret(selector: string): boolean {
    const sheet = new CSSStyleSheet()
    sheet.insertRule(`${selector}{}`)
    const rule = sheet.cssRules[0]
    if (sheet.cssRules.length !== 1 || !rule || !("selectorText" in rule)) throw new Error("no selector")
    // What a button or a radio button is worth is no secret, and it is how many pages tell them apart.
    const text = String(rule.selectorText).replace(/(?<=^|[\s>+~,(])(button|input\[type="?(radio|checkbox|submit|button)"?\])\[value[~|^$*]?="[^"\\]*"( [is])?\]/gi, "$1")
    const asked = /\[([^\]"'=]*\|)?value\s*[~|^$*]?=/i.test(text), chosen = /:checked|:default|\[([^\]"'=]*\|)?selected/i.test(text)
    return (asked && [...every("input,textarea")].some(secret)) || ((asked || chosen) && [...every("select")].some(secret))
  }
  const TELLS = no("not_supported", "this page has a field whose content is hidden from you, so a selector here may not ask what a field holds or which choice is made. Name the element in another way, or read the page and use the handle it gives")

  export const find = (ask: { ref?: string; selector?: string }): Element | Problem => still(() => sought(ask))
  function sought(ask: { ref?: string; selector?: string }): Element | Problem {
    if (ask.ref) {
      const known = state.refs.get(ask.ref), el = known?.el.deref()
      return el && get.connected(el) && print(el) === known!.print ? el : STALE
    }
    const search = (root: Root): Element | null => {
      const hit = all(root, ask.selector ?? "")[0]
      if (hit) return hit
      for (const el of all(root, "*")) { const inside = shadow(el), inner = inside && search(inside); if (inner) return inner }
      return null
    }
    try { return tellsSecret(ask.selector ?? "") ? TELLS : search(document) ?? no("not_found", "nothing on the page fits the selector now. Read the page, and use the handle it gives") } catch { return no("malformed", "the selector cannot be read") }
  }

  // ---- What the policy core is told before a click

  /** Mirrors `Target` in `core/policy.blood`. */
  export interface Target {
    kind: "Button" | "Submit" | "Link" | "Field" | "Toggle" | "Tab" | "Summary" | "Other"
    element: string
    text: string
    name: string
    href: string
    download: boolean
    context: string
    form: "NoForm" | { Form: { method: string; address: string; changed: boolean; search: boolean; password: boolean } }
    unnamed_image: boolean
    loose_changes: boolean
  }
  const KINDS: Record<string, Target["kind"]> = {
    button: "Button", link: "Link", checkbox: "Toggle", radio: "Toggle", switch: "Toggle", menuitemcheckbox: "Toggle", menuitemradio: "Toggle", tab: "Tab", summary: "Summary",
    textbox: "Field", searchbox: "Field", select: "Field", combobox: "Field", slider: "Field", spinbutton: "Field", file: "Field", "rich text": "Field",
  }
  /** Stays with the element for as long as the document lives, whatever happens to its text. */
  export const idOf = (el: Element): string => {
    if (!state.ids.has(el)) state.ids.set(el, `${state.nonce}/${++state.count}`)
    return state.ids.get(el)!
  }
  /** Text of the dialog it is in, without its own: "Cancel" in a dialog must not look like one about cancelling. "Yes" means nothing without it. */
  const contextOf = (el: Element): string => {
    for (let at = up(el); at; at = up(at)) if (matches(at, "dialog,[role=dialog],[role=alertdialog],[aria-modal=true]")) return textOf(at, [], 1000, textOf(el).length < 400 ? el : undefined)
    return ""
  }
  export interface Facts {
    kind: string
    /** Every text it shows or carries: visible text, `aria-label`, `value`, `title`, image names. */
    labels: string[]
    /** An image without a name is in it, so the labels may not tell what a user sees. */
    unnamedImage: boolean
    type: string
    /** Where it leads: a link's address, or where its form is sent. */
    target?: string
    newTab: boolean
    download: boolean
    /**
     * Every link, and every button that sends or empties a form, that the click can get to, in words. With
     * more than one, `target` and the rest tell of the first alone, and the click is refused.
     */
    reaches: string[]
    /** `changed`: a field differs from how the page was served, or was changed since we came. */
    form?: { submits: boolean; method: string; changed: boolean; filled: boolean; search: boolean; secret: boolean }
    /** A field outside every form was changed. Many pages send without a form. */
    looseChanges: boolean
    /** The row or card it is in. */
    row: string
    disabled: boolean
    /** The same in the policy core's words, for `Deed` in `docs/protocol.md`. */
    deed: { target: Target; page: string }
    /** Same element, same labels, same form with the same content. An approval is for one of these. */
    token: string
  }
  const fieldState = (el: Element): string =>
    el instanceof HTMLInputElement ? (el.type === "checkbox" || el.type === "radio" ? String(el.checked) : el.value)
      : el instanceof HTMLTextAreaElement ? el.value
        : el instanceof HTMLSelectElement ? [...el.options].map((o) => (o.selected ? "1" : "0")).join("") : ""
  const servedState = (el: Element): string => {
    if (el instanceof HTMLInputElement) return el.type === "checkbox" || el.type === "radio" ? String(el.defaultChecked) : el.type === "file" ? "" : el.defaultValue
    if (el instanceof HTMLTextAreaElement) return el.defaultValue
    if (!(el instanceof HTMLSelectElement)) return ""
    const served = [...el.options].map((o) => (o.defaultSelected ? "1" : "0"))
    if (!el.multiple && !served.includes("1") && served.length) served[0] = "1"
    return served.join("")
  }
  /** What a press on it sets off: the button around an icon, or the control behind a label. */
  export function pressed(el: Element): Element {
    for (let at: Element | null = el; at; at = over(at)) {
      if (at instanceof HTMLLabelElement && at.control) return at.control
      if (kind(at)) return at
    }
    return el
  }
  export const formOf = (el: Element | null): HTMLFormElement | null => { const form = (el as HTMLButtonElement | null)?.form; return form instanceof HTMLFormElement ? form : null }
  export const buttonType = (el: Element): string | null => (el instanceof HTMLButtonElement || (el instanceof HTMLInputElement && BUTTON_TYPES.has(el.type)) ? el.type : null)
  export interface Reach {
    /** It shows a drawing whose original was not found for certain, such as one from another file. */
    unseen: boolean
    /** Links, and buttons that send or empty a form. */
    targets: Element[]
    /** What labels on the way press. */
    controls: Element[]
    /** Every real button on the way, also one that does nothing by itself. */
    buttons: Element[]
  }
  /**
   * What a `use` shows is a copy that no script can see, neither in an event's path nor at a point. A link
   * in it works when the browser's own input hits it. So the links are taken from the original.
   * Only `#name` surely means this page. A full address may have meant another file when it was drawn.
   */
  function drawnBy(use: SVGUseElement, out: Reach, been: Set<Element>): void {
    const address = use.href.animVal || (attr(use, "href") ?? Element.prototype.getAttributeNS.call(use, "http://www.w3.org/1999/xlink", "href") ?? "")
    if (address === "" || address === "#") return
    const named = address.startsWith("#")
    if (!named) out.unseen = true
    if (!named && resolve(address).split("#")[0] !== location.href.split("#")[0]) return
    let id = "", found = false
    // Read by the browser, which drops line breaks and tabs. What it decodes in its own way stays unknown.
    try { id = decodeURIComponent(new URL(address, "http://page/").hash.slice(1)) } catch { /* Then nothing is found. */ }
    for (const root of [rootOf(use), document]) {
      const drawing = byId(root, id)
      if (!drawing) continue
      found = true
      if (been.has(drawing)) continue
      been.add(drawing)
      for (const el of [drawing, ...all(drawing, "*")]) {
        if (hrefOf(el) !== null && !out.targets.includes(el)) out.targets.push(el)
        if (el instanceof SVGUseElement) drawnBy(el, out, been)
      }
    }
    if (!found) out.unseen = true
  }
  /**
   * Everything a click here can get to: what lies around it, all the way out, and the same again from
   * each control that a label on the way presses. The browser stops many clicks before the end, but where
   * depends on what they meet, and it is not the same in all browsers. So nothing here tries to tell.
   */
  export function reach(el: Element): Reach {
    const out: Reach = { unseen: false, targets: [], controls: [], buttons: [] }, drawn = new Set<Element>(), been = new Set<Element>(), from = [el]
    for (let start = from.pop(); start; start = from.pop()) for (let at: Element | null = start; at && !been.has(at); at = over(at)) {
      been.add(at)
      if (at instanceof SVGUseElement) drawnBy(at, out, drawn)
      const type = buttonType(at)
      if (type !== null) out.buttons.push(at)
      // Without a form there is nothing to send or to empty.
      if (hrefOf(at) !== null || (type !== null && type !== "button" && formOf(at))) out.targets.push(at)
      if (at instanceof HTMLLabelElement && at.control && !been.has(at.control)) { out.controls.push(at.control); from.push(at.control) }
    }
    return out
  }
  const resolve = (address: string): string => { try { return new URL(address, address ? get.base(document) : location.href).href } catch { return address } }
  /** Where it leads, or sends its form. */
  const addressOf = (target: Element): string => {
    const href = hrefOf(target)
    return resolve(href ?? (buttonType(target) === "reset" ? null : attr(target, "formaction")) ?? attr(formOf(target)!, "action") ?? "")
  }
  export const describe = (target: Element): string => {
    const type = buttonType(target), called = names(target).all[0], address = type === "reset" ? "" : ` to ${clean(addressOf(target), 200)}`
    return `${type === null ? (attr(target, "download") !== null ? "download link" : "link") : type === "reset" ? "reset button" : "submit button"}${called ? ` "${clean(called, 80).replaceAll('"', "'")}"` : ""}${address}`
  }
  /** `sent`: the form that is sent as it is, because it has no button for that. */
  export const facts = (el: Element, sent?: HTMLFormElement): Facts => still(() => factsOf(el, sent))
  function factsOf(el: Element, sent?: HTMLFormElement): Facts {
    const on = sent ?? pressed(el), { all: labels, images } = sent ? { all: [spoken(sent)].filter(Boolean), images: [] as string[] } : names(on)
    const { targets, controls, buttons } = sent ? { targets: [], controls: [], buttons: [] } : reach(el), does = targets[0]
    const own = on === el ? "" : textOf(el, images)
    if (own && !labels.some((l) => l.includes(own))) labels.push(own)
    // What lies around it says what the click does as much as its own text.
    for (const x of new Set([...targets, ...controls, ...buttons])) if (x !== on) {
      const more = names(x)
      labels.push(...more.all.filter((l) => !labels.includes(l))); images.push(...more.images)
    }
    const link = !!does && hrefOf(does) !== null, button = does && !link ? does : undefined, submits = !!sent || (!!button && buttonType(button) !== "reset")
    const source = button ?? on, type = source instanceof HTMLButtonElement || source instanceof HTMLInputElement ? source.type : (kind(on) ?? get.tag(on))
    const form = sent ?? (button ? formOf(button) : formOf(on) ?? formOf(buttons[0] ?? null))
    const sentTo = submits && button ? addressOf(button) : form ? resolve(attr(form, "action") ?? "") : ""
    const target = submits ? sentTo : link ? addressOf(does) : undefined
    const goes = (submits ? ((button && attr(button, "formtarget")) ?? attr(form!, "target")) : link ? attr(does, "target") : "") ?? (all(document, "base[target]")[0] ? attr(all(document, "base[target]")[0]!, "target")! : "")
    const fields = form ? [...get.fields(form)] : []
    // Rich text belongs to no form, and without a form every loose field may be what is sent.
    const loose = form ? [] : [...all(document, "input,textarea,select")].filter((f) => !((f as HTMLInputElement).form instanceof HTMLFormElement))
    const held = [...[...fields, ...loose].map((f) => `${attr(f, "name")}=${fieldState(f)}`), ...[...all(document, "[contenteditable]:not([contenteditable=false])")].map((e) => get.text(e))]
    const disabled = matches(on, ":disabled") || attr(on, "aria-disabled") === "true"
    const texts = fields.filter((f) => takesText(f)) as HTMLInputElement[]
    const facts = {
      kind: kind(on) ?? get.tag(on), labels, unnamedImage: images.includes("") || (!labels.length && getComputedStyle(on).backgroundImage !== "none"), type,
      ...(target !== undefined && { target }), newTab: !["", "_self", "_parent", "_top"].includes(goes.toLowerCase()), download: targets.some((t) => hrefOf(t) !== null && attr(t, "download") !== null), reaches: targets.map(describe),
      ...(form && { form: {
        submits, method: ((submits && button && attr(button, "formmethod")) || attr(form, "method") || "get").toLowerCase(),
        changed: fields.some((f) => state.touched.has(f) || fieldState(f) !== servedState(f)), filled: texts.some((f) => f.value !== ""),
        search: attr(form, "role") === "search" || texts.some((f) => f.type === "search"), secret: texts.some((f) => secret(f)),
      } }),
      looseChanges: state.looseTouched, row: clean(rowOf(on).text), disabled,
    }
    const text = sent ? "" : clean(textOf(on)) || own, page = form || held.length ? sha256(state.salt + JSON.stringify(held)) : ""
    const deed: Facts["deed"] = { page, target: {
      kind: submits ? "Submit" : link ? "Link" : KINDS[facts.kind] ?? (takesText(on) ? "Field" : "Other"), element: idOf(on),
      text, name: labels.filter((l) => l !== text).join(" / "), href: link ? target ?? "" : "", download: facts.download, context: contextOf(on),
      form: facts.form && form ? { Form: { method: facts.form.method, address: sentTo, changed: facts.form.changed, search: facts.form.search, password: texts.some((f) => f.type === "password") } } : "NoForm",
      unnamed_image: facts.unnamedImage, loose_changes: facts.looseChanges,
    } }
    return { ...facts, deed, token: sha256(state.salt + JSON.stringify([deed, labels, type, target, facts.newTab])) }
  }
  export const touch = (el: Element): void => {
    state.touched.add(el)
    if (!((el as HTMLInputElement).form instanceof HTMLFormElement)) state.looseTouched = true
  }
}
