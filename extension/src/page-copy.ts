/** `script`: the page as it stands, for an agent's code to work on somewhere else. */
namespace Page {
  /** An element: its name, namespace, attributes, what is in it, and what is in its shadow root. Or a text. */
  export type Copied = string | [tag: string, space: string, attributes: [string, string][], inside: Copied[], shadow?: Copied[]]

  const MOST = 10_000_000
  /** Programs and rules, which do nothing there. What is in them is not a text of the page either. */
  const LEFT_OUT = new Set(["script", "style", "noscript", "template", "link", "base"])
  /** Where these lead is told by `read`, and only for those that are open to the agent. */
  const HOLDS_ANOTHER = new Set(["iframe", "frame", "object", "embed"])
  const attributes = Object.getOwnPropertyDescriptor(Element.prototype, "attributes")!.get!
  const space = Object.getOwnPropertyDescriptor(Element.prototype, "namespaceURI")!.get!

  interface Hidden { values: string[]; near: Set<Element> }
  /** One way to write a text, whether it stood in JSON, in an address or with spaces in between. */
  const plain = (text: string): string => text.replace(/\\u([0-9a-f]{4})/gi, (_, n: string) => String.fromCharCode(parseInt(n, 16)))
    .replace(/(%[0-9a-f]{2})+/gi, (coded) => { try { return decodeURIComponent(coded) } catch { return coded } }).replace(/\\[nrt]|[\s\\+-]/g, "")
  /**
   * What the secret fields hold, and the elements that stand for such a field. A page can repeat what a field holds in
   * any attribute of any element, so it is looked for by what it says.
   */
  function hidden(): Hidden {
    const values = new Set<string>(), near = new Set<Element>(), boxes = new Map<Node, string>()
    const add = (text: string | null) => { const t = plain(text ?? ""); if (t) values.add(t) }
    for (const el of every("*")) {
      const field = takesText(el), list = el instanceof HTMLSelectElement, editor = editingHost(el) === el
      if (!(field || list || editor ? secret(el) : /^password$/i.test(attr(el, "type") ?? ""))) continue
      if (field && el.maxLength === 1) {
        // A form may hold a code and the same code again.
        const root = rootOf(el), groups = [el.form, root instanceof ShadowRoot ? root : null, up(up(el) ?? el)]
        for (const group of new Set(groups)) if (group) boxes.set(group, (boxes.get(group) ?? "") + el.value)
      } else if (field) { add(el.value); add(el.defaultValue) }
      // A list always has a choice, and it is a common word or a small number. Only the elements around it are cleared.
      else if (!list) add(editor ? get.text(el) : attr(el, "value"))
      near.add(el)
      for (let at = up(el); at; at = up(at)) if (get.tag(at).includes("-") || shadow(at)) near.add(at)
    }
    for (const digits of boxes.values()) if (digits.length > 3) add(digits)
    return { values: [...values], near }
  }
  /** Whether a text gives away what a secret field holds. A short value is in many texts by chance, so then it must be all of it. */
  const repeats = (text: string, values: string[]): boolean => {
    if (!values.length || !text) return false
    const said = plain(text)
    return values.some((v) => (v.length > 3 ? said.includes(v) : said === v))
  }

  /** The attributes, with what is in a field now in place of what the page was written with. */
  function told(el: Element, tag: string, { values, near }: Hidden): [string, string][] {
    const out = new Map<string, string>(), close = near.has(el)
    for (const { name, value } of attributes.call(el) as NamedNodeMap) if (!/^on/i.test(name) && !(close && /^(value$|data-)/i.test(name))) out.set(name, value)
    const put = (name: string, on: boolean) => { if (on) out.set(name, ""); else out.delete(name) }
    if (HOLDS_ANOTHER.has(tag)) for (const name of ["src", "srcdoc", "data", "name"]) out.delete(name)
    if (el instanceof HTMLInputElement) {
      if (el.type === "checkbox" || el.type === "radio") put("checked", el.checked)
      else if (secret(el) || el.type === "hidden") out.delete("value")
      else out.set("value", el.type === "file" ? "" : el.value)
    } else if (el instanceof HTMLOptionElement) {
      const list = Element.prototype.closest.call(el, "select")
      // Every choice of a secret list is told, and never which one is made.
      if (list && secret(list)) return [...out].filter(([name]) => /^(value|label)$/i.test(name))
      put("selected", el.selected)
    }
    // Last, so that nothing comes in after it. Short values are left in what the page finds its elements by.
    return [...out].filter(([name, value]) => !repeats(value, /^(id|class|name|type|for|role)$/i.test(name) ? values.filter((v) => v.length > 7) : values))
  }

  /** As text, since the browser carries no more than so many levels of anything else. Undefined if it is too much. */
  export const copy = (): { title: string; address: string; page: string } | undefined => still(copied)
  function copied(): { title: string; address: string; page: string } | undefined {
    let size = 0
    const secrets = hidden()
    const nodes = (parent: Node): Copied[] => {
      const out: Copied[] = []
      for (let node = get.first(parent); node && size <= MOST; node = get.next(node)) {
        if (node instanceof Text) { size += node.data.length; out.push(node.data) } else if (node instanceof Element) {
          const tag = get.tag(node)
          // Rules of the page's own would hold for the code, and could send the room elsewhere.
          if (LEFT_OUT.has(tag) || (tag === "meta" && attr(node, "http-equiv") !== null)) continue
          const attrs = told(node, tag, secrets), closed = (node instanceof HTMLTextAreaElement || editingHost(node) === node) && secret(node)
          const inside = closed ? null : shadow(node)
          for (const [name, value] of attrs) size += name.length + value.length
          size += 20
          const within = closed ? [] : node instanceof HTMLTextAreaElement ? (repeats(node.value, secrets.values) ? [] : [node.value]) : nodes(node)
          if (node instanceof HTMLTextAreaElement) size += node.value.length
          const one: Copied = [tag, space.call(node) as string, attrs, within]
          if (inside) one.push(nodes(inside))
          out.push(one)
        }
      }
      return out
    }
    const page = nodes(document)
    return size > MOST ? undefined : { title: get.title(document), address: get.base(document), page: JSON.stringify(page) }
  }
}
