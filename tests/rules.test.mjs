// What outlives the worker, with the real core and the browser's storage in memory.
import assert from "node:assert/strict"
import fs from "node:fs"
import test from "node:test"
import { agent, deed } from "./core.mjs"
import { Rules } from "../extension/dist/rules.js"

const at = (path) => new URL(`../${path}`, import.meta.url)
const FILES = { "policy.wasm": ["build/policy.wasm", "application/wasm"], "blocked-sites.json": ["core/blocked-sites.json", "application/json"] }

/** A browser with these tabs: number to document. What is stored lasts from one `load` to the next. */
function browser(tabs, { local = {}, agents = [agent("a")] } = {}) {
  const rights = new Map(agents.map((a) => [a.id, { rights: a, key: {} }]))
  const area = (kept) => ({ kept, get: async (names) => structuredClone(Object.fromEntries([names].flat().filter((n) => n in kept).map((n) => [n, kept[n]]))), set: async (more) => { Object.assign(kept, structuredClone(more)) } })
  const b = { tabs, rights, storage: { local: area(local), session: area({}) } }
  globalThis.chrome = {
    runtime: { getURL: (name) => name }, storage: b.storage,
    tabs: { get: async (tab) => { if (!(tab in b.tabs)) throw new Error("no such tab"); return { id: tab } } },
    webNavigation: { getFrame: async ({ tabId }) => (tabId in b.tabs ? { documentId: b.tabs[tabId] } : null) },
  }
  globalThis.fetch = async (name) => new Response(fs.readFileSync(at(FILES[name][0])), { headers: { "content-type": FILES[name][1] } })
  const soon = (it, result) => { queueMicrotask(() => { it.result = result; it.onsuccess?.() }); return it }
  const all = { getAll: () => ({ result: structuredClone([...rights.values()]) }), put: (a) => { rights.set(a.rights.id, structuredClone(a)); return { result: undefined } }, get: (id) => ({ result: rights.get(id) }), delete: (id) => { rights.delete(id); return {} } }
  globalThis.indexedDB = { open: () => soon({}, { close() {}, transaction: () => { const t = { objectStore: () => all }; setTimeout(() => t.oncomplete(), 0); return t } }) }
  b.restart = () => { b.storage.session = area({}); chrome.storage = b.storage }
  return b
}
const read = (tab) => deed({ tab })

test("after a restart a tab is the agent's only if it still shows the same document", async () => {
  const b = browser({ 1: "d1", 2: "d2", 3: "d3" })
  let r = await Rules.load()
  for (const tab of [1, 2, 3]) { await r.opened(tab, "a"); await r.moved(tab, `d${tab}`) }
  await r.handOver(3, "Log in", "shop.example")
  r = await Rules.load() // The worker alone has slept: the numbers still hold.
  assert.deepEqual([1, 2, 3].map((t) => r.ownerOf(t)), ["a", "a", "a"])
  b.restart(); b.tabs[2] = "of the user" // The browser has given the number to another tab.
  r = await Rules.load()
  assert.deepEqual([1, 2, 3].map((t) => r.ownerOf(t)), ["a", undefined, "a"])
  assert.deepEqual([r.isWithUser(1), r.isWithUser(3), r.notes.get(3).withUser.message], [false, true, "Log in"])
  assert.equal(r.core.call(read(2), Date.now()).Deny.why, "ForeignTab")
})

test("an agent's code and the user are never in reach of each other, whichever comes first", async () => {
  browser({ 1: "d1", 2: "d2", 3: "d3" })
  let r = await Rules.load()
  for (const tab of [1, 3]) { await r.opened(tab, "a"); await r.moved(tab, `d${tab}`) }
  await r.handOver(3, "Log in", "shop.example")
  await assert.rejects(r.runsCode(1, "a", []), { code: "with_user" })
  assert.deepEqual([r.coded, r.handOverRefused("a")], [[], undefined])
  // The handover comes while the code is on its way.
  const { since } = r.notes.get(3).withUser
  await r.handBack(3, since)
  const code = r.runsCode(1, "a", []), given = r.handOver(3, "Log in", "shop.example")
  await assert.rejects(code, { code: "with_user" }); await given
  await r.handBack(3, r.notes.get(3).withUser.since)

  await r.runsCode(1, "a", ["http://shop.example"])
  await r.opened(2, "a", 1); await r.moved(2, "d2") // The page in 1 has opened it.
  assert.match(r.handOverRefused("a").message, /tab 1, 2,/)
  assert.equal(r.handOverRefused("b"), undefined)
  // It may have put something into the other tab, and that is still there when its own is gone.
  await r.moved(2, "d2 again")
  await r.gone(1)
  r = await Rules.load()
  assert.match(r.handOverRefused("a").message, /tab 2,/)
  await r.opened(4, "a", 2)
  assert.match(r.handOverRefused("a").message, /tab 2, 4,/)
  await r.gone(4)
  await r.moved(2, "d2 once more")
  assert.equal(r.handOverRefused("a"), undefined)
})

test("code runs only in a tab that no page elsewhere can reach", async () => {
  const b = browser({ 1: "d1", 2: "d2", 3: "d3", 4: "d4" })
  let r = await Rules.load()
  const may = (tab) => r.codeRefused("a", tab)?.code ?? "yes", all = () => [1, 2, 3, 4].map(may)
  await r.opened(1, "a"); await r.moved(1, "d1")
  assert.deepEqual(all(), ["yes", "not_supported", "not_supported", "not_supported"]) // Nothing is known of the others.
  // The user keeps what the page had opened, and it is no longer among the agent's tabs.
  await r.opened(2, "a", 1); await r.moved(2, "d2")
  await r.handOver(2, "Log in", "shop.example")
  await r.keep(2, r.notes.get(2).withUser.since)
  assert.deepEqual([r.ownerOf(2), may(1), may(2)], [undefined, "not_supported", "not_supported"])
  // The user has had it, and may have opened something from it.
  await r.opened(3, "a"); await r.moved(3, "d3")
  await r.handOver(3, "Log in", "shop.example")
  await r.handBack(3, r.notes.get(3).withUser.since)
  assert.equal(may(3), "not_supported")
  // The user has opened something from it without having been given it.
  await r.opened(4, "a"); await r.moved(4, "d4")
  assert.equal(may(4), "yes")
  await r.parted(4)
  assert.equal(may(4), "not_supported")
  r = await Rules.load()
  assert.deepEqual([may(1), may(3), may(4)], ["not_supported", "not_supported", "not_supported"])
  await assert.rejects(r.runsCode(4, "a", []), { code: "not_supported" })
  assert.deepEqual(r.coded, [])
  // The worker alone may sleep. While the browser or the extension was gone, nobody saw what opened.
  await r.opened(5, "a"); b.tabs[5] = "d5"; await r.moved(5, "d5")
  r = await Rules.load()
  assert.equal(may(5), "yes")
  b.restart()
  r = await Rules.load()
  assert.deepEqual([r.ownerOf(5), may(5)], ["a", "not_supported"])
})

test("questions never get a number that was used before a restart", async () => {
  browser({ 1: "d1" })
  const click = deed({ action: "Submit", target: { kind: "Submit", element: "e", text: "Send", name: "", href: "", download: false, context: "", form: "NoForm", unnamed_image: false, loose_changes: false } })
  const ask = async () => { const r = await Rules.load(); await r.opened(1, "a"); return [r, r.core.call(click, Date.now()).Ask.id] }
  const [, first] = await ask()
  await new Promise((r) => setTimeout(r, 5))
  const [r, second] = await ask()
  assert.ok(second > first, `${first}, then ${second}`)
  assert.equal(r.core.change({ Approve: { ask: first } }, Date.now()), false)
})

test("a stop that cannot be read is a stop, and what else cannot be read lets nobody in", async () => {
  for (const [stopped, is] of [[undefined, false], [false, false], [true, true], ["false", true], [null, true], [0, true]]) {
    browser({}, { local: { ...(stopped !== undefined && { stopped }) } })
    assert.equal((await Rules.load()).core.state.stopped, is, String(stopped))
  }
  browser({}, { local: { sites: { opened: "all" } } })
  await assert.rejects(Rules.load(), /cannot be read/)
})

test("a stop that comes while the last one is being lifted holds", async () => {
  const b = browser({})
  const r = await Rules.load()
  await r.stop()
  const lifting = r.resume(), stopping = r.stop()
  assert.deepEqual([await lifting, await stopping], [false, undefined])
  assert.deepEqual([r.core.state.stopped, b.storage.local.kept.stopped, (await Rules.load()).core.state.stopped], [true, true, true])
  assert.equal(await r.resume(), true)
  assert.deepEqual([r.core.state.stopped, b.storage.local.kept.stopped], [false, false])
})

test("an agent whose way with final actions cannot be read asks", async () => {
  const b = browser({}, { agents: [agent("a", { finals: "OnItsOwn" }), agent("b", { finals: "Maybe" }), agent("c", { finals: undefined })] })
  const r = await Rules.load()
  assert.deepEqual(r.core.state.agents.map((a) => [a.id, a.finals]), [["a", "OnItsOwn"], ["b", "AskFirst"], ["c", "AskFirst"]])
  // New rights do not move it, whatever they say. Only the user's own choice does.
  assert.equal(await r.setAgent(agent("b", { finals: "OnItsOwn" })), false)
  assert.equal(await r.setAgent(agent("b", { level: "ReadOnly" })), true)
  assert.equal(await r.setFinals("b", "OnItsOwn"), true)
  assert.deepEqual([b.rights.get("b").rights.level, b.rights.get("b").rights.finals], ["ReadOnly", "OnItsOwn"])
})
