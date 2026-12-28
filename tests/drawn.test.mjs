// Waiting for a tab to be drawn: it is tried again and again, and none of the tries does anything to the page. With a
// browser made here, that draws a tab after so many empty ones, or never. tests/browser/many.mjs has the real one.
import assert from "node:assert/strict"
import test from "node:test"

const LOOKS = new Set(["Emulation.setFocusEmulationEnabled", "Page.startScreencast", "Page.captureScreenshot"]), limit = { timeout: 30_000, concurrency: true }
/** Each window has one tab with the same id. Tab `n` is drawn once `after` empty ones have come and gone in its window. */
const tabs = new Map()
let ids = 1000
const empty = new Map()
globalThis.chrome = {
  runtime: { getURL: (name) => `chrome-extension://us/${name}` },
  windows: { get: async (id) => ({ id, state: tabs.get(id).state ?? "normal" }) },
  tabs: {
    get: async (id) => ({ id, windowId: id }),
    query: async ({ windowId }) => [...empty].filter(([, w]) => w === windowId).map(([id, w]) => ({ id, windowId: w, url: "chrome-extension://us/helper.html" })),
    create: async ({ windowId }) => { empty.set(++ids, windowId); return { id: ids } },
    remove: async (id) => { const t = tabs.get(empty.get(id)); empty.delete(id); if (++t.came === t.after) t.draw({ data: "x" }) },
  },
}
const { untilDrawn, UNDRAWN } = await import("../extension/dist/debugging.js")

function page(id, after, more = {}) {
  const t = { came: 0, after, sent: [], ...more }, picture = new Promise((ok) => (t.draw = ok))
  tabs.set(id, t)
  t.send = async (method) => { t.sent.push(method); return method === "Page.captureScreenshot" ? picture : {} }
  return t
}
/** No press, no key and no movement of the pointer. */
const looked = (t) => assert.deepEqual(t.sent.filter((m) => !LOOKS.has(m)), [])

test("until a tab is drawn", limit, async (t) => {
  await Promise.all([
    t.test("one that is drawn after five empty tabs is waited for", async () => {
      const p = page(1, 5)
      await untilDrawn(p.send, 1, new AbortController().signal)
      assert.equal(p.came, 5); looked(p)
    }),
    t.test("one that is never drawn is given up", async () => {
      const p = page(2, Infinity)
      await assert.rejects(untilDrawn(p.send, 2, new AbortController().signal), { message: UNDRAWN })
      assert.equal(p.came, 5); looked(p)
    }),
    t.test("in a minimized window it is given up sooner, and no empty tab comes", async () => {
      const p = page(3, Infinity, { state: "minimized" }), from = Date.now()
      await assert.rejects(untilDrawn(p.send, 3, new AbortController().signal), { message: UNDRAWN })
      assert.ok(Date.now() - from < 6000); assert.equal(p.came, 0); looked(p)
    }),
    t.test("a call that ends meanwhile ends the tries", async () => {
      const p = page(4, Infinity), stop = new AbortController()
      setTimeout(() => stop.abort(new Error("cancelled")), 2000)
      await assert.rejects(untilDrawn(p.send, 4, stop.signal), { message: "cancelled" })
      assert.ok(p.came < 3); looked(p)
    }),
  ])
})
