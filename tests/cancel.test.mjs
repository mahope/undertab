// A cancellation that meets the browser's answer, in both orders, for an agent that is let in for the first time and for
// one that has its key. What a click does is only counted here.
import assert from "node:assert/strict"
import test from "node:test"
import { key, printed, startBrowser } from "./cli.mjs"
import { startServer, until } from "./mcp.mjs"

const limit = { timeout: 30_000, skip: process.platform !== "linux" }, sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const CLICK = { tab: 1, selector: "#buy" }

/** A long answer that nobody reads holds the server up during `meanwhile`, while what it is sent still comes in. */
async function heldUp(s, meanwhile) {
  s.child.stdout.pause()
  const long = s.ask("ping", {}, "x".repeat(2_000_000))
  await until(() => s.child.stdout.readableLength)
  await meanwhile()
  s.child.stdout.resume()
  await long
}
/** Tells the server, and waits until it has read it. */
const cancel = async (s, { id }) => { s.tell("notifications/cancelled", { requestId: id }); await s.read() }
/** The browser, with a click that counts as done after `takes`, unless it is stopped before. */
async function start(known, takes = 0) {
  const done = [], ends = []
  const b = await startBrowser(known ? { nova: await key() } : {}, async ({ action, begin, signal }) => {
    if (action !== "click") return { tabs: [] }
    begin()
    if (takes) await new Promise((yes, no) => { setTimeout(yes, takes); signal.addEventListener("abort", () => { ends.push(signal.reason.message); no(signal.reason) }) })
    done.push(action)
    return {}
  }, { door: !known })
  const s = startServer(b, { env: { UNDERTAB_AGENT: "nova" } })
  const letIn = async () => { if (!known) { await until(() => b.knocks.list().length); await b.knocks.letIn(b.knocks.list()[0].knock, false, "OnItsOwn") } }
  /** Nothing more comes of the call that was cancelled, and the next one works. */
  const over = async (gone) => {
    assert.equal((await s.call("list")).result.isError, false)
    assert.ok(!s.lines.some((l) => JSON.parse(l).id === gone.id), "a cancelled call was answered")
    await s.stop(); await b.stop()
  }
  return { b, s, done, ends, letIn, over }
}

test("cancelled first, then let in: the click is not made", limit, async () => {
  const { b, s, done, letIn, over } = await start(false), keep = s.call("list"), gone = s.call("click", CLICK)
  await until(() => b.knocks.open.get("nova")?.waiting === 2)
  await heldUp(s, async () => { await cancel(s, gone); await letIn(); await sleep(300) }) // For the yes to get there.
  assert.equal((await keep).result.isError, false)
  await over(gone)
  assert.deepEqual([done, b.seen.map((w) => w.action)], [[], ["list", "list"]])
})

test("cancelled first, then the browser answers an agent with a key: the click is not made", limit, async () => {
  const { b, s, done, over } = await start(true)
  // The browser answers no hello until the cancellation is there.
  b.host.child.kill("SIGSTOP")
  const gone = s.call("click", CLICK)
  await sleep(200) // For the hello to be sent. Without this and the next one the test is easier to pass, never harder.
  await heldUp(s, async () => { await cancel(s, gone); b.host.child.kill("SIGCONT"); await sleep(200) })
  await over(gone)
  assert.deepEqual([done, b.seen.map((w) => w.action)], [[], ["list"]])
})

test("cancelled after the browser's first answer, before the click is written: the click is not made", limit, async () => {
  const { b, s, done, over } = await start(true), out = s.child.stdout
  b.host.child.kill("SIGSTOP")
  const gone = s.call("click", CLICK)
  await s.ask("ping"); await s.ask("ping") // After the first the server has connected, after the second its hello is written.
  // The server is held up twice. In between it reads the browser's answer, and is held up again before it writes the click.
  out.pause()
  const first = s.ask("ping", {}, "x".repeat(2_000_000)), stop = first.then(() => out.pause())
  await until(() => out.readableLength)
  const before = printed.length, second = s.ask("ping", {}, "y".repeat(2_000_000))
  await s.read()
  b.host.child.kill("SIGCONT")
  await until(() => printed.slice(before).some((text) => text.includes('"type":"welcome"')))
  await sleep(200) // For the browser's answer to get from the host to the server.
  out.resume()
  await stop
  await until(() => out.readableLength)
  await cancel(s, gone)
  out.resume()
  await second
  await over(gone)
  assert.deepEqual([done, b.seen.map((w) => w.action)], [[], ["list"]])
})

for (const known of [false, true]) {
  const who = known ? "an agent with a key" : "an agent that has just been let in"
  test(`the click of ${who} is made, then cancelled: it is not made again and not answered twice`, limit, async () => {
    const { b, s, done, letIn } = await start(known), late = s.call("click", CLICK)
    await letIn()
    await until(() => done.length)
    await cancel(s, late)
    // The answer was on its way already, or is dropped. Either is right, and never both.
    assert.equal((await s.call("list")).result.isError, false)
    assert.ok(s.lines.filter((l) => JSON.parse(l).id === late.id).length <= 1)
    assert.deepEqual([done, b.seen.map((w) => w.action)], [["click"], ["click", "list"]])
    await s.stop(); await b.stop()
  })
  test(`the click of ${who} is under way when it is cancelled: it is stopped`, limit, async () => {
    const { b, s, done, ends, letIn, over } = await start(known, 5000), gone = s.call("click", CLICK)
    await letIn()
    await until(() => b.seen.length)
    await cancel(s, gone)
    await until(() => ends.length)
    await over(gone)
    assert.deepEqual([done, ends], [[], ["cancelled by the agent"]])
  })
}
