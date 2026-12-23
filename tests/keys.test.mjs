import assert from "node:assert/strict"
import { createHmac } from "node:crypto"
import test from "node:test"
import { importSecret, newSecret, Session } from "../extension/dist/keys.js"

/** What a client does, written apart from the extension's code. */
const sign = (secret, call) => ({
  ...call,
  mac: createHmac("sha256", Buffer.from(secret, "base64url")).update(`undertab-call-1\n${call.agent}\n${call.session}\n${call.seq}\n${call.body}`).digest("base64url"),
})
const a = await newSecret(), b = await newSecret()
const keyOf = async (agent) => ({ a: a.key, b: b.key })[agent]
const call = (session, more = {}) => ({ agent: "a", session: session.id, seq: 1, body: '{"do":"list","æ":1}', ...more })

test("the example in docs/protocol.md", async () => {
  const secret = Buffer.from(Array.from({ length: 32 }, (_, i) => i)).toString("base64url")
  assert.equal(secret, "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8")
  const signed = sign(secret, { agent: "mail-helper", session: "c2Vzc2lvbi1leGFtcGxl", seq: 1, body: '{"do":"list"}' })
  assert.equal(signed.mac, "1dRWYAmBFKYlci3lMTYqxcUCz2IQRK8Y_LkZLkd73Mo")
})

test("a signed call opens once, for the agent that signed it", async () => {
  const s = new Session(), signed = sign(a.secret, call(s))
  assert.deepEqual(await s.open(signed, keyOf), { agent: "a", body: signed.body })
  assert.equal(await s.open(signed, keyOf), undefined)
  assert.ok(await s.open(sign(a.secret, call(s, { seq: 5 })), keyOf))
  assert.equal(await s.open(sign(a.secret, call(s, { seq: 4 })), keyOf), undefined)
})

test("nothing in a signed call can be changed, and it is worth nothing elsewhere", async () => {
  const s = new Session(), good = sign(a.secret, call(s))
  for (const change of [{ agent: "b" }, { agent: "c" }, { seq: 2 }, { body: '{"do":"open"}' }, { mac: "" }, { mac: "!" }, { mac: good.mac.slice(1) }, { seq: "1" }, { seq: 1.5 }, { mac: undefined }, { agent: "a\nb" }])
    assert.equal(await s.open({ ...good, ...change }, keyOf), undefined, JSON.stringify(change))
  assert.equal(await s.open(sign(b.secret, call(s)), keyOf), undefined)
  assert.equal(await new Session().open(good, keyOf), undefined)
  // A refused attempt does not use up the count.
  assert.ok(await s.open(good, keyOf))
})

test("calls sent together are all accepted", async () => {
  const s = new Session()
  const slowFirst = async (agent) => { if (s.waited !== true) { s.waited = true; await new Promise((r) => setTimeout(r, 20)) } return keyOf(agent) }
  const opened = await Promise.all([1, 2, 3].map((seq) => s.open(sign(a.secret, call(s, { seq })), slowFirst)))
  assert.ok(opened.every(Boolean))
})

test("the same call sent twice at once is accepted once", async () => {
  const s = new Session(), signed = sign(a.secret, call(s))
  const opened = await Promise.all([s.open(signed, keyOf), s.open(signed, keyOf)])
  assert.equal(opened.filter(Boolean).length, 1)
})

test("the kept key cannot be read out, and a short secret is refused", async () => {
  await assert.rejects(crypto.subtle.exportKey("raw", a.key))
  await assert.rejects(importSecret("AAAA"))
})
