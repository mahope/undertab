// When a browser puts no name on a file: a slow machine is tried again, and one that asks the user is not.
import assert from "node:assert/strict"
import test from "node:test"

const kept = {}, event = () => { const all = new Set(); return { addListener: (f) => all.add(f), removeListener: (f) => all.delete(f), tell: (...x) => [...all].map((f) => f(...x)) } }
/** What the browser does with the next download: "named", "silent", or "box", which also takes the focus. */
let next = "named", tries = 0, focused = true
const items = new Map()
globalThis.chrome = {
  runtime: {
    id: "x", getURL: (p) => `chrome-extension://x/${p}`, getPlatformInfo: async () => ({ os: "linux" }),
    async sendMessage() {
      const id = ++tries, item = { id, url: "https://a.example/f", finalUrl: "https://a.example/f", byExtensionId: "x", state: "in_progress", danger: "safe", filename: "", fileSize: 3 }
      items.set(id, item)
      setTimeout(() => {
        chrome.downloads.onDeterminingFilename.tell(item, () => {})
        if (next === "box") setTimeout(() => { focused = false }, 200)
        if (next === "named") { Object.assign(item, { filename: "/tmp/f", state: "complete" }); chrome.downloads.onChanged.tell({ id }) }
      }, 10)
      return { id }
    },
  },
  storage: { local: { get: async (name) => (name in kept ? { [name]: kept[name] } : {}), set: async (more) => { Object.assign(kept, more) } } },
  downloads: { onChanged: event(), onDeterminingFilename: event(), search: async ({ id }) => (items.has(id) ? [items.get(id)] : []), cancel: async (id) => { items.get(id).state = "interrupted" }, erase: async ({ id }) => items.delete(id), removeFile: async () => {} },
  windows: { getAll: async () => [{ focused: false }, { focused }] },
  webRequest: { onBeforeRequest: event() },
  webNavigation: { onErrorOccurred: event(), onCommitted: event(), onDOMContentLoaded: event() },
  tabs: { create: async () => ({ id: 1 }), query: async () => [], get: async () => ({ status: "complete" }), remove: async () => {}, onUpdated: event(), onRemoved: event() },
}
const { asksWhere, fetchFile, setAsksWhere, watchFiles } = await import("../extension/dist/files.js")
watchFiles(() => [])

const get = (what, looking = true) => { next = what; focused = looking; return fetchFile("https://a.example/f", "", { judge: () => undefined, begin() {}, signal: new AbortController().signal }).then((f) => f.name, (e) => e.code) }

test("a file without a name once is tried again, and downloads go on when it comes", async () => {
  await setAsksWhere(false)
  assert.equal(await get("silent"), "timeout")
  assert.equal(await asksWhere(), false)
  assert.equal(await get("named"), "f")
  // That one is forgotten, so the next slow one is again the first.
  assert.equal(await get("silent"), "timeout")
  assert.equal(await asksWhere(), false)
})

test("twice in a row counts as a browser that asks", async () => {
  await setAsksWhere("once")
  assert.equal(await get("silent"), "not_supported")
  assert.equal(await asksWhere(), true)
  const before = tries
  assert.equal(await get("named"), "not_supported")
  assert.equal(tries, before)
})

test("a box that takes the focus counts at once", async () => {
  await setAsksWhere(false)
  assert.equal(await get("box"), "not_supported")
  assert.equal(await asksWhere(), true)
})

test("with the user in another program nobody can see a box, so it takes two", async () => {
  await setAsksWhere(false)
  assert.equal(await get("box", false), "timeout")
  assert.equal(await asksWhere(), false)
})
