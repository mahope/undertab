// The message to an address of the user's own when an agent waits: when it goes, what it says, and that the address stays inside.
import assert from "node:assert/strict"
import http from "node:http"
import test from "node:test"
import { addressIn, isOn, Messenger, send, setAddress } from "../extension/dist/message.js"
import { loadWords } from "../extension/dist/words.js"

const area = () => { const all = {}; return { all, get: async (key) => (key in all ? { [key]: structuredClone(all[key]) } : {}), set: async (more) => void Object.assign(all, structuredClone(more)), remove: async (key) => void delete all[key] } }
const got = [], receiver = http.createServer((q, r) => { let body = ""; q.on("data", (d) => { body += d }).on("end", () => { got.push({ method: q.method, path: q.url, headers: q.headers, body: JSON.parse(body) }); r.writeHead(q.url === "/no" ? 404 : q.url === "/on" ? 302 : 204, q.url === "/on" ? { location: "/secret" } : {}).end() }) })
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
  assert.deepEqual([await isOn(), chrome.storage.local.all, await send("x")], [false, {}, "none"])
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
  assert.deepEqual([got.at(-1).path, chrome.storage.local.all.told], ["/a", ["user:7:5"]])
  const n = got.length; await wait(150)
  assert.equal(got.length, n)
})

test("another address does not wait for what the one before refused", { timeout: 20_000 }, async () => {
  await fresh("/no")
  const m = new Messenger(100); m.show(status({ handovers: [lent] }))
  while (got.length < 3) await wait(1) // Now the next would come after 400 ms.
  await wait(20); await setAddress(`${at}/a`); m.again(); await wait(150)
  assert.equal(got.at(-1).path, "/a")
  m.show(status())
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
  m.show(status())
})

test("an address that does not take it is told of without the address", async () => {
  await fresh("/no")
  assert.equal(await send("x"), "404")
  await fresh("/on") // A message is not sent on to somewhere else.
  assert.deepEqual([await send("x"), got.length], ["none", 1])
  await setAddress("http://127.0.0.1:9/secret")
  assert.equal(await send("x"), "none")
})
