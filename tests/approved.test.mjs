// A yes is for what was there, and is used at once. What takes long, as a tab that is not drawn does, comes between the
// yes and the second look, and not between the second look and the action. The core is played here.
import assert from "node:assert/strict"
import test from "node:test"

globalThis.chrome = new Proxy(function () {}, { get: (_, name) => (name === Symbol.toPrimitive ? () => "" : globalThis.chrome), apply: () => globalThis.chrome })
const { decide, readyFor } = await import("../extension/dist/acts.js")
const { Failure } = await import("../extension/dist/calls.js")

/** A call that the user is asked about and says yes to. `log` has what happened, in order. */
function asked(t, ready) {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 })
  const log = [], seen = { deed: {}, place: [] }, signal = new AbortController().signal
  const core = { call: (_, __, id) => { log.push(id ? "judged" : "asked"); return id ? { AllowFinal: { why: "FinalWord" } } : { Ask: { id: 7, why: "FinalWord" } } }, change: () => {} }
  const work = { note: {}, signal, wait: async (_, answer) => answer, begin: () => log.push("begun") }
  const questions = { join: () => ({ answer: Promise.resolve().then(() => log.push("yes")), leave: () => log.push("left") }) }
  const later = (ms) => t.mock.timers.setTime(Date.now() + ms)
  return { log, later, allowed: decide(work, { tab: 1, signal }, { core, version: 1 }, questions, async () => { log.push("looked"); return seen }, async () => {}, ready?.(log, later)) }
}

test("a tab that takes long to be drawn does not use up the yes", async (t) => {
  const { log, allowed } = asked(t, (log, later) => async () => { log.push("drawn"); later(10_000) })
  ;(await allowed).target.begin()
  assert.deepEqual(log, ["looked", "asked", "yes", "drawn", "looked", "judged", "left", "begun"])
})

test("what was looked at too long ago is not acted on", async (t) => {
  const { log, later, allowed } = asked(t), { target } = await allowed
  later(5001)
  assert.throws(() => target.begin(), { code: "approval_void" })
  assert.ok(!log.includes("begun"))
})

test("a tab that is never drawn ends the call, and nothing is judged for it", async (t) => {
  const { log, allowed } = asked(t, () => async () => { throw new Failure("failed", "not drawn") })
  await assert.rejects(allowed, { code: "failed", message: "not drawn" })
  assert.deepEqual(log, ["looked", "asked", "yes", "left"])
})

test("only a click with the browser's own input waits for that", () => {
  assert.equal(typeof readyFor({ tab: 1 }, { what: "real" }), "function")
  for (const what of ["click", "check", "submit", "upload", "download"]) assert.equal(readyFor({ tab: 1 }, { what }), undefined)
})
