// A client that sends all the time and never reads. It must be made to wait, and not fill the memory with what it has sent
// or with the answers.
import assert from "node:assert/strict"
import fs from "node:fs"
import test from "node:test"
import { key, startBrowser } from "./cli.mjs"
import { startServer } from "./mcp.mjs"

const MiB = 1024 * 1024, ALL = 150, limit = { timeout: 60_000, skip: process.platform !== "linux" }
/** The most memory the server has used, in MiB. */
const memory = (s) => Number(/^VmHWM:\s+(\d+) kB$/m.exec(fs.readFileSync(`/proc/${s.child.pid}/status`, "utf8"))[1]) / 1024
async function start() {
  const b = await startBrowser({ nova: await key() }, async () => ({ tabs: [] })), s = startServer(b, { env: { UNDERTAB_AGENT: "nova" } })
  await s.ask("ping")
  return { s, over: async () => { assert.equal((await s.call("list")).result.isError, false); assert.deepEqual(await s.stop(), { code: 0, err: "", rest: "" }); await b.stop() } }
}

test("a client that sends without reading has to wait, and is served when it reads", limit, async () => {
  const { s, over } = await start()
  s.child.stdout.pause()
  const answers = []
  let sent = 0, still = false
  while (sent < ALL && !still) {
    // The answer holds the id, so it is as long as the question.
    answers.push(s.ask("ping", {}, `${sent}-${"x".repeat(MiB)}`))
    still = await Promise.race([new Promise((r) => s.child.stdin.write("\n", () => r(false))), new Promise((r) => setTimeout(r, 5000, true))])
    if (!still) sent++
  }
  console.log(`# ${sent} of ${ALL} MiB were taken, and the server used ${memory(s).toFixed(0)} MiB at most`)
  assert.ok(sent >= 16, "it must take a good deal, or a cancellation does not get in while an answer is written")
  assert.ok(sent < 60, `it took ${sent} MiB`)
  assert.ok(memory(s) < 200, `it used ${memory(s)} MiB`)
  s.child.stdout.resume()
  for (const a of answers) assert.equal((await a).id, a.id)
  await over()
})

test("answers to short questions do not pile up", limit, async () => {
  const { s, over } = await start()
  await s.ask("tools/list")
  const count = Math.ceil(120 * MiB / s.lines.at(-1).length)
  // Held up by one long answer, while all the questions come in. Then it has them all at once.
  s.child.stdout.pause()
  const long = s.ask("ping", {}, "x".repeat(2 * MiB)), answers = Array.from({ length: count }, () => s.ask("tools/list"))
  await s.read()
  s.child.stdout.resume()
  await long
  for (const a of answers) assert.ok((await a).result.tools.length)
  console.log(`# ${count} questions, 120 MiB of answers, and the server used ${memory(s).toFixed(0)} MiB at most`)
  assert.ok(memory(s) < 80, `it used ${memory(s)} MiB`)
  await over()
})

test("a long name for a request is not kept", limit, async () => {
  const { s, over } = await start(), long = "x".repeat(2000)
  for (const a of [s.ask("tools/call", { name: "list", arguments: {} }, long), s.call("list", {}, { _meta: { progressToken: long } }), s.ask("subscriptions/listen", {}, `${long}2`)]) assert.equal((await a).error.code, -32600)
  await over()
})
