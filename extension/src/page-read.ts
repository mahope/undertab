/** `read`: the page as short lines of text, with a reference on everything one can act on. */
namespace Page {
  export interface Part {
    title: string
    text: string
    /** Where to go on, if there is more. */
    next?: string
    /** What the earlier part said has changed since, so lines may be missing or repeated. */
    changed?: boolean
  }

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

  const loose = (style: CSSStyleDeclaration) => style.position === "absolute" || style.position === "fixed"
  /** Cuts away everything in it, because it has no size: a closed menu, or text for us alone. */
  function folded(el: Element, style: CSSStyleDeclaration): boolean {
    if ((style.overflowX === "visible" && style.overflowY === "visible") || /^(inline|contents|table-(row|header|footer|column).*)$/.test(style.display) || get.tag(el) === "body" || get.tag(el) === "html") return false
    const at = box(el)
    return (style.overflowX !== "visible" && at.width <= 1) || (style.overflowY !== "visible" && at.height <= 1)
  }
  /** Takes its room but shows nothing: the usual ways to hide text from the eye alone. */
  function unseen(el: Element, style: CSSStyleDeclaration): boolean {
    if (Number(style.opacity) < 0.05 || /^(inset\((50|100)%|(circle|ellipse)\(0(px|%))/.test(style.clipPath)) return true
    if ((style.transform !== "none" || style.scale !== "none") && el instanceof HTMLElement && get.width(el) > 0 && Math.min(box(el).width, box(el).height) < 0.5) return true
    if (!loose(style)) return false
    const at = box(el)
    return folded(el, style) || /^rect\((0px|1px)(,? (0px|1px)){3}\)$/.test(style.clip)
      || (style.position === "absolute" && (at.right + scrollX <= 0 || at.bottom + scrollY <= 0))
  }

  /** `from` is the `next` of the part before. `limit` counts characters. */
  export function read(ask: { ref?: string; selector?: string; from?: string; limit?: number }): Part | Problem {
    forget()
    const only = ask.ref || ask.selector ? find(ask) : null
    if (only && !(only instanceof Element)) return only
    const limit = ask.limit ?? 20_000, [nonce, line = "0", earlier] = (ask.from ?? state.nonce).split(".")
    if (nonce !== state.nonce || !/^\d+$/.test(line)) return STALE
    const skip = Number(line), lines: string[] = [], rows = new WeakMap<Element, Row>()
    let size = 0, full = false as boolean, text = "", prefix = "", depth = 0, inRow = 0

    const flush = () => {
      if (full) return
      const done = text.replace(/\s+/g, " ").replace(/( \|)* *$/, "").trim()
      if (done && done !== "|") {
        if (lines.length >= skip) {
          if (size && size + done.length > limit) { full = true; return }
          size += prefix.length + done.length + 1
        }
        lines.push(prefix + done)
      }
      text = ""; prefix = ""
    }
    const add = (more: string) => {
      // Rows and paragraphs without end are cut, so that every part keeps to its limit.
      if (text.length + more.length > LONGEST_LINE) flush()
      for (let rest = more; rest && !full; rest = rest.slice(LONGEST_LINE)) { text += rest.slice(0, LONGEST_LINE); if (rest.length > LONGEST_LINE) flush() }
    }
    const edge = () => { if (inRow) text += " "; else flush() }

    const show = (el: Element, what: string, label = ""): boolean => {
      const { all: [name = label, ...others] } = names(el)
      // The label is what the outline goes by. If the eye reads something else, say that too.
      const seen = takesText(el) || what === "select" || what === "rich text" ? "" : others[0]
      const differs = seen && !name.includes(seen) && !seen.includes(name) ? ` (also ${quote(seen)})` : ""
      const leaf = !["clickable", "link", "button", "option", "treeitem", "tab", "menuitem"].includes(what) || (textOf(el).length <= LONGEST_NAME && !all(el, ACTIONABLE).length)
      const value = valueOf(el)
      add(` [${refer(el, rows)}] ${what}${name && leaf ? ` ${quote(name)}` : ""}${differs}${value && ` ${value}`}${stateOf(el, what)}${what === "link" ? whereTo(el) : ""} `)
      return leaf
    }

    type Quiet = 0 | 1 | 2
    /** A fold around what is visited, and how it was before. */
    interface Fold { el: Element; quiet: Quiet; fold: Fold | null }
    // `quiet`: 1 leaves out text, because a field already said it. 2 is where a user sees nothing.
    const visit = (node: Node, quiet: Quiet, pointer: boolean, fold: Fold | null = null): void => {
      if (full) return
      if (node instanceof Text) { if (!quiet) add(node.data.replace(/\s+/g, " ")); return }
      if (!(node instanceof Element) || node === modal) return
      const tag = get.tag(node)
      const style = getComputedStyle(node)
      if (style.display === "none") return
      if (tag === "iframe" || tag === "frame") {
        const at = [...Array(length).keys()].find((i) => window[i] === (node as HTMLIFrameElement).contentWindow)
        if (quiet < 2) { edge(); add(`frame ${at === undefined ? "" : at} ${quote(attr(node, "title") ?? attr(node, "name") ?? "")}`); edge() }
        return
      }
      const seen = style.visibility === "visible"
      let what = seen ? kind(node) : null
      if (unread(tag) && !what) return
      // A fold does not cut away what is placed by something outside it.
      while (fold && loose(style) && node instanceof HTMLElement && !(get.positioned(node) && within(get.positioned(node)!, fold.el))) ({ quiet, fold } = fold)
      if (unseen(node, style)) { quiet = 2; if (fold) fold = { el: fold.el, quiet, fold: null } }
      else if (!loose(style) && folded(node, style)) { fold = { el: node, quiet, fold }; quiet = 2 }
      // A styled checkbox is often an unseen one under a picture of it. Anything else unseen is left out.
      if (quiet === 2 && what && !(node instanceof HTMLInputElement || node instanceof HTMLSelectElement)) what = null
      // In a fold that picture has to be a label outside it.
      if (fold && what && ![...((node as HTMLInputElement).labels ?? [])].some((l) => !within(l, fold!.el))) what = null
      const pointing = style.cursor === "pointer"
      if (!what && seen && quiet < 2 && pointing && !pointer) {
        const control = node instanceof HTMLLabelElement ? node.control : null
        if (!control) what = node instanceof HTMLLabelElement ? null : "clickable"
        else if (control instanceof HTMLInputElement && getComputedStyle(control).display === "none") { add(` [${refer(control, rows)}] ${kind(control)} ${quote(names(control).all[0] ?? "")}${stateOf(control, "")} `); return }
      }
      const block = !/^(inline|contents|ruby|table-cell)/.test(style.display)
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
      if (tag === "dialog" || role === "dialog" || role === "alertdialog") { flush(); add(`dialog ${quote(names(node).all[0]?.slice(0, 80) ?? "")}`); flush() }
      if (list) depth++
      if (row) inRow++
      const closed = node instanceof HTMLDetailsElement && !node.open
      if (style.contentVisibility !== "hidden") {
        const field = node instanceof HTMLLabelElement ? node.control : null
        if (field && !quiet && getComputedStyle(field).display !== "none") quiet = 1
        const mute = quiet > 0 || !seen || style.fontSize === "0px"
        for (const child of children(node)) {
          if (closed && !(child instanceof Element && get.tag(child) === "summary")) continue
          visit(child, mute && child instanceof Text ? 2 : quiet, pointing, fold)
          if (full) break
        }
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
      const front = [...all(document, "dialog:modal,[aria-modal=true]")].filter((d) => d.checkVisibility({ visibilityProperty: true, opacityProperty: true })).at(-1)
      if (front) { visit(front, 0, false); flush(); modal = front; add("behind the dialog:"); flush() }
      const body = all(document, "body,frameset")[0]
      if (body) visit(body, 0, false)
      flush()
    }
    const shown = lines.slice(skip)
    const unref = (upTo: number) => hash(lines.slice(0, upTo).join("\n").replaceAll(/\[\w+-\d+\]/g, ""))
    return {
      title: clean(get.title(document)), text: shown.join("\n"),
      ...(full && { next: `${state.nonce}.${lines.length}.${unref(lines.length)}` }),
      ...(earlier !== undefined && earlier !== unref(skip) && { changed: true }),
    }
  }
}
