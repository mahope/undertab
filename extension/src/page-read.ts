/** `read`: the page as short lines of text, with a reference on everything one can act on. */
namespace Page {
  export interface Part {
    title: string
    text: string
    /** Where to go on, if there is more. */
    next?: string
    /** What the earlier part said has changed since, so lines may be missing or repeated. */
    changed?: boolean
    /** It took too long, so what comes after the last line was not looked at. */
    unfinished?: true
    /** The number of this look, for `since` in a later one. Only when all of the page was looked through. */
    look?: number
    /** With `since`, in place of `text`: the lines that are new or different, some of those that are gone, and how many more there are. */
    news?: { now: string; gone: string[]; more: number }
  }

  /** Text in one line that is told without being asked for. What one can act on is always told. */
  const SHORT_TEXT = 500
  /** Characters of a page that are looked through for what is new, and what is told of the lines that are gone. */
  const LOOKED = 200_000, GONE = 10, GONE_LENGTH = 80
  /** Milliseconds after which a page is not gone through any further. Whoever asked gives up after eight seconds. */
  const READ_MS = 5000
  const LONGEST_LINE = 1000, LONGEST_VALUE = 500, LONGEST_NAME = 150, OPTIONS = 20
  const quote = (text: string, limit = LONGEST_NAME) => `"${clean(text, limit).replaceAll('"', "'")}"`
  const long = (text: string) => quote(text, LONGEST_VALUE) + (text.length > LONGEST_VALUE ? ` (${text.length} characters)` : "")

  function valueOf(el: Element): string {
    if (el instanceof HTMLSelectElement) return secret(el) ? "= (hidden)" : `= ${quote([...el.selectedOptions].map((o) => o.label).join(", "))}`
    const rich = editingHost(el) === el
    const text = rich ? textOf(el, [], LONGEST_VALUE * 4) : takesText(el) ? el.value : el instanceof HTMLInputElement && el.type === "range" ? el.value : (attr(el, "aria-valuetext") ?? attr(el, "aria-valuenow"))
    if (text === null || (!text && !rich && !takesText(el))) return ""
    if (text && (rich || takesText(el)) && secret(el)) return "= (hidden)"
    return `= ${long(text)}`
  }

  function stateOf(el: Element, what: string): string {
    const is = (name: string) => attr(el, `aria-${name}`), out: string[] = []
    if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) out.push(el.indeterminate ? "partly checked" : el.checked ? "checked" : "not checked")
    else if (is("checked")) out.push(is("checked") === "true" ? "checked" : is("checked") === "mixed" ? "partly checked" : "not checked")
    const open = what === "summary" ? (up(el) instanceof HTMLDetailsElement ? String((up(el) as HTMLDetailsElement).open) : null) : is("expanded")
    if (open) out.push(open === "true" ? "open" : "closed")
    if (is("selected") === "true") out.push("selected")
    if (is("pressed")) out.push(is("pressed") === "true" ? "pressed" : "not pressed")
    if (is("current") && is("current") !== "false") out.push("current")
    if (matches(el, ":disabled") || is("disabled") === "true") out.push("disabled")
    if (matches(el, ":read-only") && takesText(el) && !matches(el, ":disabled")) out.push("read only")
    if (matches(el, ":required") || is("required") === "true") out.push("required")
    if (is("invalid") === "true") out.push("invalid")
    if (what === "select") {
      const options = [...(el as HTMLSelectElement).options].map((o) => clean(o.label, 60))
      out.push(`options: ${options.slice(0, OPTIONS).join(", ")}${options.length > OPTIONS ? `, and ${options.length - OPTIONS} more` : ""}`)
    }
    return out.length ? ` (${out.join("; ")})` : ""
  }

  function whereTo(el: Element): string {
    const href = hrefOf(el)
    if (!href || href.startsWith("#") || /^javascript:/i.test(href)) return ""
    try {
      const url = new URL(href, get.base(document))
      return ` -> ${clean(url.origin === location.origin ? url.pathname + url.search : url.href, 80)}`
    } catch { return "" }
  }

  // Asking the browser for a style is most of what a read costs, so each is asked for once.
  const loose = (position: string) => position === "absolute" || position === "fixed"
  /** Cuts away everything in it, because it has no size: a closed menu, or text for us alone. */
  function folded(el: Element, style: CSSStyleDeclaration): boolean {
    const { overflowX, overflowY } = style
    if ((overflowX === "visible" && overflowY === "visible") || /^(inline|contents|table-(row|header|footer|column).*)$/.test(style.display) || get.tag(el) === "body" || get.tag(el) === "html") return false
    const at = box(el)
    return (overflowX !== "visible" && at.width <= 1) || (overflowY !== "visible" && at.height <= 1)
  }
  /** Takes its room but shows nothing: the usual ways to hide text from the eye alone. */
  function unseen(el: Element, style: CSSStyleDeclaration, position: string): boolean {
    const { opacity, clipPath, transform, scale } = style
    if ((opacity !== "1" && Number(opacity) < FAINT && !fadesIn(el)) || (clipPath !== "none" && /^(inset\((50|100)%|(circle|ellipse)\(0(px|%))/.test(clipPath))) return true
    if ((transform !== "none" || scale !== "none") && el instanceof HTMLElement && get.width(el) > 0 && Math.min(box(el).width, box(el).height) < 0.5) return true
    if (!loose(position)) return false
    const at = box(el)
    return folded(el, style) || /^rect\((0px|1px)(,? (0px|1px)){3}\)$/.test(style.clip)
      || (position === "absolute" && (at.right + scrollX <= 0 || at.bottom + scrollY <= 0))
  }

  // ---- Rows that are as they were
  //
  // Most of a long table is the same after a click, and to go through all of it again is most of what the answer costs.
  // So a row that nothing has happened to is told as it was the last time, but only in what is new after an action: a
  // `read` goes through everything. Whatever may change how rows look, and not only what is in one of them, drops them all.
  // A row is not kept if something in it can change without a word: what is in a component, or a name that stands elsewhere.

  /** What a row came to. `links`: the name of each, where it leads, and whether that was told, which depends on the links before it. */
  interface Kept { text: string; whole: string; told: number; unsaid: number; pointer: boolean; links: [string, string, boolean][] }
  let kept = new WeakMap<Element, Kept>(), keptIn = "", focused: Element | null = null
  const dropAll = () => { kept = new WeakMap(); listener.disconnect(); listening = false }
  const dropAround = (node: Node | null) => { for (let at = node; at; at = get.parent(at)) if (at instanceof Element) kept.delete(at) }
  const STYLES = "style,link,head", ROWS = "tr,[role=row]", UNSURE = "[aria-labelledby],:not(:defined)"
  /** How many rules there are, and whether they are in use. Of a sheet from another site only that it is there. */
  const rules = (sheet: CSSStyleSheet) => { try { return sheet.disabled ? "-" : sheet.cssRules.length } catch { return "?" } }
  const styles = (node: Node | null) => node instanceof Element && (matches(node, STYLES) || all(node, STYLES).length > 0)
  const heard = (records: MutationRecord[]) => {
    for (const { type, target, addedNodes, removedNodes } of records) {
      const on = target instanceof Element ? target : up(target)
      if (type === "attributes" || (on && matches(on, STYLES)) || [...addedNodes, ...removedNodes].some(styles)) return dropAll()
      dropAround(target)
      // A row can be taken out, written anew and put back.
      for (const node of addedNodes) if (node instanceof Element) { kept.delete(node); for (const row of all(node, ROWS)) kept.delete(row) }
    }
  }
  const listener = new MutationObserver(heard)
  let listening = false
  /** What can change the look of a row without a word to who listens. */
  const surroundings = () => [state.nonce, location.href, innerWidth, innerHeight, [...document.styleSheets, ...document.adoptedStyleSheets].map(rules).join(),
    [...all(document, "input:checked,option:checked")].map(idOf).join()].join(" ")
  function heedRows(): void {
    if (listening) heard(listener.takeRecords())
    const now = surroundings(), active = activeElement()
    if (now !== keptIn) kept = new WeakMap()
    // While something moves or fades its look is another the next time, and nobody is told when it ends.
    keptIn = movingIn(document).length ? "" : now
    if (active !== focused) { dropAround(active); dropAround(focused); focused = active }
    if (!listening) { kept = new WeakMap(); listener.observe(document, { subtree: true, childList: true, characterData: true, attributes: true }); listening = true }
  }

  /**
   * `from` is the `next` of the part before. `limit` counts characters. Without `full` long texts are cut and most links
   * do not say where they lead. `find`: only lines with this text, whole, and the heading each one stands under. `since`:
   * the number of an earlier look, to be told only what is new if that is shorter. `silent`: only looks.
   */
  export function read(ask: { ref?: string; selector?: string; from?: string; limit?: number; find?: string; full?: boolean; since?: number; silent?: boolean; within?: number }): Part | Problem {
    forget()
    for (const root of inner.roots) if (!root.isConnected) inner.roots.delete(root)
    const only = ask.ref || ask.selector ? find(ask) : null
    if (only && !(only instanceof Element)) return only
    const limit = ask.limit ?? 20_000, [nonce, line = "0", earlier] = (ask.from ?? state.nonce).split(".")
    if (nonce !== state.nonce || !/^\d+$/.test(line)) return STALE
    const skip = Number(line), before = lookedAt(ask.since), wanted = clean(ask.find).toLowerCase(), rows = new WeakMap<Element, Row>()
    // One element is asked for to see all of it.
    const allOfIt = !!ask.full || !!only
    /** What is told, and the page in its short form, to be compared with later. */
    const lines: string[] = [], short: string[] = []
    let size = 0, looked = 0, full = false as boolean, text = "", whole = "", prefix = "", depth = 0, inRow = 0, told = 0, unsaid = 0, heading = ""
    /** Links by name, and where the first one with that name leads. */
    const named = new Map<string, string>()
    /** The row that is gone through now, if it can be kept. */
    let keeping: { plain: boolean; links: Kept["links"] } | null = null
    const until = performance.now() + (ask.within ?? READ_MS)
    let late = false as boolean
    heedRows()

    const tell = (line: string) => {
      if (full) return
      if (lines.length >= skip) {
        if (size && size + line.length > limit) { full = true; return }
        size += line.length + 1
      }
      lines.push(line)
    }
    /** Whether there is a reason to go on. */
    const enough = () => late || (before || ask.silent ? looked > LOOKED : full)
    const tidy = (line: string) => line.replace(/\s+/g, " ").replace(/( \|)* *$/, "").trim()
    const flush = () => {
      if (enough()) return
      const brief = tidy(text), all = unsaid || whole !== text ? tidy(whole) : brief
      if (brief && brief !== "|") {
        const line = prefix + brief + (unsaid ? ` …(${unsaid} more characters)` : "")
        short.push(line)
        looked += line.length + 1
        if (before || ask.silent) { /* Compared when all of it is there. */ }
        else if (!allOfIt && !wanted) tell(line)
        else if (!wanted || all.toLowerCase().includes(wanted)) {
          if (heading && !prefix.startsWith("#")) tell(heading)
          heading = ""
          // Rows and paragraphs without end are cut, so that every part keeps to its limit.
          for (let at = 0; at < all.length; at += LONGEST_LINE) tell((at ? "" : prefix) + all.slice(at, at + LONGEST_LINE))
        } else if (prefix.startsWith("#")) heading = line
      }
      text = ""; whole = ""; prefix = ""; told = 0; unsaid = 0
    }
    /** What we say of the page, and in `more` what only the long form has. */
    const add = (what: string, more = "") => {
      if (text.length + what.length > LONGEST_LINE) flush()
      text += what; whole += what + more
    }
    /** A text of the page. In the short form the rest of a long one is only counted. */
    const say = (what: string) => {
      const room = Math.max(0, SHORT_TEXT - told)
      if (what.length <= room && text.length + what.length > LONGEST_LINE) flush()
      told += what.length
      text += what.slice(0, room); whole += what
      unsaid += Math.max(0, what.length - room)
    }
    const edge = () => { if (inRow) add(" "); else flush() }

    const show = (el: Element, what: string, label = ""): boolean => {
      const called = names(el), { all: [name = label, ...others] } = called
      // The label is what the outline goes by. If the eye reads something else, say that too.
      const seen = takesText(el) || what === "select" || what === "rich text" ? "" : others[0]
      const differs = seen && !name.includes(seen) && !seen.includes(name) ? ` (also ${quote(seen)})` : ""
      const leaf = !["clickable", "link", "button", "option", "treeitem", "tab", "menuitem"].includes(what) || ((called.text || textOf(el)).length <= LONGEST_NAME && !all(el, ACTIONABLE).length)
      const value = valueOf(el), to = what === "link" ? whereTo(el) : ""
      // Where a link leads is told when it is needed: without a name, or when another link with the same one leads elsewhere.
      const first = named.get(name), needed = !name || (first !== undefined && first !== to)
      if (to && first === undefined) named.set(name, to)
      if (keeping) { if (what === "link") keeping.links.push([name, to, needed]); else if (what !== "button" && what !== "clickable") keeping.plain = false }
      add(` [${refer(el, rows, called)}] ${what}${name && leaf ? ` ${quote(name)}` : ""}${differs}${value && ` ${value}`}${stateOf(el, what)}${needed ? to : ""}`, needed ? "" : to)
      add(" ")
      return leaf
    }

    type Quiet = 0 | 1 | 2
    /** A fold around what is visited, and how it was before. */
    interface Fold { el: Element; quiet: Quiet; fold: Fold | null }
    // `quiet`: 1 leaves out text, because a field already said it. 2 is where a user sees nothing.
    const visit = (node: Node, quiet: Quiet, pointer: boolean, fold: Fold | null = null): void => {
      if (performance.now() > until) late = true
      if (enough()) return
      if (node instanceof Text) { if (!quiet) say(node.data.replace(/\s+/g, " ")); return }
      if (!(node instanceof Element) || node === modal) return
      const tag = get.tag(node)
      const style = getComputedStyle(node), { display } = style
      if (keeping && tag.includes("-")) keeping.plain = false
      if (display === "none") return
      if (tag === "iframe" || tag === "frame") {
        if (keeping) keeping.plain = false
        const at = [...Array(length).keys()].find((i) => window[i] === (node as HTMLIFrameElement).contentWindow)
        if (quiet < 2) { edge(); add(`frame ${at === undefined ? "" : at} ${quote(attr(node, "title") ?? attr(node, "name") ?? "")}`); edge() }
        return
      }
      const seen = style.visibility === "visible"
      let what = seen ? kind(node) : null
      if (unread(tag) && !what) return
      // A fold does not cut away what is placed by something outside it.
      const { position } = style
      while (fold && loose(position) && node instanceof HTMLElement && !(get.positioned(node) && within(get.positioned(node)!, fold.el))) ({ quiet, fold } = fold)
      if (unseen(node, style, position)) { quiet = 2; if (fold) fold = { el: fold.el, quiet, fold: null } }
      else if (!loose(position) && folded(node, style)) { fold = { el: node, quiet, fold }; quiet = 2 }
      // A styled checkbox is often an unseen one under a picture of it. Anything else unseen is left out.
      if (quiet === 2 && what && !(node instanceof HTMLInputElement || node instanceof HTMLSelectElement)) what = null
      // In a fold that picture has to be a label outside it.
      if (fold && what && ![...((node as HTMLInputElement).labels ?? [])].some((l) => !within(l, fold!.el))) what = null
      const pointing = style.cursor === "pointer"
      if (!what && seen && quiet < 2 && pointing && !pointer) {
        const control = node instanceof HTMLLabelElement ? node.control : null
        if (!control) what = node instanceof HTMLLabelElement ? null : "clickable"
        else if (control instanceof HTMLInputElement && getComputedStyle(control).display === "none") { if (keeping) keeping.plain = false; add(` [${refer(control, rows)}] ${kind(control)} ${quote(names(control).all[0] ?? "")}${stateOf(control, "")} `); return }
      }
      const block = !/^(inline|contents|ruby|table-cell)/.test(display)
      if (block) edge()
      if (what && show(node, what)) { if (block) edge(); return }
      if (tag === "img" || tag === "svg" || tag === "video" || tag === "audio") {
        const name = pictureName(node), player = tag === "video" || tag === "audio"
        if (!quiet && seen && (name || player)) add(` ${player ? tag : "image"} ${quote(name)} `)
        // Links in a drawing are links.
        if (tag !== "svg" || !all(node, "a[*|href]").length) { if (block) edge(); return }
      }
      const role = attr(node, "role"), list = tag === "ul" || tag === "ol" || role === "list"
      const row = (tag === "tr" || role === "row") && !all(node, "table,[role=table],[role=grid]").length
      if (/^h[1-6]$/.test(tag) || role === "heading") { edge(); if (!inRow) prefix = `${"#".repeat(tag.length === 2 && tag !== "hr" ? Number(tag[1]) : Math.min(6, Number(attr(node, "aria-level")) || 2))} ` }
      if ((tag === "li" || role === "listitem") && !inRow) { flush(); prefix = `${"  ".repeat(Math.min(4, Math.max(0, depth - 1)))}- ` }
      if (tag === "td" || tag === "th" || role === "cell" || role === "gridcell" || role === "columnheader") { if (inRow && text.trim()) add(" | ") }
      if (seen && quiet < 2 && (tag === "dialog" || role === "dialog" || role === "alertdialog")) { flush(); add(`dialog ${quote(names(node).all[0]?.slice(0, 80) ?? "")}`); flush() }
      if (list) depth++
      const alone = row && !inRow && !quiet && !fold && seen && !text && !prefix && rootOf(node) === document
      if (alone) {
        const was = before && !allOfIt ? kept.get(node) : undefined
        if (was?.pointer === pointing && was.links.every(([name, to, needed]) => { const first = named.get(name); return needed === (!name || (first !== undefined && first !== to)) })) {
          for (const [name, to] of was.links) if (to && !named.has(name)) named.set(name, to)
          ;({ text, whole, told, unsaid } = was)
          flush()
          return
        }
        keeping = { plain: !matches(node, UNSURE) && !all(node, UNSURE).length, links: [] }
      }
      const linesThen = short.length, innerThen = inner.count
      if (row) inRow++
      const closed = node instanceof HTMLDetailsElement && !node.open
      if (style.contentVisibility !== "hidden") {
        const field = node instanceof HTMLLabelElement ? node.control : null
        if (field && !quiet && getComputedStyle(field).display !== "none") quiet = 1
        let mute = quiet > 0 || !seen, sized = mute
        for (const child of children(node)) {
          if (closed && !(child instanceof Element && opens(child))) continue
          const words = child instanceof Text
          if (words && !sized) { sized = true; mute = style.fontSize === "0px" }
          visit(child, mute && words ? 2 : quiet, pointing, fold)
          if (enough()) break
        }
      }
      if (alone && keeping) {
        if (keeping.plain && short.length === linesThen && inner.count === innerThen && !enough()) kept.set(node, { text, whole, told, unsaid, pointer: pointing, links: keeping.links })
        else kept.delete(node)
        keeping = null
      }
      if (row) { inRow--; if (!inRow) flush() }
      if (list) depth--
      if (block) edge()
    }

    let modal: Element | null = null
    if (only) {
      if (only instanceof HTMLSelectElement) { show(only, "select"); flush(); for (const o of only.options) { add(o.label); flush() } }
      else { visit(only, 0, false); flush() }
    } else {
      // A modal dialog is what a user has to deal with first.
      const front = [...all(document, "dialog:modal,[aria-modal=true]")].filter(shows).at(-1)
      if (front) { visit(front, 0, false); flush(); modal = front; add("behind the dialog:"); flush() }
      const body = all(document, "body,frameset")[0]
      if (body) visit(body, 0, false)
      flush()
    }
    const title = clean(get.title(document)), over = looked <= LOOKED && !late && !only && !skip, stopped = late && { unfinished: true as const }
    const look = over && (!full || before || ask.silent) ? { look: remember(short) } : {}
    if (ask.silent) return { title, text: "", ...look, ...stopped }
    if (before) {
      // What was not looked at is not gone.
      const { now, gone } = over ? difference(before, short) : { now: late ? difference(before, short).now : [], gone: [] }
      let room = limit
      const some = now.filter((l) => (room -= l.length + 1) >= 0), cut = gone.slice(0, GONE).map((l) => (l.length > GONE_LENGTH ? `${l.slice(0, GONE_LENGTH)}…` : l))
      const news = { now: some.join("\n"), gone: cut, more: now.length - some.length + gone.length - cut.length }, whole = short.join("\n")
      return news.now.length + cut.join("").length < whole.length || whole.length > limit ? { title, text: "", news, ...look, ...stopped } : { title, text: whole, ...look, ...stopped }
    }
    const unref = (upTo: number) => hash(lines.slice(0, upTo).join("\n").replaceAll(/\[\w+-\d+\]/g, ""))
    return {
      title, text: lines.slice(skip).join("\n"), ...look, ...stopped,
      ...(full && { next: `${state.nonce}.${lines.length}.${unref(lines.length)}` }),
      ...(earlier !== undefined && !(late && lines.length < skip) && earlier !== unref(skip) && { changed: true }),
    }
  }
}
