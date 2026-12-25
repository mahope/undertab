/**
 * Runs in `code-room.html`, the closed room for an agent's code. The page has no origin, so it shares no storage,
 * cookies or channels with anything. Its rules (`sandbox` in the manifest) allow no requests, no windows and no frames,
 * and it knows nothing of the extension. It is made for one piece of code and goes when that has answered.
 */
(() => {
  type Copied = string | [tag: string, space: string, attributes: [string, string][], inside: Copied[], shadow?: Copied[]]

  const build = (into: Node, all: Copied[]): void => {
    for (const one of all) {
      if (typeof one === "string") { into.appendChild(document.createTextNode(one)); continue }
      const [tag, space, attributes, inside, shadow] = one
      let el: Element
      try { el = document.createElementNS(space, tag) } catch { el = document.createElement("unknown") }
      // Some names can be written in a page, but not given to an element.
      for (const [name, value] of attributes) try { el.setAttribute(name, value) } catch {}
      build(el, inside)
      if (shadow) try { build(el.attachShadow({ mode: "open" }), shadow) } catch {}
      into.appendChild(el)
    }
  }

  const hear = async ({ data, source, ports: [port] }: MessageEvent<{ code: string; title: string; address: string; page: string }>) => {
    // The code can hear what comes later, but nothing does.
    if (source !== parent || !port) return
    removeEventListener("message", hear)
    const { code, title, address, page } = data, say = port.postMessage.bind(port), write = JSON.stringify, words = String
    try {
      document.documentElement.remove()
      build(document, JSON.parse(page))
      const head = document.head ?? document.documentElement?.insertBefore(document.createElement("head"), document.documentElement.firstChild)
      if (head) head.prepend(Object.assign(document.createElement("base"), { href: address }))
      if (title) document.title = title
      // A function in a function, so that the code can use any name.
      const returned = await (new Function(`return async () => {\n${code}\n}`)() as () => Promise<unknown>)()
      say({ json: write(returned) ?? "null" })
    } catch (e) { say({ threw: words((e as Error | null)?.stack || e) }) }
  }
  addEventListener("message", hear)
})()
