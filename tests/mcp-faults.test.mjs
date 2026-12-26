// The MCP server when something is wrong: broken messages, no key, no browser, a client that leaves.
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test, { after } from "node:test"
import { home, key, leaks, printed, saveKey, startBrowser, startFalseHost, undertab } from "./cli.mjs"
import { startServer, until, words } from "./mcp.mjs"

const limit = { timeout: 40_000 }
const helper = await key(), other = await key()
after(() => { assert.ok(printed.length > 30); assert.deepEqual(leaks(), [], "a secret came out") })

test("broken messages get an error and never bring the server down", limit, async () => {
  const b = await startBrowser({ helper }, async () => ({ tabs: [] })), s = startServer(b)
  const expected = [
    ["{", -32700], ["nonsense", -32700], ['{"jsonrpc":"2.0","id":1,', -32700], [Buffer.from([0x7b, 0x22, 0xff, 0x22, 0x7d]), -32700], ["[".repeat(200_000), -32700], [`${"[".repeat(5000)}${"]".repeat(5000)}`, undefined],
    ["[]", -32600], ["7", -32600], ["null", -32600], ["{}", -32600], ['{"id":1,"method":"ping"}', -32600], ['{"jsonrpc":"1.0","id":1,"method":"ping"}', -32600], ['{"jsonrpc":"2.0","id":null,"method":"ping"}', -32600],
    ['{"jsonrpc":"2.0","id":1.5,"method":"ping"}', -32600], ['{"jsonrpc":"2.0","id":{},"method":"ping"}', -32600], ['[{"jsonrpc":"2.0","id":1,"method":"ping"}]', -32600], [`"${"x".repeat(9_000_000)}"`, -32600],
  ]
  for (const [text, code] of expected) {
    const n = s.stray.length
    s.raw(text); s.raw("\n")
    await until(() => s.stray.length > n)
    if (code) assert.equal(s.stray.at(-1).error.code, code, String(text).slice(0, 60))
    assert.equal(s.stray.at(-1).id, undefined)
  }
  // Named by its id when that could be read.
  for (const [text, code] of [['{"jsonrpc":"2.0","id":"q"}', -32600], ['{"jsonrpc":"2.0","id":"q","method":7}', -32600], ['{"jsonrpc":"2.0","id":"q","method":"tools/list","params":[]}', -32602], ['{"jsonrpc":"2.0","id":"q","method":"fly"}', -32602]]) assert.equal((await s.askRaw("q", text)).error.code, code, text)
  // Nobody asked, so nobody is answered.
  const n = s.lines.length
  s.raw('\n  \r\n{"jsonrpc":"2.0","id":5,"result":{}}\n{"jsonrpc":"2.0","method":"tools/call","params":{"name":"open","arguments":{"url":"https://a.example"}}}\n{"jsonrpc":"2.0","method":"notifications/fly"}\n')
  assert.equal((await s.call("list")).result.isError, false)
  assert.deepEqual([s.lines.length, b.seen.map((w) => w.action)], [n + 1, ["list"]])
  // In pieces, with Windows line ends, and with an id that JSON must escape.
  s.raw('{"jsonrpc":"2.0","id":"a\\"\\u2028'); await new Promise((r) => setTimeout(r, 50))
  assert.deepEqual((await s.askRaw('a"\u2028', '","method":"ping"}\r')).result, {})
  assert.deepEqual(await s.stop(), { code: 0, err: "", rest: "" })
  await b.stop()
})

test("an id that is still in use is not answered twice", limit, async () => {
  let go; const b = await startBrowser({ helper }, async () => { await new Promise((r) => (go = r)); return { tabs: [] } }), s = startServer(b)
  const first = s.call("list")
  await until(() => go)
  s.raw(`${JSON.stringify({ jsonrpc: "2.0", id: first.id, method: "ping" })}\n`)
  await until(() => s.stray.length)
  assert.equal(s.stray[0].error.code, -32600)
  go()
  assert.equal((await first).result.isError, false)
  await s.stop(); await b.stop()
})

test("no more than 32 calls at once, and the rest are told", limit, async () => {
  let open = []; const b = await startBrowser({ helper }, async () => { await new Promise((r) => open.push(r)); return {} }), s = startServer(b)
  const calls = Array.from({ length: 33 }, () => s.call("list")), last = await calls[32]
  assert.equal(words(last.result).code, "too_many_calls")
  await until(() => open.length === 32)
  for (const go of open) go()
  for (const c of calls.slice(0, 32)) assert.equal((await c).result.isError, false)
  await s.stop(); await b.stop()
})

test("a missing or wrong key is a result, and a new one works at once", limit, async () => {
  const b = await startBrowser({ helper }, async () => ({ tabs: [] })), file = path.join(b.dir, ".config/undertab/helper.key"), s = startServer(b)
  const code = async () => words((await s.call("list")).result).code
  assert.equal(await code(), undefined)
  fs.chmodSync(file, 0o644); assert.equal(await code(), "no_key"); fs.chmodSync(file, 0o600)
  fs.writeFileSync(file, `${helper.secret}x`); assert.equal(await code(), "no_key")
  fs.writeFileSync(file, other.secret); assert.equal(await code(), "not_signed_in")
  // It then asks to be let in, and nobody can be asked here. See `knock.test.mjs`.
  fs.rmSync(file); assert.equal(await code(), "not_now")
  saveKey(b.dir, "helper", helper.secret); assert.equal(await code(), undefined)
  // Put where it does not belong, it is not repeated.
  assert.equal((await s.ask(helper.secret)).error.code, -32601)
  assert.equal((await s.ask("tools/list", { _meta: { "io.modelcontextprotocol/clientCapabilities": helper.secret } })).error.code, -32602)
  assert.equal((await s.ask("initialize", { protocolVersion: helper.secret, _meta: undefined })).error.code, -32601)
  await s.stop()
  const wrong = startServer(b, { args: ["mcp"], env: { UNDERTAB_KEY_FILE: helper.secret } })
  assert.equal(words((await wrong.call("list")).result).code, "no_key")
  await wrong.stop(); await b.stop()
})

test("it does not start without knowing who it is for, or with the key where the client is", limit, async () => {
  const dir = home(), run = (args, env = {}) => undertab(args, { dir, env })
  for (const [args, env] of [[["mcp"]], [["--agent", "Not A Name", "mcp"]], [["--agent", "helper", "--key-file", "-", "mcp"]], [["--agent", helper.secret, "mcp"]], [["--agent", "helper", "mcp", helper.secret]], [["mcp"], { UNDERTAB_AGENT: helper.secret }]]) {
    const r = await run(args, env)
    assert.deepEqual([r.code, r.out], [2, ""], JSON.stringify(args))
    assert.ok(r.err.length > 10)
  }
})

test("with no browser, every way ends within five seconds and never as a success", limit, async () => {
  const b = await startBrowser({ helper }, async ({ begin }) => { begin(); return new Promise(() => {}) }), s = startServer(b)
  const under = [s.call("submit", { tab: 1, ref: "e1" }), s.call("read", { tab: 1 }), s.call("submit", { tab: 1, ref: "e2" })]
  await until(() => b.seen.length === 2)
  b.kill()
  const began = Date.now(), results = (await Promise.all(under)).map((m) => m.result)
  assert.ok(Date.now() - began < 5000)
  assert.deepEqual(results.map((r) => [r.isError, words(r).code, words(r).text.includes("result is unknown")]), [[true, "lost", true], [true, "lost", true], [true, "unreachable", false]])
  const silent = await startFalseHost(helper.secret, () => {}), closing = await startFalseHost(helper.secret, (_, __, socket) => socket.destroy()), late = await startFalseHost(helper.secret, (m, reply) => { if (m.type === "hello") reply({ v: 3, type: "welcome", session: "a b" }) })
  for (const f of [b, silent, closing, late]) {
    const t = f === b ? s : startServer(f), at = Date.now(), { result } = await t.call("open", { url: "https://shop.example/" })
    assert.deepEqual([result.isError, words(result).code], [true, "unreachable"])
    assert.ok(Date.now() - at < 5000 && words(result).ours.includes("Nothing was carried out"))
    await t.stop()
  }
  for (const f of [silent, closing, late]) f.stop()
})

test("only reading is tried again when the session has ended", limit, async () => {
  for (const [name, args, times] of [["read", { tab: 1 }, 2], ["click", { tab: 1, ref: "e1" }, 1]]) {
    const f = await startFalseHost(helper.secret, (m, reply) => reply(m.type === "hello" ? { v: 3, type: "welcome", session: "abc" } : { v: 3, type: "result", seq: 1, ok: false, error: { code: "session_expired", message: "", sent: false } })), s = startServer(f)
    assert.equal(words((await s.call(name, args)).result).code, "session_expired")
    assert.equal(f.got.filter((m) => m.type === "call").length, times)
    await s.stop(); f.stop()
  }
})

test("when the client leaves, the server ends at once and what is under way is cancelled", limit, async () => {
  const why = [], b = await startBrowser({ helper }, async ({ signal }) => new Promise((_, no) => signal.addEventListener("abort", () => { why.push(signal.reason.message); no(signal.reason) })))
  for (const leave of [(s) => s.child.stdin.end(), (s) => s.child.kill("SIGTERM"), (s) => { s.child.stdout.destroy(); s.ask("server/discover") }]) {
    const s = startServer(b), n = b.seen.length
    void s.call("wait", { tab: 1, for: "load" })
    await until(() => b.seen.length > n)
    const at = Date.now()
    leave(s)
    await s.exit
    assert.ok(Date.now() - at < 2000)
    await until(() => why.length > n)
    assert.equal(why.at(-1), "the client has left")
  }
  await b.stop()
})

test("a subscription is taken, though nothing ever changes, and ends with the server or the client", limit, async () => {
  const b = await startBrowser({ helper }, async () => ({})), s = startServer(b), listening = s.ask("subscriptions/listen", { notifications: { toolsListChanged: true } }, "sub")
  void s.ask("subscriptions/listen", { notifications: {} }, "gone")
  await until(() => s.notes.length === 2)
  assert.deepEqual(s.notes[0], { jsonrpc: "2.0", method: "notifications/subscriptions/acknowledged", params: { _meta: { "io.modelcontextprotocol/subscriptionId": "sub" }, notifications: {} } })
  s.tell("notifications/cancelled", { requestId: "gone" })
  await s.stop()
  assert.equal((await listening).result.resultType, "complete")
  assert.ok(!s.lines.some((l) => JSON.parse(l).id === "gone"))
  await b.stop()
})
