// The agents that do the tasks, one for each program. They count: what a model reads is every character of every
// answer, and what it writes is the names and fields of its calls.
//
// `look(...until)`: what must be there, after which it reads no further. Then the page is asked again, as for a page
// that is slow. The first of them is searched for, if that can be done. `open(url, find)`: what it is after there.
import { sleep } from "../browser/lab.mjs"

const counting = (tool) => {
  const a = { calls: 0, reads: 0, writes: 0, ms: 0, tab: 0, seen: "", fresh: false }
  const call = async (name, fields) => {
    const from = performance.now(), r = await tool(name, fields)
    a.ms += performance.now() - from
    a.calls++; a.reads += r.text.length; a.writes += name.length + JSON.stringify(fields).length
    if (r.error) throw new Error(`${name}: ${r.text}`)
    return r.text
  }
  return { a, call }
}

export function undertabAgent(server, about) {
  const can = (name, field) => about.some((t) => t.name === name && (!field || t.inputSchema.properties[field]))
  const { a, call } = counting(server.tool)
  // An answer that shows the page, or what is new on it, is as good as a look.
  const told = (text) => { const shows = /^\| (outline|now):/m.test(text); if (shows) a.seen = text; a.fresh = shows; return text }
  a.open = async (url, find) => { const text = told(await call("open", { url, ...(find && can("open", "find") && { find }) })); a.tab = Number(/^tab: (\d+)/m.exec(text)[1]) }
  a.all = async (steps) => {
    if (steps.length > 1 && can("steps")) return void told(await call("steps", { tab: a.tab, steps }))
    for (const { do: name, ...fields } of steps) told(await call(name, { tab: a.tab, ...fields }))
  }
  a.look = async (...until) => {
    const enough = () => until.every((u) => a.seen.includes(u))
    if (a.fresh && enough()) return a.seen
    for (let tries = 0; tries < 20; tries++) {
      a.seen = ""
      for (let next; ;) {
        const text = await call("read", { tab: a.tab, ...(next && { from: next }), ...(until.length && can("read", "find") && { find: until[0] }) })
        a.seen += text
        next = /^\| next: (\S+)/m.exec(text)?.[1]
        if (!next || (until.length && enough())) break
      }
      if (enough()) break
      await sleep(50)
    }
    a.fresh = false
    return a.seen
  }
  a.close = () => server.tool("close", { tab: a.tab })
  return a
}

/** A name in `code` is written as a text there. */
const q = JSON.stringify

/**
 * Browse, used as well as it can be: "plain" fills all fields in one call, and "execute" does everything between two
 * looks in one script that ends by showing the page. Its lines are turned around to ours: the handle first.
 */
export function browseAgent(server, tools) {
  const { a, call } = counting(server.tool), script = tools === "execute"
  const turned = (text) => text.replace(/^(\+?\s*(?:- )?)(\S+)( "(?:[^"\\]|\\.)*")? \[ref=(\w+)([^\]]*)\]/gm, (_, dash, kind, name, ref, more) => `${dash}[${ref}] ${kind === "combobox" ? "select" : kind}${name ?? ""}${more}`)
  a.open = async (url, find) => {
    if (script) { const text = await call("execute", { code: `await page.goto(${q(url)}); return await snapshot(${find ? q({ find }) : ""})` }); a.tab = Number(/^tab: (\d+)/m.exec(text)[1]); a.seen = turned(text); a.fresh = true }
    else a.tab = JSON.parse((await call("navigate", { url })).split("\nWarning")[0]).tab
  }
  const target = (s) => (s.ref ? { ref: s.ref } : { selector: s.selector })
  const TEXT = { fill: (s) => `.fill(${q(s.text)})`, select: (s) => `.selectOption(${q(s.options)})`, check: (s) => (s.checked ? ".check()" : ".uncheck()"), click: () => ".click()" }
  a.all = async (steps) => {
    a.fresh = script
    if (script) return void (a.seen = turned(await call("execute", { tab: a.tab, code: `${steps.map((s) => `await ${s.ref ? `ref(${q(s.ref)})` : `page.locator(${q(s.selector)})`}${TEXT[s.do](s)}`).join("; ")}; return await snapshot({ delta: true })` })))
    const fields = steps.filter((s) => s.do !== "click").map((s) => ({ ...target(s), ...(s.do === "check" ? { checked: s.checked } : { value: s.text ?? s.options[0] }) }))
    if (fields.length) await call("fill", { tab: a.tab, ...(fields.length > 1 ? { fields } : fields[0]) })
    for (const s of steps) if (s.do === "click") await call("click", { tab: a.tab, ...target(s) })
  }
  a.look = async (...until) => {
    const enough = () => until.every((u) => a.seen.includes(u))
    if (a.fresh && enough()) return a.seen
    for (let tries = 0; tries < 20; tries++) {
      const only = until.length ? { find: until[0] } : {}
      a.seen = turned(await (script ? call("execute", { tab: a.tab, code: `return await snapshot(${until.length ? q(only) : ""})` }) : call("snapshot", { tab: a.tab, ...only })))
      if (enough()) break
      await sleep(50)
    }
    a.fresh = false
    return a.seen
  }
  a.close = () => script ? server.tool("execute", { tab: a.tab, code: "await page.close()" }) : server.tool("tabs", { action: "close", tab: a.tab })
  return a
}
