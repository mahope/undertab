// Waiting for a page, with a browser that does nothing.
import assert from "node:assert/strict"
import test from "node:test"
import { loaded, locate } from "../extension/dist/tabs.js"

test("a call that ended before the wait began does not wait for the page", { timeout: 5000 }, async () => {
  const listeners = new Set(), event = { addListener: (f) => listeners.add(f), removeListener: (f) => listeners.delete(f) }
  globalThis.chrome = { scripting: { executeScript: async () => { throw new Error("no page") } }, webNavigation: { onDOMContentLoaded: event, onCommitted: event }, tabs: { onUpdated: event, onRemoved: event, get: async () => ({ status: "loading" }) } }
  const why = new Error("the client has left")
  const waited = await Promise.race([loaded(1, AbortSignal.abort(why)).catch((e) => e), new Promise((r) => setTimeout(r, 500, "still waiting"))])
  assert.equal(waited, why)
  assert.equal(listeners.size, 0)
})

/** A tab whose documents answer as `answers` says, one for each time they are asked to find something. */
function pageThat(...answers) {
  let at = 0
  const frame = () => ({ touches: ["https://a.example"], path: "", address: "https://a.example/", nonce: "n", tiny: false })
  globalThis.chrome = {
    scripting: { executeScript: async ({ target, args }) => {
      const ask = args?.[0]
      if (ask?.do !== "find") return [{ documentId: `d${at}`, result: frame() }]
      const answer = answers[Math.min(at++, answers.length - 1)]
      if (answer instanceof Error) throw answer
      return [{ documentId: target.documentIds[0], result: answer }]
    } },
  }
  return { tab: 1, judge: () => undefined, begin() {}, signal: new AbortController().signal }
}
const NOT_THERE = { code: "not_found", problem: "element not found" }, found = (target) => locate(target, { selector: "#f" }).then(() => "found", (e) => `${e.code}: ${e.message}`)

test("a document that is replaced while somebody looks in it is not one without the element", async () => {
  assert.equal(await found(pageThat(new Error("No document with id d0 in tab 1"), { there: true })), "found")
  assert.match(await found(pageThat(new Error("No document with id d0 in tab 1"))), /^page_gone: /)
})

test("nor is one that gives no answer", async () => {
  assert.match(await found(pageThat(new Error("Something else"))), /^failed: Something else/)
})

test("a page that is still being written is looked at again, and one that is whole is not", async () => {
  assert.equal(await found(pageThat({ ...NOT_THERE, early: true }, { ...NOT_THERE, early: true }, { there: true })), "found")
  assert.equal(await found(pageThat(NOT_THERE, { there: true })), "not_found: nothing on the page fits the selector now. Read the page, and use the handle it gives")
})
