// The empty tab that makes a browser draw another comes and goes, whatever happens meanwhile, and nothing else is
// touched. With a browser made here, that refuses, loses and delays as a real one can. tests/browser/redraw.mjs has those.
import assert from "node:assert/strict"
import test from "node:test"

const PAGE = "chrome-extension://us/helper.html", sleep = (ms) => new Promise((ok) => setTimeout(ok, ms))
/** `rows` has the addresses of the tabs in each window. A tab gets another id after a moment, as in Vivaldi. */
function browser(rows = { 1: ["a", "b"] }) {
  let ids = 0
  const state = { tabs: Object.entries(rows).flatMap(([w, urls]) => urls.map((url) => ({ id: ++ids, windowId: Number(w), url }))), made: [], removed: [], lives: [] }
  const hang = () => new Promise(() => {})
  globalThis.chrome = {
    runtime: { getURL: (name) => `chrome-extension://us/${name}` },
    windows: { get: async (id) => ({ id, state: state.minimized ? "minimized" : "normal" }) },
    tabs: {
      get: async (id) => { if (state.hang) return hang(); const t = state.tabs.find((t) => t.id === id); if (!t) throw new Error(`No tab with id: ${id}`); return t },
      query: async ({ windowId }) => state.hang ? hang() : state.tabs.filter((t) => (windowId === undefined || t.windowId === windowId) && !(t.at && state.unseen?.(Date.now() - t.at))),
      create: async (what) => {
        if (state.no) throw new Error("no")
        const tab = { id: ++ids, windowId: what.windowId, pendingUrl: what.url }
        state.made.push({ ...what }); state.tabs.push(tab)
        tab.at = Date.now()
        const said = { ...tab }
        setTimeout(() => { tab.id = ++ids }, 30)
        await sleep(100)
        return state.silent ? hang() : said
      },
      remove: async (id) => {
        if (state.stuck) return hang()
        if (state.refuse > 0) { state.refuse--; throw new Error("Tabs cannot be edited right now (user may be dragging a tab).") }
        const t = state.tabs.find((t) => t.id === id && !(t.at && state.unseen?.(Date.now() - t.at)))
        if (!t) throw new Error(`No tab with id: ${id}`)
        state.removed.push(t.pendingUrl ?? t.url); state.lives.push(Date.now() - t.at); state.tabs = state.tabs.filter((x) => x !== t)
      },
    },
  }
  return state
}
let copy = 0
/** Each test its own rounds. */
const fresh = () => import(`../extension/dist/redraw.js?${++copy}`)
const urls = (b) => b.tabs.map((t) => t.pendingUrl ?? t.url)

test("an empty tab comes last in the row and behind, goes as soon as the browser says that it came, and is the only one to go", async () => {
  const b = browser(), { redraw } = await fresh(), done = redraw(1)
  await sleep(50)
  assert.deepEqual([urls(b), b.made], [["a", "b", PAGE], [{ windowId: 1, index: 2, url: PAGE, active: false }]])
  await done
  assert.deepEqual([urls(b), b.removed], [["a", "b"], [PAGE]])
  assert.ok(b.lives[0] < 200, String(b.lives))
})

test("one does for all that wait in a window, and who comes while it is there gets the next", async () => {
  const b = browser({ 1: Array.from({ length: 40 }, (_, i) => `t${i}`), 2: ["x"] }), { redraw } = await fresh(), from = Date.now()
  const first = Promise.all(b.tabs.slice(0, 20).map((t) => redraw(t.id))).then(() => Date.now() - from)
  await sleep(50)
  const later = Promise.all([...b.tabs.slice(20, 40), b.tabs[40]].map((t) => redraw(t.id))).then(() => Date.now() - from)
  const waits = [await first, await later]
  assert.deepEqual(b.made.map((m) => m.windowId).sort(), [1, 1, 2])
  assert.ok(waits[0] < 500 && waits[1] < 900, String(waits))
  assert.equal(b.tabs.length, 41)
  await redraw(b.tabs[0].id)
  assert.equal(b.made.length, 4, "and it can be done again")
})

test("for a caller whom once did not help it stays for a moment, also if it is shared", async () => {
  const b = browser(), { redraw, drew } = await fresh()
  await Promise.all([redraw(1), redraw(2, undefined, 2)])
  assert.ok(b.lives.length === 1 && b.lives[0] >= 395 && b.lives[0] < 600, String(b.lives))
  await drew(2)
  const quick = redraw(1)
  await sleep(50)
  await Promise.all([quick, redraw(2, undefined, 2)])
  assert.ok(b.lives.length === 3 && b.lives[1] < 200 && b.lives[2] >= 395, String(b.lives))
})

test("where nothing is drawn only one stays for a moment, and in a minimized window none comes", async () => {
  const b = browser({ 1: ["a"], 2: ["b"] }), { redraw, drew } = await fresh(), long = () => b.lives.filter((ms) => ms >= 395).length
  for (let i = 0; i < 4; i++) await redraw(1, undefined, 2)
  assert.deepEqual([b.lives.length, long()], [4, 1])
  await redraw(2, undefined, 2)
  assert.equal(long(), 2, "another window has its own")
  await drew(1); await redraw(1, undefined, 2); await redraw(2, undefined, 2)
  assert.deepEqual([b.lives.length, long()], [7, 3])
  b.minimized = true
  await redraw(1); await redraw(1, undefined, 2)
  assert.equal(b.made.length, 7)
})

test("one that cannot be found while the browser changes it goes a moment later", async () => {
  const b = browser(), { redraw } = await fresh()
  b.unseen = (age) => age > 90 && age < 160
  await redraw(1)
  assert.deepEqual(urls(b), ["a", "b"])
})

test("a call that ends while it waits for the next one opens none", async () => {
  const b = browser(), { redraw } = await fresh(), call = new AbortController(), first = redraw(1)
  await sleep(50)
  const second = redraw(2, call.signal)
  await sleep(10); call.abort()
  await Promise.all([first, second]); await sleep(300)
  assert.deepEqual([b.made.length, urls(b)], [1, ["a", "b"]])
})

test("it goes also when the browser refuses for a while, or does not say that it came", async () => {
  const b = browser(), { redraw } = await fresh()
  b.refuse = 4
  await redraw(1)
  assert.deepEqual(urls(b), ["a", "b"])
  b.silent = true
  await redraw(1)
  assert.deepEqual(urls(b), ["a", "b"])
})

test("a call that has ended waits for nothing, and the empty tab goes all the same", async () => {
  const b = browser(), { redraw } = await fresh(), call = new AbortController(), from = Date.now(), done = redraw(1, call.signal)
  await sleep(50); call.abort(); await done
  assert.ok(Date.now() - from < 120)
  await sleep(500)
  assert.deepEqual([urls(b), b.made.length], [["a", "b"], 1])
  await redraw(1, call.signal)
  assert.equal(b.made.length, 1)
})

test("one window's empty tab stays its time while another window's goes", async () => {
  const b = browser({ 1: ["a"], 2: ["b"] }), { redraw } = await fresh(), first = redraw(1)
  await sleep(50)
  await Promise.all([first, redraw(2)])
  assert.deepEqual(urls(b), ["a", "b"])
  assert.ok(b.lives.length === 2 && b.lives.every((ms) => ms > 95), String(b.lives))
})

test("no call waits longer than four seconds, and none fails for it", async () => {
  const slow = browser(), { redraw: again } = await fresh(), start = Date.now()
  slow.silent = slow.stuck = true
  const first = again(1)
  await sleep(100)
  await Promise.all([first, again(2)])
  assert.ok(Date.now() - start > 3800 && Date.now() - start < 4500, `${Date.now() - start} ms`)
  const b = browser(), { redraw } = await fresh(), from = Date.now()
  b.hang = true
  await Promise.all([redraw(1), redraw(2)])
  assert.ok(Date.now() - from < 4500, `${Date.now() - from} ms`)
  b.hang = false; b.no = true
  await redraw(1); await redraw(99)
  assert.deepEqual(b.made, [])
})

test("one that is left from before is closed, in any window, and no other tab", async () => {
  const b = browser({ 1: ["a", PAGE, "https://elsewhere.test/helper.html"], 2: [PAGE, "b"] }), { closeHelpers } = await fresh()
  await closeHelpers()
  assert.deepEqual(urls(b), ["a", "https://elsewhere.test/helper.html", "b"])
})
