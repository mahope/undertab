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

  /** The attributes, with what is in a field now in place of what the page was written with. */
  function told(el: Element, tag: string): [string, string][] {
    const out = new Map<string, string>()
    for (const { name, value } of attributes.call(el) as NamedNodeMap) if (!/^on/i.test(name)) out.set(name, value)
    const put = (name: string, on: boolean) => { if (on) out.set(name, ""); else out.delete(name) }
    if (HOLDS_ANOTHER.has(tag)) for (const name of ["src", "srcdoc", "data", "name"]) out.delete(name)
    if (el instanceof HTMLInputElement) {
      if (el.type === "checkbox" || el.type === "radio") put("checked", el.checked)
      else if (secret(el) || el.type === "hidden") out.delete("value")
      else out.set("value", el.type === "file" ? "" : el.value)
    } else if (el instanceof HTMLOptionElement) {
      const list = Element.prototype.closest.call(el, "select")
      if (list && secret(list)) { out.delete("selected"); return [...out] }
      put("selected", el.selected)
    }
    return [...out]
  }

  /** As text, since the browser carries no more than so many levels of anything else. Undefined if it is too much. */
  export function copy(): { title: string; address: string; page: string } | undefined {
    let size = 0
    const nodes = (parent: Node): Copied[] => {
      const out: Copied[] = []
      for (let node = get.first(parent); node && size <= MOST; node = get.next(node)) {
        if (node instanceof Text) { size += node.data.length; out.push(node.data) } else if (node instanceof Element) {
          const tag = get.tag(node)
          // Rules of the page's own would hold for the code, and could send the room elsewhere.
          if (LEFT_OUT.has(tag) || (tag === "meta" && attr(node, "http-equiv") !== null)) continue
          const attrs = told(node, tag), hidden = (node instanceof HTMLTextAreaElement || editingHost(node) === node) && secret(node)
          const inside = hidden ? null : shadow(node)
          for (const [name, value] of attrs) size += name.length + value.length
          size += 20
          const within = hidden ? [] : node instanceof HTMLTextAreaElement ? [node.value] : nodes(node)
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
