// Waiting for a page, with a browser that does nothing.
import assert from "node:assert/strict"
import test from "node:test"
import { loaded } from "../extension/dist/tabs.js"

test("a call that ended before the wait began does not wait for the page", { timeout: 5000 }, async () => {
  const listeners = new Set(), event = { addListener: (f) => listeners.add(f), removeListener: (f) => listeners.delete(f) }
  globalThis.chrome = { scripting: { executeScript: async () => { throw new Error("no page") } }, tabs: { onUpdated: event, onRemoved: event, get: async () => ({ status: "loading" }) } }
  const why = new Error("the client has left")
  const waited = await Promise.race([loaded(1, AbortSignal.abort(why)).catch((e) => e), new Promise((r) => setTimeout(r, 500, "still waiting"))])
  assert.equal(waited, why)
  assert.equal(listeners.size, 0)
})
