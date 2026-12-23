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
  export interface Problem { code: string; problem: string }
  export const no = (code: string, problem: string): Problem => ({ code, problem })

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
  /** Where an event goes next. What a shadow root shows in a slot passes through that slot. */
  export const over = (node: Node): Element | null => {
    const parent = up(node), inside = parent && get.parent(node) === parent ? shadow(parent) : null
    return (inside && ([...all(inside, "slot")] as HTMLSlotElement[]).find((s) => s.assignedNodes().includes(node as Element))) || parent
  }
  export const within = (inner: Node, outer: Element): boolean => {
    for (let at: Node | null = inner; at; at = over(at)) if (at === outer) return true
    return false
  }
  /** A link's address as written. Links in a drawing have an older way to write it, and can be animated. */
  export const hrefOf = (el: Element): string | null => {
    if (el instanceof SVGAElement) return el.href.animVal || (attr(el, "href") ?? Element.prototype.getAttributeNS.call(el, "http://www.w3.org/1999/xlink", "href"))
    // An `a` in a formula is no link, and must not pass for the one around it.
    return el instanceof HTMLAnchorElement || el instanceof HTMLAreaElement ? attr(el, "href") : null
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
    readonly nonce: string
    /** Goes into every digest and nowhere else, so that nobody can find a short code by trying them all. */
    readonly salt: string
    readonly ids: WeakMap<Element, string>
    readonly refs: Map<string, { el: WeakRef<Element>; print: string }>
    readonly known: WeakMap<Element, string>
    /** Fields that changed since we came, and fields that have held a password. */
    readonly touched: WeakSet<Element>
    readonly secret: WeakSet<Element>
    count: number
    looseTouched: boolean
  }
  const random = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (n) => "abcdefghjkmnpqrstuvwxyz23456789"[n % 31]).join("")
  export const state: State = (Page as { state?: State }).state
    ?? { nonce: random(), salt: crypto.getRandomValues(new Uint32Array(8)).join(), ids: new WeakMap(), refs: new Map(), known: new WeakMap(), touched: new WeakSet(), secret: new WeakSet(), count: 0, looseTouched: false }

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
    if (tag === "button" || tag === "select" || tag === "summary" || tag === "canvas") return tag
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
  export function textOf(el: Element, images: string[] = [], limit = 400): string {
    let out = ""
    const walk = (node: Node, shown: boolean): void => {
      if (out.length > limit) return
      if (node instanceof Text) { if (shown) out += node.data; return }
      if (!(node instanceof Element)) return
      const tag = get.tag(node)
      if (unread(tag)) return
      const style = getComputedStyle(node)
      if (style.display === "none" || style.contentVisibility === "hidden") return
      const visible = style.visibility === "visible" && style.opacity !== "0" && style.fontSize !== "0px"
      if (tag === "img" || tag === "svg" || tag === "canvas" || (node instanceof HTMLInputElement && node.type === "image")) {
        const name = pictureName(node)
        images.push(name)
        if (visible) out += ` ${name} `
        return
      }
      const apart = !style.display.startsWith("inline") || (node !== el && kind(node) !== null)
      if (apart) out += " "
      if (visible) out += drawn(node, "::before")
      for (const child of children(node)) walk(child, visible)
      if (visible) out += drawn(node, "::after")
      if (apart) out += " "
    }
    walk(el, true)
    return clean(out, limit)
  }
  /** Children as the page is drawn: a shadow root instead of the element's own, and what a slot shows. */
  export function* children(node: Node): Generator<Node> {
    if (node instanceof HTMLSlotElement) {
      const assigned = node.assignedNodes({ flatten: true })
      if (assigned.length) { yield* assigned; return }
    }
    const inside = node instanceof Element ? shadow(node) : null
    for (let at = get.first(inside ?? node); at; at = get.next(at)) yield at
  }

  const spoken = (el: Element): string => {
    const ids = attr(el, "aria-labelledby")?.trim()
    const parts = ids ? ids.split(/\s+/).map((id) => byId(rootOf(el), id)).filter((x) => x !== null).map((x) => attr(x, "aria-label") || textOf(x) || clean(get.text(x))) : []
    return clean(parts.join(" ")) || clean(attr(el, "aria-label"))
  }
  const labelled = (el: Element): string => {
    if (el instanceof HTMLFormElement || !("labels" in el)) return ""
    // `el.labels` walks the whole document for every element: seven seconds on a page with 9,000 buttons.
    const id = attr(el, "id"), found: Element[] = []
    for (let at = up(el); at; at = up(at)) if (at instanceof HTMLLabelElement) { if (at.control === (el as Element)) found.push(at); break }
    if (id && rootOf(el) === document) {
      for (const l of Document.prototype.getElementsByTagName.call(document, "label")) if (attr(l, "for") === id && !found.includes(l)) found.push(l)
    } else if (id) found.push(...[...((el as HTMLInputElement).labels ?? [])].filter((l) => !found.includes(l)))
    return clean(found.map((l) => textOf(l)).join(" "))
  }
  /** Every name it goes by, the one to show first. A page can give a button one text and another label. */
  export function names(el: Element): { all: string[]; images: string[] } {
    const images: string[] = [], button = el instanceof HTMLInputElement && BUTTON_TYPES.has(el.type)
    const value = button ? (el.type === "image" ? "" : clean(el.value) || (el.type === "submit" ? "Submit" : el.type === "reset" ? "Reset" : "")) : ""
    const field = takesText(el) || el instanceof HTMLSelectElement || editingHost(el) === el
    const found = [spoken(el), labelled(el), value, field ? "" : textOf(el, images), clean(attr(el, "alt")), clean(attr(el, "title")), clean(attr(el, "placeholder")), clean(attr(el, "aria-placeholder"))]
    const shown = found.filter((x, i) => x && found.indexOf(x) === i)
    if (!shown.length && (field || el instanceof HTMLInputElement)) shown.push(...[clean(attr(el, "name"))].filter(Boolean))
    return { all: shown, images }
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
    const around = el.form ?? up(up(el) ?? el)
    return !!around && all(around, "input[maxlength='1']").length >= 4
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
      const text = clean(get.text(at), Infinity)
      let own = 0
      for (const x of all(at, ACTIONABLE)) own += clean(get.text(x), Infinity).length
      // Only buttons: a cell or a toolbar. The row that says which one it is lies further out.
      const row = text.replace(/ /g, "").length > own ? { text: clean(text, 1000), print: hash(text) } : { text: "", print: "" }
      seen?.set(at, row)
      if (row.text) return row
    }
    return { text: "", print: "" }
  }
  /** Everything that makes it this element and not another. If one part changes, the reference is dead. */
  const print = (el: Element, seen?: WeakMap<Element, Row>): string => {
    const button = el as HTMLButtonElement
    return JSON.stringify([kind(el), names(el), attr(el, "type"), hrefOf(el), attr(el, "formaction"), button.form instanceof HTMLFormElement ? attr(button.form, "action") : null, rowOf(el, seen).print])
  }
  export function refer(el: Element, seen?: WeakMap<Element, Row>): string {
    const now = print(el, seen), old = state.known.get(el)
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

  export function find(ask: { ref?: string; selector?: string }): Element | Problem {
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
    try { return search(document) ?? no("not_found", "element not found") } catch { return no("malformed", "the selector cannot be read") }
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
  }
  const KINDS: Record<string, Target["kind"]> = {
    button: "Button", link: "Link", checkbox: "Toggle", radio: "Toggle", switch: "Toggle", menuitemcheckbox: "Toggle", menuitemradio: "Toggle", tab: "Tab", summary: "Summary",
    textbox: "Field", searchbox: "Field", select: "Field", combobox: "Field", slider: "Field", spinbutton: "Field", file: "Field", "rich text": "Field",
  }
  /** Stays with the element for as long as the document lives, whatever happens to its text. */
  const idOf = (el: Element): string => {
    if (!state.ids.has(el)) state.ids.set(el, `${state.nonce}/${++state.count}`)
    return state.ids.get(el)!
  }
  /** Text of the dialog it is in. "Yes" means nothing without it. */
  const contextOf = (el: Element): string => {
    for (let at = up(el); at; at = up(at)) if (matches(at, "dialog,[role=dialog],[role=alertdialog],[aria-modal=true]")) return textOf(at, [], 1000)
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
    /** One click could set off two things, and `target` is only one of them. Such a click is refused. */
    double: boolean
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
  const formOf = (el: Element | null): HTMLFormElement | null => { const form = (el as HTMLButtonElement | null)?.form; return form instanceof HTMLFormElement ? form : null }
  export interface Effect {
    /** The link that is followed or the button that submits, which may lie around what was pressed. */
    does: Element | null
    /** The control behind a label around it. */
    control: Element | null
    /** The nearest real button. */
    button: Element | null
    /** A submit button around a label, which a click on the label can press as well. */
    also: Element | null
  }
  /** Clicks on these in a `summary` do not open it, but rise on. More than Chromium's own list, to be safe. */
  const OWN_CLICK = "button,input,select,textarea,label,details,iframe,embed,object,audio,video,img[usemap],[tabindex]"
  /** Whether a `summary` opens its `details` and so takes a click on `el`. Any other `summary` is only text. */
  function opens(summary: Element, el: Element): boolean {
    const details = get.parent(summary)
    if (!(details instanceof HTMLDetailsElement)) return false
    for (let first = get.first(details); first !== summary; first = get.next(first!)) if (first instanceof Element && get.tag(first) === "summary") return false
    // What a slot shows in it, or lies in a shadow root in it, may rise on. So it counts as if it did.
    for (let at: Element | null = el; at !== summary; at = up(at)) if (!at || get.parent(at) instanceof ShadowRoot || matches(at, OWN_CLICK) || get.tag(at).includes("-")) return false
    return true
  }
  /**
   * What the browser itself does with a click here. The click rises until something takes it, so a page
   * can put another "button" inside the link or the submit button. The rules are Chromium's, tried out:
   * a link around a plain button is followed, one around a checkbox is not. Where they differ between a
   * page's click and a user's, or are not known, the click is taken to rise on.
   */
  export function effect(el: Element): Effect {
    const out: Effect = { does: null, control: null, button: null, also: null }, labels = new Set<Element>()
    let taken = false, off: Element | null = null, from = el
    for (let at: Element | null = el, next: Element | null; at; at = next) {
      next = over(at)
      const button = at instanceof HTMLButtonElement || (at instanceof HTMLInputElement && BUTTON_TYPES.has(at.type)) ? at : null
      const tag = get.tag(at), type = button?.type ?? (at instanceof HTMLInputElement ? at.type : tag)
      out.button ??= button
      if (hrefOf(at) !== null) return { ...out, does: at }
      if (button && formOf(button)) {
        const submits = type === "submit" || type === "image"
        // The browser passes over one that is turned off, but the page can turn it on again.
        if (submits && matches(button, ":disabled")) off ??= button
        else if (submits) return { ...out, does: button }
        else if (type === "reset" && !matches(button, ":disabled")) break
      }
      if (type === "checkbox" || type === "radio" || (tag === "summary" && opens(at, from))) break
      // A label presses its control, and that click rises from there. Not if a control inside it was hit.
      if (at instanceof HTMLLabelElement && at.control && !taken && !labels.has(at)) {
        labels.add(at)
        out.control ??= at.control
        // Vivaldi presses this one too, Chrome does not.
        for (let x = next; x && !out.also; x = over(x)) if (x instanceof HTMLButtonElement && x.type === "submit" && formOf(x)) out.also = x
        next = from = at.control
      } else taken ||= !!button || at instanceof HTMLInputElement || tag === "select" || tag === "textarea"
    }
    return { ...out, does: off ?? out.also }
  }
  export function facts(el: Element): Facts {
    const on = pressed(el), { all: labels, images } = names(on), { does, control, button, also } = effect(el)
    const own = on === el ? "" : textOf(el, images)
    if (own && !labels.some((l) => l.includes(own))) labels.push(own)
    // What lies around it says what the click does as much as its own text.
    for (const x of new Set([does, control, button, also])) if (x && x !== on) {
      const more = names(x)
      labels.push(...more.all.filter((l) => !labels.includes(l))); images.push(...more.images)
    }
    const link = !!does && hrefOf(does) !== null && !formOf(does), submits = !!does && !link
    const source = submits ? does : on, type = source instanceof HTMLButtonElement || source instanceof HTMLInputElement ? source.type : (kind(on) ?? get.tag(on))
    const form = submits ? formOf(does) : formOf(on) ?? formOf(button)
    const resolve = (address: string) => { try { return new URL(address, address ? get.base(document) : location.href).href } catch { return address } }
    const sentTo = form ? resolve((submits ? attr(does, "formaction") : null) ?? attr(form, "action") ?? "") : ""
    let target: string | undefined
    if (submits) target = sentTo
    else if (link) try { target = new URL(hrefOf(does)!, get.base(document)).href } catch { target = hrefOf(does)! }
    const goes = (submits ? (attr(does, "formtarget") ?? attr(form!, "target")) : link ? attr(does, "target") : "") ?? (all(document, "base[target]")[0] ? attr(all(document, "base[target]")[0]!, "target")! : "")
    const fields = form ? [...get.fields(form)] : []
    // Rich text belongs to no form, and without a form every loose field may be what is sent.
    const loose = form ? [] : [...all(document, "input,textarea,select")].filter((f) => !((f as HTMLInputElement).form instanceof HTMLFormElement))
    const held = [...[...fields, ...loose].map((f) => `${attr(f, "name")}=${fieldState(f)}`), ...[...all(document, "[contenteditable]:not([contenteditable=false])")].map((e) => get.text(e))]
    const disabled = matches(on, ":disabled") || attr(on, "aria-disabled") === "true"
    const texts = fields.filter((f) => takesText(f)) as HTMLInputElement[]
    const facts = {
      kind: kind(on) ?? get.tag(on), labels, unnamedImage: images.includes("") || (!labels.length && getComputedStyle(on).backgroundImage !== "none"), type,
      ...(target !== undefined && { target }), newTab: !["", "_self", "_parent", "_top"].includes(goes.toLowerCase()), download: link && attr(does, "download") !== null, double: !!also && does !== also,
      ...(form && { form: {
        submits, method: ((submits && attr(does, "formmethod")) || attr(form, "method") || "get").toLowerCase(),
        changed: fields.some((f) => state.touched.has(f) || fieldState(f) !== servedState(f)), filled: texts.some((f) => f.value !== ""),
        search: attr(form, "role") === "search" || texts.some((f) => f.type === "search"), secret: texts.some((f) => secret(f)),
      } }),
      looseChanges: state.looseTouched, row: clean(rowOf(on).text), disabled,
    }
    const text = clean(textOf(on)) || own, page = form || held.length ? sha256(state.salt + JSON.stringify(held)) : ""
    const deed: Facts["deed"] = { page, target: {
      kind: submits ? "Submit" : link ? "Link" : KINDS[facts.kind] ?? (takesText(on) ? "Field" : "Other"), element: idOf(on),
      text, name: labels.filter((l) => l !== text).join(" / "), href: link ? target ?? "" : "", download: facts.download, context: contextOf(on),
      form: facts.form && form ? { Form: { method: facts.form.method, address: sentTo, changed: facts.form.changed, search: facts.form.search, password: texts.some((f) => f.type === "password") } } : "NoForm",
    } }
    return { ...facts, deed, token: sha256(state.salt + JSON.stringify([deed, labels, type, target, facts.newTab])) }
  }
  export const touch = (el: Element): void => {
    state.touched.add(el)
    if (!((el as HTMLInputElement).form instanceof HTMLFormElement)) state.looseTouched = true
  }
}
