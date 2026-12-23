// The host against a fake browser. Needs no browser, so it runs in CI and on Windows.
import assert from "node:assert/strict"
import fs from "node:fs"
import test, { after } from "node:test"
import { ORIGIN, connect, endAll, frame, startHost } from "./host.mjs"

const MIB = 1024 * 1024
const limit = { timeout: 20_000 }
after(endAll)

async function ready() {
  const host = await startHost()
  const first = JSON.parse(await host.browser.next())
  /** The next request. What is said about clients that have left is kept apart. */
  const gone = []
  const next = async () => {
    for (;;) {
      const seen = await host.browser.next(), left = seen && /^\{"gone":(\d+)\}$/.exec(seen.toString("latin1"))
      if (!left) return seen
      gone.push(Number(left[1]))
    }
  }
  return { ...host, browser: { next }, all: host.browser, gone, port: first.ready.port }
}
const refusal = async (client) => { const m = JSON.parse(await client.replies.next()); assert.deepEqual([m.v, m.type, m.ok, m.error.sent, typeof m.error.message], [1, "result", false, false, "string"]); return m.error.code }
const stop = async (host) => { host.child.stdin.end(); return host.exit }

/** Sends `body` from a client, answers it unchanged as the browser would, returns the reply. */
async function echo(host, client, body) {
  client.send(body)
  const seen = await host.browser.next()
  const text = seen.toString("utf8")
  const id = JSON.parse(text).client
  assert.equal(text, `{"client":${id},"request":${body}}`)
  host.send(`{"client":${id},"response":${body}}`)
  return (await client.replies.next()).toString("utf8")
}

test("one byte, non-ASCII and line-ending bytes come back unchanged", limit, async () => {
  const host = await ready(), client = await connect(host.port)
  for (const body of ["1", '"æøå ÆØÅ 🦊 👩‍👩‍👧"', '"\\r\\n\\u001a"', "[1,\r\n2,\n3]"]) assert.equal(await echo(host, client, body), body)
  // Lengths whose bytes are 0x0a, 0x0d and 0x1a: a stream in text mode would change them.
  for (const n of [0x0a, 0x0d, 0x1a, 0x0a0d, 0x0d0a, 0x1a1a]) {
    const body = JSON.stringify("x".repeat(n - 2))
    assert.equal(Buffer.byteLength(body), n)
    assert.equal(await echo(host, client, body), body)
  }
  client.socket.destroy()
  assert.equal((await stop(host)).code, 0)
})

test("exactly 1 MiB reaches the browser and one byte more is refused", limit, async () => {
  const host = await ready(), client = await connect(host.port)
  const envelope = '{"client":1,"request":}'.length
  const fits = JSON.stringify("x".repeat(MIB - envelope - 2))
  client.send(fits)
  assert.equal((await host.browser.next()).length, MIB)
  client.send(JSON.stringify("x".repeat(MIB - envelope - 1)))
  assert.equal(await refusal(client), "request_too_large")
  assert.equal(await echo(host, client, "2"), "2")
  client.send(Buffer.alloc(MIB + 1, 0x20))
  assert.equal(await refusal(client), "request_too_large")
  assert.equal(await client.replies.next(), null)
  assert.equal((await stop(host)).code, 0)
})

test("a 20 MiB answer from the browser arrives whole", limit, async () => {
  const host = await ready(), client = await connect(host.port)
  client.send("1")
  await host.browser.next()
  const big = JSON.stringify("æ".repeat(10 * MIB))
  host.send(`{"client":1,"response":${big}}`)
  assert.ok((await client.replies.next()).equals(Buffer.from(big)))
  assert.equal((await stop(host)).code, 0)
})

test("answers go to the client that asked, in any order", limit, async () => {
  const host = await ready()
  const clients = await Promise.all(Array.from({ length: 8 }, () => connect(host.port)))
  const rounds = 50
  clients.forEach((c, i) => { for (let n = 0; n < rounds; n++) c.send(`{"from":${i},"n":${n}}`) })
  const seen = []
  for (let k = 0; k < clients.length * rounds; k++) seen.push(JSON.parse(await host.browser.next()))
  for (const m of seen.reverse()) host.send(JSON.stringify({ client: m.client, response: m.request }))
  for (const [i, c] of clients.entries())
    for (let n = rounds - 1; n >= 0; n--) assert.deepEqual(JSON.parse(await c.replies.next()), { from: i, n })
  assert.equal((await stop(host)).code, 0)
})

test("a client that does not read does not hold up the others", limit, async () => {
  const host = await ready(), slow = await connect(host.port), quick = await connect(host.port)
  slow.socket.pause()
  slow.send("1")
  const id = JSON.parse(await host.browser.next()).client
  for (let i = 0; i < 8; i++) host.send(`{"client":${id},"response":"${"x".repeat(4 * MIB)}"}`)
  assert.equal(await echo(host, quick, "2"), "2")
  slow.socket.destroy()
  assert.equal(await echo(host, quick, "3"), "3")
  assert.equal((await stop(host)).code, 0)
})

test("a client cannot write the envelope and broken JSON never reaches the browser", limit, async () => {
  const host = await ready(), client = await connect(host.port)
  for (const bad of ['1,"client":2', "1}", "{", "", Buffer.from([0x22, 0xff, 0x22])]) {
    client.send(bad)
    assert.equal(await refusal(client), "invalid_json")
  }
  assert.equal(await echo(host, client, "1"), "1")
  assert.equal((await stop(host)).code, 0)
})

test("a client that leaves mid-message or before its answer does no harm", limit, async () => {
  const host = await ready(), half = await connect(host.port), gone = await connect(host.port), stays = await connect(host.port)
  half.socket.end(frame('"half"').subarray(0, 6))
  gone.send("1")
  const id = JSON.parse(await host.browser.next()).client
  gone.socket.destroy()
  host.send(`{"client":${id},"response":1}`)
  assert.equal(await echo(host, stays, "2"), "2")
  assert.equal((await stop(host)).code, 0)
})

test("the extension hears that a client has left, after everything it asked for", limit, async () => {
  const host = await ready(), stays = await connect(host.port), leaves = await connect(host.port)
  leaves.send("1"); leaves.send("2")
  leaves.socket.end()
  const seen = []
  for (let i = 0; i < 3; i++) seen.push((await host.all.next()).toString())
  assert.deepEqual(seen, ['{"client":2,"request":1}', '{"client":2,"request":2}', '{"gone":2}'])
  assert.equal(await echo(host, stays, "3"), "3")
  assert.equal((await stop(host)).code, 0)
})

test("the port is left in a file for as long as the host runs", limit, async () => {
  const host = await ready()
  assert.equal(fs.readFileSync(host.portFile, "utf8"), `${host.port}\n`)
  // Another browser has started since.
  const second = await startHost(undefined, host.portFile), port = JSON.parse(await second.browser.next()).ready.port
  await stop(host)
  assert.equal(fs.readFileSync(host.portFile, "utf8"), `${port}\n`)
  await stop(second)
  assert.equal(fs.existsSync(host.portFile), false)
})

test("the port closing ends the host and every client's connection", limit, async () => {
  const host = await ready(), client = await connect(host.port)
  client.send("1")
  await host.browser.next()
  const { code, stderr } = await stop(host)
  assert.deepEqual({ code, stderr }, { code: 0, stderr: "" })
  assert.equal(await client.replies.next(), null)
})

test("a message cut off or over the limit ends the host with an error", limit, async () => {
  const cut = await ready()
  cut.child.stdin.end(frame('"cut off"').subarray(0, 7))
  const first = await cut.exit
  assert.equal(first.code, 3)
  assert.match(first.stderr, /input ended 7 bytes into a message/)
  const large = await ready()
  const head = Buffer.alloc(4); head.writeUInt32LE(64 * MIB + 1)
  large.child.stdin.end(head)
  const second = await large.exit
  assert.equal(second.code, 3)
  assert.match(second.stderr, /over the limit/)
})

test("only our own extension may start the host", limit, async () => {
  for (const args of [[], [ORIGIN.replace(/.\/$/, "x/")]]) assert.equal((await (await startHost(args)).exit).code, 2)
})
