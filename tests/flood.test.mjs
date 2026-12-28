// A client that sends all the time and never reads. It must be made to wait, and not fill the memory with what it has sent
// or with the answers.
import assert from "node:assert/strict"
import fs from "node:fs"
import test from "node:test"
import { key, startBrowser } from "./cli.mjs"
import { startServer } from "./mcp.mjs"

const MiB = 1024 * 1024, ALL = 150

test("a client that sends without reading has to wait, and is served when it reads", { timeout: 60_000, skip: process.platform !== "linux" }, async () => {
  const b = await startBrowser({ nova: await key() }, async () => ({ tabs: [] })), s = startServer(b, { env: { UNDERTAB_AGENT: "nova" } })
  const memory = () => Number(/^VmHWM:\s+(\d+) kB$/m.exec(fs.readFileSync(`/proc/${s.child.pid}/status`, "utf8"))[1]) / 1024
  await s.ask("ping")
  s.child.stdout.pause()
  const answers = []
  let sent = 0, still = false
  while (sent < ALL && !still) {
    // The answer holds the id, so it is as long as the question.
    answers.push(s.ask("ping", {}, `${sent}-${"x".repeat(MiB)}`))
    still = await Promise.race([new Promise((r) => s.child.stdin.write("\n", () => r(false))), new Promise((r) => setTimeout(r, 2000, true))])
    if (!still) sent++
  }
  console.log(`# ${sent} of ${ALL} MiB were taken, and the server used ${memory().toFixed(0)} MiB at most`)
  assert.ok(sent >= 16, "it must take a good deal, or a cancellation does not get in while an answer is written")
  assert.ok(sent < 60, `it took ${sent} MiB`)
  assert.ok(memory() < 200, `it used ${memory()} MiB`)
  s.child.stdout.resume()
  for (const a of answers) assert.equal((await a).id, a.id)
  assert.equal((await s.call("list")).result.isError, false)
  assert.deepEqual(await s.stop(), { code: 0, err: "", rest: "" })
  await b.stop()
})
