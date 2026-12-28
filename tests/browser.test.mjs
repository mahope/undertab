import assert from "node:assert/strict"
import { test } from "node:test"

let copy = 0
/** The module as it is after the worker has started again, in a browser with these windows and active tabs. */
const browser = async (windows, tabs, kept = {}) => {
  globalThis.chrome = { windows: { getAll: async () => windows }, tabs: { query: async () => tabs }, storage: { local: { get: async (n) => (n in kept ? { [n]: kept[n] } : {}), set: async (more) => { Object.assign(kept, more) } } } }
  return (await import(`../extension/dist/browser.js?${++copy}`)).isVivaldi
}

test("Vivaldi is known by its own field on a window or a tab", async () => {
  assert.equal(await (await browser([{ id: 1 }], [{ id: 2 }]))(), false)
  assert.equal(await (await browser([{ id: 1 }, { id: 3, vivExtData: "" }], [{ id: 2 }]))(), true)
  assert.equal(await (await browser([{ id: 1 }], [{ id: 2, vivExtData: "{}" }]))(), true)
})

test("and is remembered when no window has the field, also after a new start", async () => {
  const kept = {}, first = await browser([{ id: 1, vivExtData: "" }], [], kept)
  assert.equal(await first(), true)
  chrome.windows.getAll = async () => [{ id: 1 }]
  assert.equal(await first(), true)
  assert.equal(await (await browser([{ id: 1 }], [], kept))(), true)
})

test("what cannot be found out is no answer", async () => {
  const is = await browser([], [])
  chrome.windows.getAll = async () => { throw new Error("gone") }
  await assert.rejects(is(), /gone/)
})
