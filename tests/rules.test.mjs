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
  // Continue is kept as well, until the agent goes on. That the user knows it changes nothing for the agent.
  assert.equal(await r.handBack(3, r.notes.get(3).withUser.since), true)
  b.restart(); r = await Rules.load()
  const given = r.notes.get(3).givenBack
  assert.deepEqual([given.message, given.site, r.isWithUser(3), await r.know(3, given.since + 1), await r.know(3, given.since)], ["Log in", "shop.example", false, false, true])
  r = await Rules.load()
  assert.deepEqual([r.notes.get(3).givenBack.known, await r.tookUp(3), await r.tookUp(3), r.notes.get(3).givenBack], [true, true, false, undefined])
  await r.handOver(1, "Look", ""); await r.handBack(1, r.notes.get(1).withUser.since); await r.handOver(1, "Again", "")
  assert.equal(r.notes.get(1).givenBack, undefined)
})

test("a tab that the user has had in front is not unseen, also when they came before it was noted as the agent's", async () => {
  browser({ 1: "d1", 2: "d2", 3: "d3" })
  const r = await Rules.load()
  await r.opened(1, "a", true)
  await r.looked(2)
  await r.opened(2, "a", true)
  await r.opened(3, "a", true)
  await r.looked(3)
  assert.deepEqual([1, 2, 3].map((t) => r.notes.get(t).unseen), [true, undefined, undefined])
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
  for (const paused of [null, "a", [1], { a: true }]) {
    browser({}, { local: { paused } })
    await assert.rejects(Rules.load(), /cannot be read/, JSON.stringify(paused))
  }
})

test("a stop and a pause that the core fails to carry out are kept on disk too", async () => {
  const b = browser({ 1: "d1" })
  const fail = (r) => { const core = r.core.core; r.core.core = { ...core, policy_change: (at, _, ...rest) => core.policy_change(at, 0xffffffff, ...rest) } }
  let r = await Rules.load()
  await r.opened(1, "a")
  await r.moved(1, "d1")
  let { version } = r
  fail(r)
  assert.equal(await r.pause("a"), true)
  assert.ok(r.version > version)
  assert.deepEqual([b.storage.local.kept.paused, r.core.call(read(1), Date.now())], [["a"], { Deny: { why: "AgentPaused" } }])
  version = r.version
  fail(r)
  await r.stop()
  assert.ok(r.version > version)
  assert.deepEqual([b.storage.local.kept.stopped, r.core.call(read(1), Date.now())], [true, { Deny: { why: "Stopped" } }])
  r = await Rules.load()
  assert.deepEqual([r.core.state.stopped, r.core.state.paused], [true, ["a"]])
  assert.equal(await r.resume(), true)
  assert.deepEqual(r.core.call(read(1), Date.now()), { Deny: { why: "AgentPaused" } })
  assert.equal(await r.unpause("a"), true)
  assert.equal(r.core.call(read(1), Date.now()), "Allow")
})

test("a pause outlives the worker and ends with the agent, and one that comes while it is being lifted holds", async () => {
  const b = browser({}, { agents: [agent("a"), agent("b")] }), list = (r, id) => r.core.call({ ...deed({ action: "List", tab: 0 }), agent: id }, Date.now())
  let r = await Rules.load()
  assert.deepEqual([await r.pause("nobody"), await r.pause("a"), await r.unpause("b")], [false, true, false])
  r = await Rules.load()
  assert.deepEqual([list(r, "a").Deny?.why, list(r, "b")], ["AgentPaused", "Allow"])
  const lifting = r.unpause("a"), pausing = r.pause("a")
  assert.deepEqual([await lifting, await pausing, list(r, "a").Deny?.why, b.storage.local.kept.paused], [false, true, "AgentPaused", ["a"]])
  const { set } = b.storage.local
  b.storage.local.set = async () => { throw new Error("the disk is full") }
  await assert.rejects(r.unpause("a"), /full/)
  assert.equal(list(r, "a").Deny?.why, "AgentPaused")
  b.storage.local.set = set
  assert.equal(await r.unpause("a"), true)
  assert.deepEqual([list(r, "a"), list(await Rules.load(), "a")], ["Allow", "Allow"])
  await r.pause("a"); await r.removeAgent("a")
  assert.deepEqual(b.storage.local.kept.paused, [])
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
