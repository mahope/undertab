// When a cancellation is read, and when the call is written: node tests/trace.mjs <label> <trials>. HOST_PROGRAM is a server with time stamps.
import { startBrowser, key } from "./cli.mjs"
import { startServer, until } from "./mcp.mjs"

const [label, count] = [process.argv[2], Number(process.argv[3])], LANES = 4, sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const came = new Map(), ends = new Map()
const b = await startBrowser({ helper: await key() }, async ({ fields, begin, signal }) => {
  if (fields.tab === 9) return { met: true }
  came.set(fields.tab, performance.now()); begin()
  await new Promise((_, no) => signal.addEventListener("abort", () => { ends.set(fields.tab, signal.reason.message); no(signal.reason) }))
})
const s = startServer(b)
let next = 1000
const ask = (n) => void s.ask("tools/call", { name: "wait", arguments: { tab: n, for: "load", id: `t${n}` } }, n)
const cancel = (n) => s.tell("notifications/cancelled", { requestId: n })
// How long a call takes to get there here.
const took = []
for (let i = 0; i < 60; i++) { const n = next++, at = performance.now(); ask(n); await until(() => came.has(n), 60_000); took.push(came.get(n) - at); cancel(n); await until(() => ends.has(n), 60_000) }
const usual = took.sort((x, y) => x - y)[30], from = next
await Promise.all(Array.from({ length: LANES }, async () => {
  while (next - from < count) {
    const n = next++, wait = Math.random() * 1.6 * usual, at = performance.now()
    ask(n)
    while (performance.now() - at < wait) await new Promise(setImmediate)
    cancel(n)
    await sleep(usual)
    if (came.has(n)) for (const end = Date.now() + 60_000; !ends.has(n) && Date.now() < end; ) await sleep(2)
  }
}))
const well = !(await s.call("wait", { tab: 9, for: "load" })).result.isError
await sleep(1000)
const answered = s.lines.map((l) => JSON.parse(l).id).filter((id) => id >= 1000).length
const { err } = await s.stop(); await b.stop()

const reader = new Map(), main = new Map(), send = new Map()
for (const line of err.split("\n")) {
  const m = /^TRACE (reader|main|send) (\d+) (.*)$/.exec(line)
  if (!m) continue
  const at = BigInt(m[2])
  if (m[1] === "send") { const n = Number(/^t(\d+) /.exec(m[3])?.[1] ?? 0); if (!send.has(n)) send.set(n, at) }
  else (m[1] === "reader" ? reader : main).set(JSON.parse(m[3]).params.requestId, at)
}
const out = { label, trials: 0, neverSent: 0, sentBeforeRead: 0, sentWhileOnItsWayInside: 0, sentAfterTaken: 0, cameToTheBrowser: 0, cameThoughTaken: 0, thenStopped: 0, notStopped: 0, answered, lacking: 0, well, usualMs: +usual.toFixed(1), insideUs: [] }
for (let n = from; n < next; n++) {
  out.trials++
  const r = reader.get(n), m = main.get(n), w = send.get(n)
  if (came.has(n)) { out.cameToTheBrowser++; ends.get(n) === "cancelled by the agent" ? out.thenStopped++ : out.notStopped++ }
  if (r === undefined || m === undefined || (came.has(n) && w === undefined)) { out.lacking++; continue }
  if (w === undefined) out.neverSent++
  else if (w < r) out.sentBeforeRead++
  else if (w < m) { out.sentWhileOnItsWayInside++; out.insideUs.push(Number(w - r) / 1000) }
  else { out.sentAfterTaken++; if (came.has(n)) out.cameThoughTaken++ }
}
out.insideUs = out.insideUs.sort((x, y) => x - y).filter((_, i, a) => [0, a.length >> 1, a.length - 1].includes(i)).map(Math.round)
console.log("TRACE-RESULT", JSON.stringify(out))
process.exit(0)
