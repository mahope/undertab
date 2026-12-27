// The extension's side of the protocol, without a host or a browser.
import assert from "node:assert/strict"
import test from "node:test"
import { Calls, Failure } from "../extension/dist/calls.js"
import { newSecret } from "../extension/dist/keys.js"
import { HELLO, signed } from "./client.mjs"

const a = await newSecret(), b = await newSecret()
const turn = () => new Promise((r) => setTimeout(r, 50))

/** The protocol with `run` in place of the browser, and everything it answers. */
function start(run = async ({ fields }) => fields) {
  const answers = [], done = []
  const calls = new Calls((client, m) => {
    if (JSON.stringify(m).length > 1e6) throw new Error("too large")
    answers.push({ client, ...m })
  }, async (id) => ({ a: a.key, b: b.key })[id], async (work) => { done.push(work.action); return run(work) })
  const s = {
    calls, answers, done,
    async hello(client = 1) { await calls.receive({ client, request: HELLO }); return answers.at(-1).session },
    /** Sends what `make` gives and returns the answer to it, if there is one at once. */
    async send(request, client = 1) { const n = answers.length; await Promise.race([calls.receive({ client, request }), new Promise((r) => setTimeout(r, 200))]); return answers[n] },
  }
  return s
}
const code = (m) => m?.error?.code

/** `signed` with exactly the given fields, so nothing undefined is sent. */
const exact = (secret, fields) => JSON.parse(JSON.stringify(signed(secret, fields)))

test("a signed call is carried out, and its answer has its id", async () => {
  const s = start(), session = await s.hello()
  assert.match(session, /^[A-Za-z0-9_-]{22}$/)
  assert.deepEqual(await s.send(exact(a.secret, { session, body: { id: "7", do: "open", url: "https://shop.example/" } })), { client: 1, v: 4, type: "result", id: "7", ok: true, value: { url: "https://shop.example/" } })
})

test("nobody is let in without the right key, and never twice with the same count", async () => {
  const s = start(), session = await s.hello(), body = { id: "1", do: "list" }
  for (const [what, request] of Object.entries({
    "wrong key": exact(b.secret, { session, body }),
    "unknown agent": exact(a.secret, { session, body, agent: "c" }),
    "changed body": { ...exact(a.secret, { session, body }), body: '{"id":"1","do":"close","tab":1}' },
    "changed count": { ...exact(a.secret, { session, body }), seq: 2 },
    "no signature": { ...exact(a.secret, { session, body }), mac: "" },
  })) assert.deepEqual([code(await s.send(request)), s.answers.at(-1).id], ["not_signed_in", undefined], what)
  assert.deepEqual(s.done, [])
  const good = exact(a.secret, { session, body, seq: 5 })
  assert.equal((await s.send(good)).ok, true)
  assert.equal(code(await s.send(good)), "not_signed_in")
  assert.equal(code(await s.send(exact(a.secret, { session, seq: 4, body: { id: "2", do: "list" } }))), "not_signed_in")
  assert.deepEqual(s.done, ["list"])
})

test("a call from an old session, another connection or before hello is not carried out", async () => {
  const s = start(), body = { id: "1", do: "list" }, first = await s.hello(1), other = await s.hello(2)
  assert.equal(code(await s.send(exact(a.secret, { session: other, body }), 1)), "session_expired")
  assert.equal(code(await s.send(exact(a.secret, { session: first, body }), 3)), "session_expired")
  const second = await s.hello(1)
  assert.notEqual(first, second)
  assert.equal(code(await s.send(exact(a.secret, { session: first, body }), 1)), "session_expired")
  s.calls.end()
  assert.equal(code(await s.send(exact(a.secret, { session: second, body }), 1)), "session_expired")
  assert.deepEqual(s.done, [])
})

test("another version is told which one works", async () => {
  const s = start()
  for (const m of [{ v: 1, type: "hello" }, { do: "open", url: "https://shop.example/" }, 1, null, [], "x"]) {
    const { error } = await s.send(m)
    assert.deepEqual([error.code, error.supported], ["unsupported_version", [4]])
  }
})

test("fields nobody knows are refused, outside the signature and in it", async () => {
  const s = start(), session = await s.hello(), send = (body, more) => s.send(exact(a.secret, { session, seq: ++n, body, ...more }))
  let n = 0
  assert.equal(code(await s.send({ ...HELLO, agent: "a" })), "bad_request")
  assert.equal(code(await send({ id: "x", do: "list" }, { approved: true })), "bad_request")
  const at = { tab: 1, ref: "e1" }
  const bad = [
    "{", "1", "null", "[]", { id: undefined, do: "list" }, { id: "", do: "list" }, { id: 1, do: "list" }, { id: "x".repeat(65), do: "list" },
    { do: "fly" }, { do: "toString" }, { do: "__proto__" }, { do: "Receive" }, { do: "receive" }, { do: 1 }, { do: "list", approved: true }, { do: "list", tab: 1 }, { do: "open" }, { do: "open", url: "https://shop.example/", find: "" }, { do: "open", url: 1 },
    { do: "list", timeoutMs: 999 }, { do: "list", timeoutMs: 600_001 }, { do: "list", timeoutMs: "5000" }, { do: "list", timeoutMs: null },
    { do: "close" }, { do: "close", tab: "1" }, { do: "close", tab: 0 }, { do: "close", tab: 1.5 }, { do: "handoff", tab: 1, message: "x".repeat(501) },
    ...[999, 3_600_001, 1000.5, "5000", null].flatMap((patienceMs) => [{ do: "handoff", tab: 1, message: "x", patienceMs }, { do: "wait", tab: 1, for: "user", patienceMs }]), { do: "wait", tab: 1, for: "load", patienceMs: 5000 }, { do: "list", patienceMs: 5000 },
    { do: "click", tab: 1 }, { do: "click", ...at, selector: "#a" }, { do: "click", ...at, frame: "f1" }, { do: "click", ...at, ask: 1 }, { do: "click", ...at, position: { x: 1 } }, { do: "click", ...at, position: { x: 1, y: 1, z: 1 } },
    { do: "fill", ...at }, { do: "select", ...at, options: [] }, { do: "select", ...at, options: [1] }, { do: "check", ...at, checked: "true" }, { do: "wait", tab: 1 }, { do: "wait", tab: 1, for: "ever" }, { do: "wait", tab: 1, for: { selector: "#a", text: "b" } },
    { do: "screenshot", tab: 1, format: "gif" }, { do: "upload", ...at, files: [{ name: "a", mime: "text/plain" }] },
    ...[{ name: "../a" }, { name: "c:\\a" }, { name: "" }, { mime: "b" }, { data: "a" }, { data: "a b=" }].map((wrong) => ({ do: "upload", ...at, files: [{ name: "a", mime: "text/plain", data: "", ...wrong }] })),
    { do: "download", tab: 1 }, { do: "download", ...at, url: "https://shop.example/a" }, { do: "cancel" },
    ...[[], {}, "x", [{}], [{ do: "list" }], [{ do: "open", url: "https://shop.example/" }], [{ do: "steps", steps: [{ do: "click", ref: "e1" }] }], [{ do: "handoff", message: "x" }], [{ do: "upload", ref: "e1", files: [] }], [{ do: "wait", for: "user" }],
      [{ do: "click" }], [{ do: "click", ref: "e1", tab: 2 }], [{ do: "click", ref: "e1", timeoutMs: 2000 }], [{ do: "click", ref: "e1", approved: true }], [{ do: "click", ref: "e1" }, { do: "fill", ref: "e1" }], [{ do: "constructor" }], Array(51).fill({ do: "click", ref: "e1" })].map((steps) => ({ do: "steps", tab: 1, steps })),
    { do: "steps", steps: [{ do: "click", ref: "e1" }] }, { do: "read", tab: 1, find: "" }, { do: "read", tab: 1, find: "x".repeat(201) }, { do: "read", tab: 1, full: "yes" },
  ]
  for (const [i, body] of bad.entries()) assert.equal(code(await send(typeof body === "string" ? body : { id: `b${i}`, ...body })), "bad_request", JSON.stringify(body))
  assert.deepEqual(s.done, [])
  const good = [
    { do: "list" }, { do: "list", timeoutMs: 1000 }, { do: "close", tab: 1 }, { do: "handoff", tab: 1, message: "x" }, { do: "read", tab: 1 }, { do: "read", tab: 1, frame: "f1" }, { do: "wait", tab: 1, for: "load" }, { do: "wait", tab: 1, for: { text: "b", frame: "f1" } },
    { do: "handoff", tab: 1, message: "x", patienceMs: 1000 }, { do: "wait", tab: 1, for: "user", patienceMs: 3_600_000 },
    { do: "screenshot", tab: 1, format: "png" }, { do: "fill", ...at, text: "" }, { do: "select", ...at, options: ["a", ""] }, { do: "check", ...at, checked: false }, { do: "click", tab: 1, selector: "#a", frame: "f1", position: { x: 1, y: 2.5 } }, { do: "submit", ...at },
    { do: "upload", ...at, files: [{ name: "a", mime: "text/plain", data: "YQ==" }] }, { do: "download", ...at }, { do: "download", tab: 1, selector: "#a" }, { do: "download", tab: 1, url: "https://shop.example/a" }, { do: "script", tab: 1, code: "1" },
    { do: "read", tab: 1, find: "a", full: true }, { do: "steps", tab: 1, steps: [{ do: "fill", ref: "e1", text: "" }, { do: "wait", for: "load" }, { do: "check", selector: "#a", frame: "f1", checked: true }] }, { do: "steps", tab: 1, steps: Array(50).fill({ do: "click", ref: "e1" }) },
  ]
  for (const [i, body] of good.entries()) assert.equal((await send({ id: `g${i}`, ...body })).ok, true, JSON.stringify(body))
  assert.equal(code(await send({ id: "g0", do: "list" })), "bad_request", "an id is used once")
})

test("a call that takes too long is given up, and says whether it had begun", async () => {
  const s = start(async (work) => { if (work.fields.url) work.begin(); await new Promise((_, no) => work.signal.addEventListener("abort", () => no(work.signal.reason))) })
  const session = await s.hello()
  void s.send(exact(a.secret, { session, seq: 1, body: { id: "begun", do: "open", url: "x", timeoutMs: 1000 } }))
  void s.send(exact(a.secret, { session, seq: 2, body: { id: "not", do: "list", timeoutMs: 1000 } }))
  await new Promise((r) => setTimeout(r, 1200))
  const by = Object.fromEntries(s.answers.map((m) => [m.id, m.error]))
  assert.deepEqual([by.begun.code, by.begun.sent, by.not.code, by.not.sent], ["timeout", true, "timeout", false])
})

test("steps that end before the last say how far they got", async () => {
  const s = start(async (work) => { work.progress = { done: 1, of: 3, unsure: true }; work.begin(); throw new Failure("not_found", "step 2 of 3, click: element not found") }), session = await s.hello()
  const { error } = await s.send(exact(a.secret, { session, body: { id: "1", do: "steps", tab: 1, steps: Array(3).fill({ do: "click", ref: "e1" }) } }))
  assert.deepEqual([error.code, error.sent, error.steps], ["not_found", true, { done: 1, of: 3, unsure: true }])
})

test("steps that went on after a failure say what became of each", async () => {
  const progress = { done: 1, of: 6, unsure: false, failed: [{ step: 2, code: "not_found" }, { step: 4, code: "not_kept" }], also: [3], skipped: [5, 6] }
  const s = start(async (work) => { work.progress = progress; work.begin(); throw new Failure("not_found", "step 2 of 6, fill: element not found; step 4 of 6, select: not kept") }), session = await s.hello()
  const { error } = await s.send(exact(a.secret, { session, body: { id: "1", do: "steps", tab: 1, steps: Array(6).fill({ do: "click", ref: "e1" }) } }))
  assert.deepEqual([error.code, error.sent, error.steps], ["not_found", true, progress])
})

test("a call that is cut off after a failure accounts for the steps that were left", async () => {
  const s = start(async (work) => { work.progress = { done: 1, of: 7, unsure: false, failed: [{ step: 2, code: "not_found" }], also: [3], skipped: [4], begun: 5 }; work.begin(); await new Promise(() => {}) }), session = await s.hello()
  void s.send(exact(a.secret, { session, body: { id: "long", do: "steps", tab: 1, steps: Array(7).fill({ do: "click", ref: "e1" }) } }))
  await turn()
  await s.send(exact(a.secret, { session, seq: 2, body: { id: "c", do: "cancel", call: "long" } }))
  const { error } = s.answers.find((m) => m.id === "long")
  assert.deepEqual([error.code, error.steps], ["cancelled", { done: 1, of: 7, unsure: false, failed: [{ step: 2, code: "not_found" }], also: [3], skipped: [4, 6, 7], begun: 5 }])
})

test("an agent can cancel its own calls from another connection, and nobody else's", async () => {
  let late
  const s = start(async (work) => { await new Promise((r) => { late = r }); work.begin() }), one = await s.hello(1), two = await s.hello(2)
  await s.send(exact(a.secret, { session: one, body: { id: "slow", do: "close", tab: 1 } }), 1)
  assert.deepEqual((await s.send(exact(b.secret, { agent: "b", session: two, seq: 1, body: { id: "1", do: "cancel", call: "slow" } }), 2)).value, { cancelled: false })
  await s.send(exact(a.secret, { session: two, seq: 2, body: { id: "2", do: "cancel", call: "slow" } }), 2)
  const [ended, cancel] = s.answers.slice(-2)
  assert.deepEqual([ended.client, ended.id, ended.error.code, ended.error.sent, cancel.value.cancelled], [1, "slow", "cancelled", false, true])
  // What was cancelled does not begin afterwards, and does not answer twice.
  const n = s.answers.length
  late(); await turn()
  assert.equal(s.answers.length, n)
})

test("a client that leaves takes its calls with it", async () => {
  const began = [], go = []
  const s = start(async (work) => { await new Promise((r) => go.push(r)); work.begin(); began.push(work.fields.tab) }), one = await s.hello(1), two = await s.hello(2)
  await s.send(exact(a.secret, { session: one, body: { id: "1", do: "close", tab: 1 } }), 1)
  await s.send(exact(a.secret, { session: two, body: { id: "1", do: "close", tab: 2 } }), 2)
  await s.calls.receive({ gone: 1 })
  for (const g of go) g()
  await turn()
  assert.deepEqual(began, [2])
})

test("calls that change one tab run one at a time, in order; others do not wait", async () => {
  const log = [], go = {}
  const s = start(async ({ action, fields }) => { const name = `${action} ${fields.tab}`; log.push(name); await new Promise((r) => { go[name] = r }) }), session = await s.hello()
  let seq = 0
  for (const [action, tab, more] of [["click", 1, { ref: "e1" }], ["close", 1], ["read", 1], ["close", 2]]) void s.calls.receive({ client: 1, request: exact(a.secret, { session, seq: ++seq, body: { id: `${seq}`, do: action, tab, ...more } }) })
  await turn()
  assert.deepEqual(log, ["click 1", "read 1", "close 2"])
  go["click 1"](); await turn()
  assert.deepEqual(log.at(-1), "close 1")
  s.calls.end()
})

test("a waiting call that is given up does not let the next one pass the one that runs", async () => {
  const log = [], go = {}
  const s = start(async ({ fields }) => { log.push(fields.text); await new Promise((r) => { go[fields.text] = r }) }), session = await s.hello()
  let seq = 0
  const send = (body) => void s.calls.receive({ client: 1, request: exact(a.secret, { session, seq: ++seq, body }) })
  const fill = (id, more) => send({ id, do: "fill", tab: 1, ref: "e1", text: id, ...more })
  fill("A"); fill("B"); fill("late", { timeoutMs: 1000 }); await turn()
  send({ id: "x", do: "cancel", call: "B" }); await turn()
  fill("C"); await new Promise((r) => setTimeout(r, 1100))
  assert.deepEqual(s.answers.slice(1).map((m) => [m.id, code(m)]), [["B", "cancelled"], ["x", undefined], ["late", "timeout"]])
  assert.deepEqual(log, ["A"])
  go.A(); await turn()
  assert.deepEqual(log, ["A", "C"])
  // One that runs and is given up does let go, or a page that hangs would hold the tab.
  fill("D"); send({ id: "y", do: "cancel", call: "C" }); await turn()
  assert.deepEqual(log, ["A", "C", "D"])
  s.calls.end()
})

test("errors have a code, also those nobody thought of and answers that are too large", async () => {
  const s = start(async ({ fields }) => { if (fields.url === "a") throw new Failure("not_found", "no such thing"); if (fields.url === "b") throw new TypeError("oops"); return "x".repeat(2e6) }), session = await s.hello()
  const codes = []
  for (const [i, url] of ["a", "b", "c"].entries()) codes.push(code(await s.send(exact(a.secret, { session, seq: i + 1, body: { id: url, do: "open", url } }))))
  assert.deepEqual(codes, ["not_found", "failed", "failed"])
})

test("waiting for the user does not count in the call's time, and the rest of the time does", async () => {
  let yes
  const s = start(async (work) => {
    await new Promise((r) => setTimeout(r, 700))
    await work.wait("final_word", new Promise((r) => { yes = r }), 5000)
    if (work.id === "slow") await new Promise((r) => setTimeout(r, 700))
    return "done"
  }), session = await s.hello()
  for (const [i, id] of ["quick", "slow"].entries()) {
    void s.calls.receive({ client: 1, request: exact(a.secret, { session, seq: i + 1, body: { id, do: "list", timeoutMs: 1000 } }) })
    await new Promise((r) => setTimeout(r, 1500))
    const [waiting] = s.answers.slice(-1)
    assert.deepEqual([waiting.type, waiting.id, waiting.reason, waiting.expiresInMs], ["waiting", id, "final_word", 5000])
    yes(); await new Promise((r) => setTimeout(r, 900))
  }
  const by = Object.fromEntries(s.answers.filter((m) => m.type === "result").map((m) => [m.id, m.value ?? code(m)]))
  assert.deepEqual(by, { quick: "done", slow: "timeout" })
})

test("calls are ended from outside, also while they wait for the user, and what comes later is not heard", async () => {
  let yes
  const s = start(async (work) => { await work.wait("user_has_tab", new Promise((r) => { yes = r })); s.done.push("went on") }), session = await s.hello()
  await s.send(exact(a.secret, { session, seq: 1, body: { id: "1", do: "handoff", tab: 1, message: "x" } }))
  await s.send(exact(a.secret, { session, seq: 2, body: { id: "2", do: "handoff", tab: 2, message: "x" } }))
  assert.equal("expiresInMs" in s.answers.at(-1), false)
  s.calls.endWhere((c) => c.tab === 2, "stopped", "enough")
  yes(); await turn()
  assert.deepEqual([s.answers.at(-1).id, code(s.answers.at(-1)), s.done], ["2", "stopped", ["handoff", "handoff"]])
  s.calls.end()
})

test("a call that lets go of its tab does not hold up those behind it", async () => {
  const s = start(async (work) => { if (work.action === "handoff") { await turn(); work.release(); await new Promise(() => {}) } return work.action }), session = await s.hello()
  void s.calls.receive({ client: 1, request: exact(a.secret, { session, seq: 1, body: { id: "1", do: "handoff", tab: 1, message: "x" } }) })
  void s.calls.receive({ client: 1, request: exact(a.secret, { session, seq: 2, body: { id: "2", do: "close", tab: 1 } }) })
  await turn(); await turn(); await turn()
  assert.deepEqual([s.answers.at(-1).id, s.answers.at(-1).value], ["2", "close"])
  s.calls.end()
})

test("what only the user can do is said in the error", async () => {
  const s = start(async (work) => { if (work.fields.url === "late") { work.needs = "code"; await new Promise(() => {}) } throw new Failure("not_found", "nothing there", "login") }), session = await s.hello()
  const { error } = await s.send(exact(a.secret, { session, seq: 1, body: { id: "1", do: "open", url: "x" } }))
  assert.deepEqual([error.code, error.needs, /^nothing there\. .*handoff/.test(error.message)], ["not_found", "login", true])
  void s.calls.receive({ client: 1, request: exact(a.secret, { session, seq: 2, body: { id: "2", do: "open", url: "late", timeoutMs: 1000 } }) })
  await new Promise((r) => setTimeout(r, 1100))
  assert.deepEqual([code(s.answers.at(-1)), s.answers.at(-1).error.needs], ["timeout", "code"])
})
