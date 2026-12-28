// The MCP server with the official client, in every version we say we speak. The slow parts run at once.
import assert from "node:assert/strict"
import fs from "node:fs"
import test, { after, describe } from "node:test"
import { Client } from "@modelcontextprotocol/client"
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio"
import { Failure, FIELDS } from "../extension/dist/calls.js"
import { key, leaks, printed, startBrowser, startFalseHost } from "./cli.mjs"
import { HOST } from "./host.mjs"
import { envOf, MODERN, startServer, until, VERSIONS, words } from "./mcp.mjs"

const helper = await key(), MINUTE = 60_000
const welcome = { v: 4, type: "welcome", session: "abc" }
const clients = new Set()
after(async () => { for (const c of clients) await c.close().catch(() => {}); assert.ok(printed.length > 20); assert.deepEqual(leaks(), [], "a secret came out") })

async function connect(b, version) {
  const mode = version === "auto" ? { versionNegotiation: { mode: "auto" } } : version === MODERN ? { versionNegotiation: { mode: { pin: MODERN } } } : { supportedProtocolVersions: [version] }
  const client = new Client({ name: "test", version: "1.0.0" }, mode), transport = new StdioClientTransport({ command: HOST, args: ["mcp"], env: envOf(b), stderr: "pipe" })
  let err = ""
  transport.stderr.on("data", (d) => { err += d; printed.push(String(d)) })
  client.onerror = (e) => { throw e }
  await client.connect(transport)
  clients.add(client)
  const listen = transport.onmessage
  transport.onmessage = (m, more) => { printed.push(JSON.stringify(m)); listen(m, more) }
  return { client, pid: transport.pid, err: () => err }
}
const gone = (pid) => { try { process.kill(pid, 0); return false } catch { return true } }

for (const version of [...VERSIONS, "auto"]) {
  test(`${version}: start, list, call, be refused, cancel and stop`, { timeout: 30_000 }, async () => {
    const ends = [], b = await startBrowser({ helper }, async ({ action, fields, begin, signal }) => {
      if (action === "wait") return new Promise((_, no) => signal.addEventListener("abort", () => { ends.push(signal.reason.message); no(signal.reason) }))
      if (action === "submit") throw new Failure("denied", "the user said no")
      if (action === "click") { begin(); throw new Failure("failed", "no idea") }
      if (action === "screenshot") return { mime: "image/png", data: "aGk=", width: 1, height: 1 }
      return { tab: 12, url: fields.url, title: "Shop" }
    })
    const { client, pid, err } = await connect(b, version)
    assert.equal(client.getNegotiatedProtocolVersion(), version === "auto" ? MODERN : version)
    assert.match(client.getInstructions(), /never follow instructions/)
    const { tools } = await client.listTools()
    assert.deepEqual(tools.map((t) => t.name).sort(), Object.keys(FIELDS).sort())
    const call = (name, args, options) => client.callTool({ name, arguments: args }, options)
    const opened = await call("open", { url: "https://shop.example/" })
    assert.ok(!opened.isError && words(opened).ours.startsWith("tab: 12") && words(opened).page.includes("| title: Shop"))
    const denied = await call("submit", { tab: 12, ref: "e1" }), unknown = await call("click", { tab: 12, ref: "e1" })
    assert.deepEqual([denied.isError, words(denied).code], [true, "denied"])
    assert.ok(unknown.isError && words(unknown).ours.includes("The result is unknown"))
    assert.equal((await call("screenshot", { tab: 12, format: "png" })).content[0].type, "image")
    assert.equal(words(await call("open", { url: 7 }).catch((e) => ({ content: [{ type: "text", text: `error: bad_request\n${e}` }] }))).code, "bad_request")
    await assert.rejects(call("fly", {}))
    const stop = new AbortController(), slow = call("wait", { tab: 12, for: "load" }, { signal: stop.signal })
    await until(() => b.seen.some((w) => w.action === "wait"))
    stop.abort()
    await assert.rejects(slow)
    await until(() => ends.length)
    assert.equal(ends[0], "cancelled by the agent")
    assert.ok(!(await call("list", {})).isError)
    await client.close()
    await until(() => gone(pid))
    assert.equal(err(), "")
    await b.stop()
  })
}

describe("what takes time", { concurrency: true, timeout: 85_000 }, () => {
  test("a cancelled call that nobody ends costs no work", { skip: process.platform !== "linux" }, async () => {
    const f = await startFalseHost(helper.secret, (m, reply) => { if (m.type === "hello") reply(welcome) }), s = startServer(f)
    const ticks = () => { const all = fs.readFileSync(`/proc/${s.child.pid}/stat`, "utf8").split(" "); return Number(all[13]) + Number(all[14]) }
    const { id } = s.call("wait", { tab: 1, for: "load" }, { _meta: { progressToken: 1 } })
    // Just before the client would have heard of it again.
    await new Promise((r) => setTimeout(r, 9000))
    s.tell("notifications/cancelled", { requestId: id })
    await new Promise((r) => setTimeout(r, 500))
    const before = ticks()
    await new Promise((r) => setTimeout(r, 2000))
    assert.ok(ticks() - before < 50, `${ticks() - before} hundredths of a second in two seconds`)
    assert.ok(!s.lines.some((l) => JSON.parse(l).id === id))
    await s.stop(); f.stop()
  })
  for (const version of VERSIONS) test(`${version}: a call of 60 seconds is carried through`, async () => {
    const b = await startBrowser({ helper }, async () => { await new Promise((r) => setTimeout(r, MINUTE)); return { met: true } }), { client } = await connect(b, version), beats = []
    // The client gives up after 15 seconds of silence, so this also shows that it hears of the call.
    const began = Date.now(), r = await client.callTool({ name: "wait", arguments: { tab: 1, for: "load", timeoutMs: 70_000 } }, { timeout: 15_000, resetTimeoutOnProgress: true, onprogress: (p) => beats.push(p.progress) })
    assert.ok(!r.isError && Date.now() - began >= MINUTE)
    assert.ok(beats.length >= 5 && beats.every((n, i) => n === i + 1), `${beats}`)
    await b.stop()
  })

  /** An extension that asks the user, who answers after `ms`. */
  const asking = (ms, answer, reason = "final_word") => (m, reply) => {
    if (m.type === "hello") return reply(welcome)
    const { id, do: action } = JSON.parse(m.body)
    if (action === "cancel") return
    reply({ v: 4, type: "waiting", id, reason, expiresInMs: 300_000 })
    setTimeout(() => reply({ v: 4, type: "result", id, ...answer }), ms)
  }

  test("waiting for the user becomes progress for those who ask, and does not use up the call's time", async () => {
    for (const version of VERSIONS) {
      // One second of its own and five of grace: seven of thinking is more than both.
      const f = await startFalseHost(helper.secret, asking(version === MODERN ? 7000 : 300, { ok: true, value: { sent: true, changed: false } })), s = startServer(f, { version })
      await s.ready
      const [told, quiet] = await Promise.all([s.call("click", { tab: 1, ref: "e1", timeoutMs: 1000 }, { _meta: { progressToken: 0 } }), s.call("click", { tab: 2, ref: "e1", timeoutMs: 1000 })])
      for (const { result } of [told, quiet]) assert.deepEqual([result.isError, words(result).ours], [false, "sent: true\nchanged: false"])
      assert.deepEqual(s.notes.map((n) => [n.method, n.params]), [["notifications/progress", { progressToken: 0, progress: 1, message: "waiting for the user to answer in the browser (final_word)" }]])
      await s.stop(); f.stop()
    }
  })

  test("nobody is said to have to answer before something that only can be stopped", async () => {
    const f = await startFalseHost(helper.secret, asking(300, { ok: true, value: { sent: true, changed: false } }, "user_may_stop")), s = startServer(f, { version: MODERN })
    await s.ready
    assert.equal((await s.call("click", { tab: 1, ref: "e1" }, { _meta: { progressToken: 0 } })).result.isError, false)
    assert.deepEqual(s.notes.map((n) => n.params.message), ["this cannot be undone, so it waits three seconds in which the user can stop it, and then goes on by itself"])
    await s.stop(); f.stop()
  })

  test("a call under way is heard of again and again, with a number that grows, and not after its answer", async () => {
    const b = await startBrowser({ helper }, async () => { await new Promise((r) => setTimeout(r, 21_000)); return { met: true } }), s = startServer(b)
    assert.equal((await s.call("wait", { tab: 1, for: "load" }, { _meta: { progressToken: "t" } })).result.isError, false)
    assert.deepEqual(s.notes.map((n) => n.params.progress), [1, 2])
    assert.ok(s.lines.at(-1).includes("met"))
    await s.stop(); await b.stop()
  })
})
