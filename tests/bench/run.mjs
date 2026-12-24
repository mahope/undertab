// How many calls, how long and how much to read: one task over and over, by the real program as an MCP server.
//   node tests/bench/run.mjs <vivaldi|chrome> <search|form|purchase|row|cleanup> [rounds] [load]
// With `load`, as many busy processes as there are cores run beside it. Writes one JSON object.
//
// Time goes to: `page`, scripts of ours in the page; `wait`, a pause of ours and no script; `browser`, the rest of
// the extension's time, such as loading a page; `way`, the host and the browser's own messages; `client`, what is left.
import { spawn } from "node:child_process"
import os from "node:os"
import { load, sleep, withLab } from "../browser/lab.mjs"
import { asProgram } from "../browser/program.mjs"
import { site as pages } from "./site.mjs"
import { TASKS } from "./tasks.mjs"

const [kind, task, rounds = "20", loaded] = process.argv.slice(2), ROUNDS = Number(rounds), WARM_MS = 15_000
if (!TASKS[task]) throw new Error(`which task? ${Object.keys(TASKS).join(", ")}`)
const at = (all, share) => all.toSorted((x, y) => x - y)[Math.min(all.length - 1, Math.ceil(all.length * share) - 1)]
const middle = (all) => Math.round(at(all, 0.5) * 10) / 10, high = (all) => Math.round(at(all, 0.95) * 10) / 10

const site = await pages(), hogs = loaded ? Array.from({ length: os.availableParallelism() }, () => spawn(process.execPath, ["-e", "for(;;);"], { stdio: "ignore" })) : []
const out = await withLab(kind, {}, async (lab) => {
  const direct = await lab.agent(), as = await lab.agent(), program = asProgram(lab, as), server = await program.mcp(), about = JSON.parse(await server.about()).tools
  const can = (name, field) => about.some((t) => t.name === name && (!field || t.inputSchema.properties[field]))

  /** An agent that counts. What a model reads is every character of every answer; what it writes is the names and fields of its calls. */
  const agent = () => {
    const a = { calls: 0, reads: 0, writes: 0, ms: 0, tab: 0, seen: "", fresh: false }
    const call = async (name, fields) => {
      const from = performance.now(), r = await server.tool(name, fields)
      a.ms += performance.now() - from
      a.calls++; a.reads += r.text.length; a.writes += name.length + JSON.stringify(fields).length
      if (r.error) throw new Error(`${name}: ${r.text}`)
      return r.text
    }
    // An answer that shows the page, or what is new on it, is as good as a look.
    const told = (text) => { const shows = /^\| (outline|now):/m.test(text); if (shows) a.seen = text; a.fresh = shows; return text }
    a.open = async (url) => { const text = told(await call("open", { url })); a.tab = Number(/^tab: (\d+)/m.exec(text)[1]) }
    a.all = async (steps) => {
      if (steps.length > 1 && can("steps")) return void told(await call("steps", { tab: a.tab, steps }))
      for (const { do: name, ...fields } of steps) told(await call(name, { tab: a.tab, ...fields }))
    }
    /** `until`: what must be there, after which it reads no further. Then the page is asked again, as for a page that is slow. The first of them is searched for, if that can be done. */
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

  // The way there and back, for a call that does nothing.
  const way = []
  for (let i = 0; i < 40; i++) { const from = performance.now(); await direct.ask({ do: "echo", value: 1 }); way.push(performance.now() - from) }

  // The first rounds do not count. Vivaldi is busy with itself for that long, and a round takes half as long again.
  const all = [], warm = performance.now() + WARM_MS
  for (let run = 1, counts = false; all.length < ROUNDS; run++) {
    const a = agent()
    lab.last = `${task} ${run}`
    await direct.must({ do: "took" })
    await TASKS[task](a, (path) => site.at("shop.test", path), run, () => site.done.get(String(run)))
    const { ms, page, wait, ...detail } = await direct.must({ do: "took", detail: !!process.env.DETAIL })
    if (process.env.DETAIL && all.length === ROUNDS - 1) console.error(JSON.stringify(detail))
    await a.close()
    if (counts) all.push({ calls: a.calls, reads: a.reads, writes: a.writes, ms: a.ms, page, wait, browser: ms - page - wait, way: a.calls * middle(way), client: Math.max(0, a.ms - ms - a.calls * middle(way)) })
    counts ||= performance.now() > warm
  }
  const of = (name) => all.map((x) => x[name])
  return {
    kind, task, version: lab.version, rounds: all.length, busy: !!loaded, load: load(), calls: middle(of("calls")), reads: middle(of("reads")), writes: middle(of("writes")), ms: middle(of("ms")), p95: high(of("ms")),
    parts: Object.fromEntries(["page", "wait", "browser", "way", "client"].map((p) => [p, middle(of(p))])), all: of("ms").map(Math.round),
  }
}).finally(() => { for (const h of hogs) h.kill("SIGKILL"); site.close() })
console.log(JSON.stringify(out))
process.exit()
