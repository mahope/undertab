// Every connection is closed again, by the host and by the MCP server, also when it ends badly. Counted in /proc.
import assert from "node:assert/strict"
import fs from "node:fs"
import net from "node:net"
import test, { after } from "node:test"
import { key, startBrowser, startFalseHost } from "./cli.mjs"
import { connect, endAll, startHost } from "./host.mjs"
import { startServer, until, words } from "./mcp.mjs"

const limit = { timeout: 60_000, skip: process.platform !== "linux" && "counts the open descriptors in /proc" }
const helper = await key()
after(endAll)

const open = (child) => fs.readdirSync(`/proc/${child.pid}/fd`).length
const back = (child, count) => until(() => open(child) === count)

test("the host closes what every client leaves behind", limit, async () => {
  const host = await startHost()
  const port = JSON.parse(await host.browser.next()).ready.port
  /** The next request. What is said about clients that have left is passed over. */
  const next = async () => { for (;;) { const m = JSON.parse(await host.browser.next()); if (!("gone" in m)) return m } }
  const echo = async (client) => {
    client.send("1")
    const seen = await next()
    host.send(`{"client":${seen.client},"response":1}`)
    assert.equal(String(await client.replies.next()), "1")
  }
  const first = await connect(port)
  await echo(first)
  const one = open(host.child)
  first.socket.destroy()
  const none = one - 1
  await back(host.child, none)

  for (let i = 0; i < 40; i++) {
    const answered = await connect(port)
    await echo(answered)
    answered.socket.destroy()
    // Gone at once, and gone in the middle of a message.
    const silent = await connect(port), half = await connect(port)
    half.socket.write(Buffer.from([9, 0, 0, 0, 0x31]))
    silent.socket.destroy()
    half.socket.destroy()
    // Refused, which ends the stream from the host's side first.
    const big = await connect(port)
    big.send(Buffer.alloc(1024 * 1024 + 1, 0x20))
    assert.equal(JSON.parse(await big.replies.next()).error.code, "request_too_large")
    assert.equal(await big.replies.next(), null)
    big.socket.destroy()
  }
  await back(host.child, none)

  // More than the host takes at once: the rest are closed as they come.
  const many = await Promise.all(Array.from({ length: 70 }, () => connect(port)))
  await back(host.child, none + 64)
  for (const client of many) client.socket.destroy()
  await back(host.child, none)

  host.child.stdin.end()
  assert.equal((await host.exit).code, 0)
})

test("the MCP server closes its connection after every call", limit, async () => {
  const b = await startBrowser({ helper }, async () => ({ tabs: [] })), s = startServer(b)
  const list = async (server) => assert.equal((await server.call("list")).result.isError, false)
  await list(s)
  // The answer is written after the connection has been closed.
  const none = open(s.child)
  for (let i = 0; i < 50; i++) await list(s)
  for (let i = 0; i < 4; i++) await Promise.all(Array.from({ length: 32 }, () => list(s)))
  assert.equal(open(s.child), none)
  await s.stop(); await b.stop()

  // A host that hangs up, and one whose session has ended, where reading is tried once more on a new connection.
  const closing = await startFalseHost(helper.secret, (_, __, socket) => socket.destroy())
  const expired = await startFalseHost(helper.secret, (m, reply) => reply(m.type === "hello" ? { v: 4, type: "welcome", session: "abc" } : { v: 4, type: "result", seq: 1, ok: false, error: { code: "session_expired", message: "", sent: false } }))
  for (const [host, code] of [[closing, "unreachable"], [expired, "session_expired"]]) {
    const server = startServer(host), call = async () => assert.equal(words((await server.call("read", { tab: 1 })).result).code, code)
    await call()
    const count = open(server.child)
    for (let i = 0; i < 40; i++) await call()
    assert.equal(open(server.child), count, code)
    await server.stop()
    host.stop()
  }

  // Nobody at the port.
  const gone = await startFalseHost(helper.secret, () => {})
  const spare = net.createServer()
  await new Promise((ok) => spare.listen(0, "127.0.0.1", ok))
  fs.writeFileSync(gone.portFile, `${spare.address().port}\n`)
  await new Promise((ok) => spare.close(ok))
  const server = startServer(gone), call = async () => assert.equal(words((await server.call("read", { tab: 1 })).result).code, "unreachable")
  await call()
  const count = open(server.child)
  for (let i = 0; i < 40; i++) await call()
  assert.equal(open(server.child), count, "nobody at the port")
  await server.stop()
  gone.stop()
})
