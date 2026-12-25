// Undertab and OpenCode Browse at the same tasks, in the same browser on the same machine. One program each time.
//   node tests/bench/versus.mjs <undertab|browse-plain|browse-hand|browse-execute|none> [rounds] [chrome|vivaldi]
// `browse-hand` types and points as a person would, which is how Browse comes. `none` is the browser alone, to see
// what a program costs. Needs what browse.mjs says. Writes one JSON object.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { load, sleep, withLab } from "../browser/lab.mjs"
import { asProgram } from "../browser/program.mjs"
import { browseAgent, undertabAgent } from "./agents.mjs"
import { DEBUG_PORT, EXTENSION, startBrowse } from "./browse.mjs"
import { site as pages } from "./site.mjs"
import { TASKS } from "./tasks.mjs"
import { usage } from "./usage.mjs"

const [who, rounds = "15", kind = "chrome"] = process.argv.slice(2), ROUNDS = Number(rounds), WARM = 3, IDLE_MS = 15_000, REST_MS = 40_000
const middle = (all) => Math.round(all.toSorted((x, y) => x - y)[Math.floor((all.length - 1) / 2)] * 10) / 10

let instead
if (who.startsWith("browse")) instead = EXTENSION
if (who === "none") {
  instead = fs.mkdtempSync(path.join(os.tmpdir(), "nothing-"))
  fs.writeFileSync(path.join(instead, "manifest.json"), JSON.stringify({ manifest_version: 3, name: "nothing", version: "1" }))
}

const site = await pages()
const out = await withLab(kind, { instead, args: [`--remote-debugging-port=${DEBUG_PORT}`], limitMs: 280_000 }, async (lab) => {
  let agent, tools
  if (who === "undertab") {
    const server = await asProgram(lab, await lab.agent()).mcp(), about = await server.about(), list = JSON.parse(about).tools
    agent = () => undertabAgent(server, list); tools = about.length
  } else if (instead === EXTENSION) {
    const way = who === "browse-execute" ? "execute" : "plain", server = await startBrowse(lab, { hand: who === "browse-hand", tools: way })
    agent = () => browseAgent(server, way); tools = JSON.stringify(await server.about()).length
  }

  await sleep(5000) // The browser is busy with itself when it has just started.
  const before = usage()
  await sleep(IDLE_MS)
  const after = usage(), idle = { code: after.code, kb: after.kb, cpu: Object.fromEntries(Object.entries(after.cpu).map(([k, v]) => [k, v - before.cpu[k]])) }

  /** What the user's tab holds and has noticed, where nobody types meanwhile. */
  const { user } = lab.site, userOf = (from) => ({ holds: user.value.slice(0, 200), noticed: user.events.slice(from) })
  const tasks = {}
  let run = 0
  if (agent) for (const [name, task] of Object.entries(TASKS)) {
    const all = [], failed = [], heard = user.events.length
    for (let i = -WARM; i < ROUNDS; i++) {
      const a = agent(), from = usage().cpu, before = failed.length
      lab.last = `${name} ${++run}`
      try { const nr = run; await task(a, (p) => site.at("shop.test", p), run, () => site.done.get(String(nr))) } catch (e) { failed.push(`${e.message.slice(0, 150)} … ${e.message.slice(-500)}`) }
      if (a.tab) await a.close()
      const to = usage().cpu
      // Only what was done right has a time.
      if (i >= 0 && failed.length === before) all.push({ ms: a.ms, calls: a.calls, reads: a.reads, writes: a.writes, cpu: to.all - from.all, own: to.program + to.extension - from.program - from.extension })
      if (failed.length > 2) break
    }
    tasks[name] = { rounds: all.length, failed, user: userOf(heard), ...(all.length && Object.fromEntries(Object.keys(all[0]).map((k) => [k, middle(all.map((x) => x[k]))]))) }
  }
  // Memory that nobody uses any more is given back after a while, and not at the same time in every run.
  const worked = usage().kb
  if (agent) await sleep(REST_MS)
  return { who, version: lab.version, load: load(), tools, idle, worked, rested: usage().kb, tasks }
}).finally(() => site.close())
console.log(JSON.stringify(out))
process.exit()
