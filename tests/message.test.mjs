// The message to an address of the user's own when an agent waits: when it goes, what it says, and that the address stays inside.
import assert from "node:assert/strict"
import http from "node:http"
import test from "node:test"
import { addressIn, isOn, Messenger, send, setAddress } from "../extension/dist/message.js"
import { loadWords } from "../extension/dist/words.js"

const area = () => { const all = {}; return { all, get: async (key) => (key in all ? { [key]: structuredClone(all[key]) } : {}), set: async (more) => void Object.assign(all, structuredClone(more)), remove: async (key) => void delete all[key] } }
const got = [], receiver = http.createServer((q, r) => { let body = ""; q.on("data", (d) => { body += d }).on("end", async () => { got.push({ when: performance.now(), method: q.method, path: q.url, headers: q.headers, body: JSON.parse(body) }); if (q.url === "/slow") await wait(200); r.writeHead(q.url === "/no" || q.url === "/slow" ? 404 : q.url === "/on" ? 302 : 204, q.url === "/on" ? { location: "/secret" } : {}).end() }) })
await new Promise((ok) => receiver.listen(0, "127.0.0.1", ok))
test.after(() => receiver.close())
const at = `http://127.0.0.1:${receiver.address().port}`, wait = (ms) => new Promise((ok) => setTimeout(ok, ms))
const fresh = async (path) => {
  globalThis.chrome = { storage: { local: area(), session: area() }, i18n: { getUILanguage: () => "en" } }
  got.length = 0
  await loadWords()
  if (path) assert.equal(await setAddress(at + path), true)
}
const status = (more) => ({ stopped: false, agents: [{ id: "helper", paused: false }], questions: [], handovers: [], knocks: [], ...more })
const lent = { tab: 7, agent: "helper", site: "shop.example", since: 5, message: "Log in at shop.example as Maria", listens: true }

test("only an address with encryption, or one on this computer, is kept", async () => {
  await fresh()
  assert.equal(await isOn(), false)
  for (const bad of ["", "x", "http://hooks.example/a", "http://127.0.0.1.evil.test/", "ftp://a.example/", "javascript:alert(1)", "https://me:word@hooks.example/", `https://a.example/${"x".repeat(2000)}`]) assert.equal(await setAddress(bad), false, bad)
  assert.equal(await isOn(), false)
  assert.equal(addressIn("https://hooks.example/a?b=c"), "https://hooks.example/a?b=c")
  assert.equal(await setAddress(` ${at}/a `), true)
  assert.equal(await isOn(), true)
  await setAddress(null)
  assert.deepEqual([await isOn(), chrome.storage.local.all, await send("trial")], [false, {}, "none"])
})

test("nothing goes without an address, nor when the user answers in time", async () => {
  await fresh()
  const off = new Messenger(20); off.show(status({ handovers: [lent] })); await wait(80)
  await fresh("/a")
  const m = new Messenger(100); m.show(status({ handovers: [lent] })); await wait(30); m.show(status()); await wait(150)
  m.show(status({ stopped: true, handovers: [lent] })); await wait(150)
  m.show(status({ agents: [{ id: "helper", paused: true }], handovers: [lent] })); await wait(150)
  assert.deepEqual(got, [])
})

test("a message says that an agent waits and why, and nothing of the site, the page or the agent's words", async () => {
  await fresh("/a")
  const m = new Messenger(20)
  m.show(status({ handovers: [{ ...lent, needs: "login" }] })); await wait(100)
  const says = "An agent needs you in your browser: it needs a login."
  assert.deepEqual(got.map((g) => [g.method, g.path, g.body]), [["POST", "/a", { content: says, text: says }]])
  assert.equal(got[0].headers.referer, undefined)
  // The same thing is told once, also by a worker that has started anew.
  chrome.storage.session = area()
  m.show(status({ handovers: [{ ...lent, needs: "login" }] })); new Messenger(20).show(status({ handovers: [lent] })); await wait(100)
  assert.equal(got.length, 1)
  m.show(status({ handovers: [lent], questions: [{ ask: 1, site: "bank.example" }], knocks: [{ knock: 2, agent: "x" }] })); await wait(100)
  assert.equal(got[1].body.text, "2 things are waiting for you in your browser.")
})

test("things that come at once are told of in one message, also when the clock moves on between them", async (t) => {
  await fresh("/a")
  const m = new Messenger(100), real = Date.now, from = real()
  let looks = 0
  t.after(() => { Date.now = real })
  Date.now = () => from + 30 * looks++
  m.show(status({ handovers: [lent], questions: [{ ask: 1, site: "bank.example" }], knocks: [{ knock: 2, agent: "x" }] }))
  Date.now = real
  await wait(400)
  assert.deepEqual(got.map((g) => g.body.text), ["3 things are waiting for you in your browser."])
})

test("each thing has a minute of its own, whatever else waits or was answered meanwhile", async () => {
  await fresh("/a")
  const m = new Messenger(200), other = { ...lent, tab: 8, since: 6 }
  m.show(status({ handovers: [lent] })); await wait(150); m.show(status({ handovers: [lent, other] })); await wait(20); m.show(status({ handovers: [other] })); await wait(110)
  assert.equal(got.length, 0, "the second one has only waited a part of its time")
  await wait(150)
  assert.equal(got.length, 1)
})

test("a message that was not taken is tried again, and only then counts as told", { timeout: 20_000 }, async () => {
  await fresh("/no")
  const m = new Messenger(30); m.show(status({ handovers: [lent] }))
  while (!got.length) await wait(1)
  assert.deepEqual([got.length, chrome.storage.local.all.told], [1, undefined])
  await setAddress(`${at}/a`); await wait(150)
  assert.deepEqual([got.at(-1).path, chrome.storage.local.all.told.things], ["/a", ["user:7:5"]])
  const n = got.length; await wait(150)
  assert.equal(got.length, n)
})

test("the pauses grow, and another address does not wait for what the one before refused", { timeout: 20_000 }, async () => {
  await fresh("/no")
  const m = new Messenger(100), gap = (i) => got[i].when - got[i - 1].when; m.show(status({ handovers: [lent] }))
  while (got.length < 3) await wait(1) // Now the next would come after 400 ms, and the one after that after 800.
  assert.ok(gap(2) > 170, `the second pause was ${gap(2)}`)
  await wait(20); m.again()
  while (got.length < 5) await wait(1)
  assert.ok(gap(3) < 300 && gap(4) < 500, `the pauses were ${gap(3)} and ${gap(4)}`)
  await setAddress(`${at}/a`); m.again(); await wait(150)
  assert.equal(got.at(-1).path, "/a")
  m.show(status())
})

test("an address given while the one before is still trying gets its message at once", async () => {
  await fresh("/slow")
  const m = new Messenger(400); m.show(status({ handovers: [lent] }))
  while (!got.length) await wait(1)
  await setAddress(`${at}/a`); m.again(); await wait(300)
  assert.deepEqual(got.map((g) => g.path), ["/slow", "/a"])
})

test("there is a minute between two messages", async () => {
  await fresh("/a")
  const m = new Messenger(300), other = { ...lent, tab: 8, since: 6 }
  m.show(status({ handovers: [lent] })); await wait(120); m.show(status({ handovers: [lent, other] })); await wait(700)
  assert.equal(got.length, 2)
  assert.ok(got[1].when - got[0].when > 230, `${got[1].when - got[0].when} ms`)
})

test("a store that cannot be read is not asked again and again", async () => {
  await fresh("/a")
  const get = chrome.storage.local.get; let asked = 0
  chrome.storage.local.get = async (key) => { if (key === "told") { asked++; throw new Error("no") } return get(key) }
  const m = new Messenger(50); m.show(status({ handovers: [lent] })); await wait(180)
  m.show(status())
  assert.ok(asked >= 1 && asked <= 4, String(asked))
})

test("an agent that makes one thing after another causes ten an hour at most", async () => {
  await fresh("/a")
  const m = new Messenger(5)
  for (let since = 1; since <= 25; since++) { m.show(status({ handovers: [{ ...lent, since }] })); await wait(25) }
  assert.equal(got.length, 10)
  // Also with another address, and when the extension has started again.
  m.again(); await wait(50); m.show(status())
  const anew = new Messenger(5); anew.show(status({ handovers: [{ ...lent, since: 99 }] })); await wait(50); anew.show(status())
  assert.equal(got.length, 10)
})

test("an address that does not take it is told of without the address", async () => {
  await fresh("/no")
  assert.equal(await send("trial"), "404")
  await fresh("/on") // A message is not sent on to somewhere else.
  assert.deepEqual([await send("trial"), got.length], ["none", 1])
  await setAddress("http://127.0.0.1:9/secret")
  const said = [], names = ["log", "info", "warn", "error", "debug"], was = names.map((n) => console[n])
  for (const n of names) console[n] = (...a) => said.push(a)
  try { assert.equal(await send("trial"), "none") } finally { names.forEach((n, i) => { console[n] = was[i] }) }
  assert.deepEqual(said, [])
})

test("a message takes nothing of the user's with it, and does not wait for ever", async () => {
  await fresh("/a")
  const real = globalThis.fetch; let how
  globalThis.fetch = async (_, options) => { how = options; return new Response("") }
  try { await send("login") } finally { globalThis.fetch = real }
  assert.deepEqual([how.credentials, how.redirect, how.referrerPolicy, how.signal instanceof AbortSignal, Object.keys(how.headers)], ["omit", "error", "no-referrer", true, ["content-type"]])
})
