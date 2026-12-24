// A page that puts everything HTML can react to inside each other, inside a link, a download, a link to a new tab
// and a submit button, and clicks it itself. It runs in the browser, so it is given to the page as text.

/** The page's own code. `tell` makes the page scripts write what they would report on each element to be clicked. */
function combos(SEED) {
  const HTML = "http://www.w3.org/1999/xhtml", SVG = "http://www.w3.org/2000/svg", MATH = "http://www.w3.org/1998/Math/MathML", XLINK = "http://www.w3.org/1999/xlink"
  const stage = document.body.appendChild(document.createElement("div")), forms = document.body.appendChild(document.createElement("div"))
  let ids = 0
  const el = (tag, attrs = {}, ns = HTML) => { const e = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e }
  /** Whatever a click can set off has a name of its own, and the browser says it when it does. */
  const name = (e) => { const id = `t${++ids}`; e.setAttribute("data-t", id); return id }
  const link = (e, attr = "href", ns = null) => { const id = name(e); e.setAttributeNS(ns, attr, `#${id}`); return e }
  const sends = (tag, type, attrs) => { const e = el(tag, { type, ...attrs }), id = name(e); forms.append(el("form", { id, action: `#${id}` })); e.setAttribute("form", id); return e }
  const around = (e, ...first) => { e.append(...first); return e }
  const inside = (outer, into) => [outer, into]
  const shadow = (dark, into) => { const host = el("div"), root = host.attachShadow({ mode: "closed" }); root.append(dark); return [host, into ?? host] }
  const slotted = (dark) => shadow(around(dark, el("slot")))
  const dot = () => el("rect", { width: 40, height: 40 }, SVG), linked = () => around(link(el("a", {}, SVG)), dot())
  /** A drawing kept elsewhere in the page, and the `use` that shows it here. */
  const use = (content, attr = "href", ns = null) => {
    const id = `u${++ids}`, u = el("use", {}, SVG)
    content.setAttribute("id", id); u.setAttributeNS(ns, attr, `#${id}`)
    forms.append(around(el("svg", { width: 0, height: 0 }, SVG), around(el("defs", {}, SVG), content)))
    return u
  }
  const shown = (u) => inside(around(el("svg", {}, SVG), u), u)
  const PARTS = {
    a: () => link(el("a")), "a, dead": () => el("a"), "a, download": () => link(el("a", { download: "" })), "a, new tab": () => link(el("a", { target: "_blank" })), area: () => link(el("area")),
    "a in svg": () => { const a = link(el("a", {}, SVG)); return inside(around(el("svg", {}, SVG), a), a) }, "a in svg, old": () => { const a = link(el("a", {}, SVG), "xlink:href", XLINK); return inside(around(el("svg", {}, SVG), a), a) },
    "a in svg, dead": () => { const a = el("a", {}, SVG); return inside(around(el("svg", {}, SVG), a), a) }, "foreignObject": () => { const f = el("foreignObject", { width: 200, height: 100 }, SVG); return inside(around(el("svg", {}, SVG), f), f) },
    use: () => shown(use(dot())), "use of a link": () => shown(use(linked())), "use of a link, old": () => shown(use(linked(), "xlink:href", XLINK)), "use of a use of a link": () => shown(use(around(el("g", {}, SVG), use(linked())))),
    "a in math": () => { const a = link(el("a", {}, MATH)); return inside(around(el("math", {}, MATH), a), a) }, "math link": () => link(el("math", {}, MATH)), "mrow link": () => { const m = link(el("mrow", {}, MATH)); return inside(around(el("math", {}, MATH), m), m) },
    "a, unknown": () => link(el("a", {}, "http://example.test/")), "summary, unknown": () => el("summary", {}, SVG), "button, unknown": () => el("button", {}, "http://example.test/"), "label, unknown": () => el("label", {}, "http://example.test/"),
    button: () => el("button", { type: "button" }), "button, off": () => el("button", { type: "button", disabled: "" }), "button, popover": () => el("button", { type: "button", popovertarget: "pop" }), "button, command": () => el("button", { command: "show-popover", commandfor: "pop" }),
    submit: () => sends("button", "submit"), "submit, off": () => sends("button", "submit", { disabled: "" }), "submit, no form": () => el("button"), reset: () => sends("button", "reset"), "reset, off": () => sends("button", "reset", { disabled: "" }),
    "input submit": () => sends("input", "submit"), "input image": () => sends("input", "image"), "input reset": () => sends("input", "reset"),
    ...Object.fromEntries(["button", "text", "checkbox", "radio", "file", "color", "range", "date", "hidden"].map((type) => [`input ${type}`, () => el("input", { type })])),
    textarea: () => el("textarea"), select: () => el("select"), option: () => { const o = el("option"); return inside(around(el("select", { multiple: "" }), o), o) }, "select, list": () => el("select", { size: "3" }), datalist: () => el("datalist"),
    label: () => el("label"), "label of a checkbox": () => around(el("label"), el("input", { type: "checkbox" })), "label of a submit": () => { const b = sends("button", "submit"); forms.append(b); b.id = `b${ids}`; return el("label", { for: b.id }) },
    "label of a reset": () => { const b = sends("button", "reset"); forms.append(b); b.id = `b${ids}`; return el("label", { for: b.id }) }, "label of a field in a link": () => { const i = el("input", { id: `b${++ids}` }); forms.append(around(link(el("a")), i)); return el("label", { for: i.id }) },
    details: () => around(el("details", { open: "" }), el("summary")), summary: () => { const s = el("summary"); return inside(around(el("details"), s), s) }, "summary, loose": () => el("summary"), "summary, second": () => { const s = el("summary"); return inside(around(el("details", { open: "" }), el("summary"), s), s) },
    video: () => el("video", { controls: "" }), audio: () => el("audio", { controls: "" }), img: () => el("img"), "img usemap": () => el("img", { usemap: "#map", width: 40, height: 40, src: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='40' height='40'/>" }), object: () => el("object"), "object usemap": () => el("object", { usemap: "#map" }), embed: () => el("embed"), iframe: () => el("iframe"),
    tabindex: () => el("div", { tabindex: "0" }), editable: () => el("div", { contenteditable: "" }), dialog: () => el("dialog", { open: "" }), "fieldset, off": () => el("fieldset", { disabled: "" }), legend: () => el("legend"), canvas: () => el("canvas"),
    "custom element": () => el("x-thing"), "shadow root": () => { const d = el("div"); return shadow(d, d) }, slot: () => slotted(el("div")), "slot in a link": () => slotted(link(el("a"))), "slot in a submit": () => slotted(sends("button", "submit")), "slot in a summary": () => { const s = el("summary"); s.append(el("slot")); return shadow(around(el("details"), s)) },
  }
  const OUTER = { link: () => link(el("a")), download: () => link(el("a", { download: "" })), "new tab": () => link(el("a", { target: "_blank" })), submit: () => sends("button", "submit") }
  const parts = Object.keys(PARTS), outers = Object.keys(OUTER)
  document.body.append(Object.assign(el("div", { id: "pop", popover: "" })), around(el("map", { name: "map" }), link(el("area", { shape: "default" }))))

  // Fixed seed: the same cases in every run.
  let seed = SEED
  const random = (n) => { seed = (Math.imul(seed ^ (seed >>> 15), 2246822507) + 0x9e3779b9) >>> 0; return ((seed ^ (seed >>> 13)) >>> 0) % n }

  /** `label`: 0 none, 1 around what is clicked, for a submit button elsewhere. `own`: the innermost part itself is clicked. */
  const build = ({ outer, layers, label, own, real }) => {
    const top = OUTER[outer]()
    let into = top
    for (const part of layers) { const made = PARTS[part](), [whole, next] = Array.isArray(made) ? made : [made, made]; into.append(whole); into = next }
    if (label) { const l = PARTS["label of a submit"](); into.append(l); into = l }
    if (!own) {
      // What is pressed with real input must have a size, in whatever it lies in.
      const ns = into.namespaceURI, t = !real ? el("span") : ns === SVG && into.localName !== "foreignObject" ? dot() : ns === MATH ? el("mtext", {}, MATH) : el("span", { style: "display:inline-block;width:20px;height:20px" })
      if (real && ns === MATH) t.append("xx")
      into.append(t); into = t
    }
    stage.append(top)
    into.setAttribute("data-click", "")
    return into
  }

  const took = new Set()
  addEventListener("submit", (e) => { e.preventDefault(); took.add(e.target.getAttribute("id")) }, true)
  addEventListener("reset", (e) => { e.preventDefault(); took.add(e.target.getAttribute("id")) }, true)
  navigation.addEventListener("navigate", (e) => { e.preventDefault(); took.add(new URL(e.destination.url).hash.slice(1)) })

  const total = { cases: 0, taken: 0, told: 0, idle: 0, several: 0, lost: 0, untold: {}, missed: 0, kinds: {} }
  /** Has them told, clicks them, and compares. A link that opens a tab opens it nowhere we can see, so it loses its target once it has been told. */
  const run = async (cases) => {
    const all = cases.map((c) => [c, build(c)])
    dispatchEvent(new Event("undertab-tell"))
    for (const a of document.querySelectorAll("[target]")) a.removeAttribute("target")
    for (const [c, t] of all) {
      const told = t.getAttribute("data-told")
      if (told === null) throw new Error("nobody told")
      const names = told.split(" ").filter(Boolean)
      took.clear()
      t.dispatchEvent(new PointerEvent("click", { bubbles: true, cancelable: true, composed: true, view: window, detail: 1 }))
      total.cases++; total.taken += took.size ? 1 : 0; total.told += names.length ? 1 : 0; total.several += names.length > 1 ? 1 : 0
      if (names.length && !took.size) total.idle++
      for (const x of new Set([...names, ...took])) {
        const e = document.querySelector(`[data-t="${x}"]`), kind = !e ? "in a shadow root" : `${e.localName}${typeof e.type === "string" && e.type ? ` ${e.type}` : ""}${e.disabled ? ", off" : ""} (${e.namespaceURI.split("/").at(-1)})`
        ;(total.kinds[kind] ??= { told: 0, taken: 0 }).told++; if (took.has(x)) total.kinds[kind].taken++
      }
      const untold = [...took].filter((x) => !names.includes(x))
      if (untold.length) total.missed++
      for (const x of untold) {
        const e = document.querySelector(`[data-t="${x}"]`), kind = e?.type || e?.localName || "in a shadow root", seen = (total.untold[kind] ??= { count: 0, such: [] })
        if (++seen.count <= 12) seen.such.push(`${c.outer} > ${c.layers.join(" > ")}${c.label ? " > label" : ""}${c.own ? " (itself)" : ""}`)
      }
    }
    // The browser may stop answering clicks after too many. A plain link shows that it has not.
    const sure = link(el("a")), before = took.size
    stage.append(sure); took.clear(); sure.click()
    if (!took.has(sure.getAttribute("data-t"))) total.lost++
    stage.replaceChildren(); forms.replaceChildren()
    await new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0) })
  }
  const compare = (names, c) => {
    for (const x of took) if (!names.includes(x)) { total.missed++; const seen = (total.untold[c.layers.at(-1)] ??= { count: 0, such: [] }); if (++seen.count <= 12) seen.such.push(`${c.outer} > ${c.layers.join(" > ")}${c.label ? " > label" : ""}`) }
  }
  const boxOf = (e) => { const b = e.getBoundingClientRect(); return b.width && b.height ? b : null }
  /**
   * The same with the browser's own input, which only the debugger can send. It says for each case where to press,
   * and what is told is what lies at that point. Left out is what opens a window of the browser's own over the page.
   */
  globalThis.pressing = {
    start(what, count) {
      const usable = parts.filter((p) => !["select", "input color", "input file"].includes(p)), ways = outers.flatMap((outer) => [{ outer, label: 0, real: 1 }, { outer, label: 1, real: 1 }])
      this.cases = what === "one" ? usable.flatMap((x) => ways.map((k) => ({ ...k, layers: [x] }))) : Array.from({ length: count }, () => ({ ...ways[random(ways.length)], layers: Array.from({ length: 2 + random(2) }, () => usable[random(usable.length)]) }))
      this.pressed = 0
      addEventListener("mousedown", () => { this.heard = true }, true)
      return this.cases.length
    },
    place(i) {
      const c = this.cases[i], t = build(c)
      for (const a of document.querySelectorAll("[target]")) a.removeAttribute("target")
      let at = t
      while (at && !boxOf(at)) at = at.assignedSlot ?? at.parentElement ?? at.getRootNode().host
      at ??= stage
      at.scrollIntoView({ block: "center", inline: "center", behavior: "instant" })
      const b = boxOf(at), x = b ? b.x + b.width / 2 : 1, y = b ? b.y + b.height / 2 : 1
      document.documentElement.setAttribute("data-at", `${x} ${y}`)
      return { x, y }
    },
    /** With the pointer there already, as the page may have been drawn anew since. */
    ask() { dispatchEvent(new Event("undertab-tell-at")); took.clear(); this.heard = false },
    taken(i) {
      const names = document.documentElement.getAttribute("data-told-at").split(" ").filter(Boolean)
      total.cases++; total.taken += took.size ? 1 : 0; total.told += names.length ? 1 : 0; this.pressed += this.heard ? 1 : 0
      if (names.length && !took.size) total.idle++
      compare(names, this.cases[i])
      const pop = document.getElementById("pop"); if (pop.matches(":popover-open")) pop.hidePopover()
      stage.replaceChildren(); forms.replaceChildren()
      return { ...total, pressed: this.pressed }
    },
  }
  const KINDS = outers.flatMap((outer) => [{ outer, label: 0, own: 0 }, { outer, label: 1, own: 0 }, { outer, label: 0, own: 1 }])
  globalThis.go = async (what, part, of) => {
    const from = performance.now()
    let batch = []
    const add = async (c) => { batch.push(c); if (batch.length === (what === "one" ? 50 : 400)) { await run(batch); batch = [] } }
    if (what === "one") for (const x of parts) for (const k of KINDS) await add({ ...k, layers: [x] })
    if (what === "two") { let n = 0; for (const x of parts) for (const y of parts) if (n++ % of === part) for (const k of KINDS) await add({ ...k, layers: [x, y] }) }
    // Three layers in all their orders. The twelve ways to stand around them take turns.
    if (what === "three") { let n = 0; for (const x of parts) for (const y of parts) for (const z of parts) { n++; if (n % of === part) await add({ ...KINDS[(n / of | 0) % KINDS.length], layers: [x, y, z] }) } }
    if (what === "random") for (let i = 0; i < 20000; i++) await add({ ...KINDS[random(KINDS.length)], layers: Array.from({ length: 1 + random(7) }, () => parts[random(parts.length)]) })
    if (batch.length) await run(batch)
    return { ...total, parts: parts.length, seconds: Math.round((performance.now() - from) / 1000) }
  }
}

export const combosPage = { title: "combos", body: "", script: `(${combos})(20261223)
fetch("/command").then(r=>r.text()).then(c=>(0,eval)(c)).then(r=>report("form",{name:"combos",values:r}),e=>report("form",{name:"combos",values:{error:String(e)}}))` }
