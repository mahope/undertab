// A minute is longer than any time limit on the way that nobody has set on purpose.
import assert from "node:assert/strict"
import test from "node:test"
import { key, startBrowser } from "./cli.mjs"

test("four clients wait a minute each, at once, and others are served meanwhile", { timeout: 80_000 }, async () => {
  const agents = Object.fromEntries(await Promise.all(["a", "b", "c", "d"].map(async (id) => [id, await key()])))
  const b = await startBrowser(agents, async ({ agent, action }) => { if (action === "wait") await new Promise((r) => setTimeout(r, 60_000)); return { agent } })
  const long = Object.keys(agents).map((agent) => b.cli(["--json", "--timeout", "70", "wait", "1"], { agent }))
  while (b.seen.length < 4) await new Promise((r) => setTimeout(r, 20))
  const quick = await b.cli(["--json", "list"], { agent: "a" })
  assert.ok(quick.code === 0 && quick.ms < 2000)
  for (const [i, r] of (await Promise.all(long)).entries()) {
    assert.deepEqual([r.code, r.json().value], [0, { agent: "abcd"[i] }])
    assert.ok(r.ms >= 60_000, `${r.ms} ms`)
  }
  await b.stop()
})
