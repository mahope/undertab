// The compiled policy core behind the extension's own loader.
import assert from "node:assert/strict"
import test from "node:test"
import { blockedSites } from "../extension/dist/policy.js"
import { agent, button, deed, module, newPolicy, siteList, withAgent } from "./core.mjs"

const denied = (why) => ({ Deny: { why } })

test("the module asks for nothing from outside", () => {
  assert.deepEqual(WebAssembly.Module.imports(module), [])
})

test("a call, a question, a yes, and one use of it", () => {
  const p = withAgent(), submit = deed({ action: "Submit", target: button })
  assert.equal(p.call(deed(), 0), "Allow")
  assert.deepEqual(p.call(submit, 0), { Ask: { id: 1, why: "AlwaysAsks" } })
  assert.deepEqual(p.call(submit, 1, 1), { Ask: { id: 1, why: "AlwaysAsks" } })
  assert.equal(p.change({ Approve: { ask: 1 } }, 2), true)
  assert.equal(p.call(submit, 3, 1), "Allow")
  assert.deepEqual(p.call(submit, 4, 1), denied("ApprovalVoid"))
  p.change("Stop", 5)
  assert.deepEqual(p.call(deed(), 6), denied("Stopped"))
})

test("input the core cannot read is refused and changes nothing", () => {
  const p = withAgent(), before = structuredClone(p.state)
  for (const bad of [{ action: "Fly" }, { touches: null }, { tab: -1 }, { tab: 1.5 }, { page: undefined }, { target: {} }]) assert.deepEqual(p.call(deed(bad), 0), denied("Malformed"), JSON.stringify(bad))
  // A missing limit must not read as no limit.
  for (const missing of ["level", "scope", "script", "until"]) assert.equal(p.change({ SetAgent: { agent: agent("a", { [missing]: undefined }) } }, 0), false, missing)
  assert.equal(p.change({ Forget: {} }, 0), false)
  assert.deepEqual(p.state, before)
})

test("a long text comes back whole", () => {
  const p = withAgent(), detail = "æ".repeat(300_000)
  assert.ok(p.call(deed({ action: "Upload", target: button, detail }), 0).Ask)
  assert.equal(p.state.asks[0].deed.detail, detail)
})

test("memory does not grow", () => {
  const p = withAgent()
  for (let i = 0; i < 200; i++) p.call(deed(), i)
  const { memory } = p.core, before = memory.buffer.byteLength
  for (let i = 0; i < 5_000; i++) p.call(deed(), i)
  assert.equal(memory.buffer.byteLength, before)
})

test("every site on the shipped list is read and blocked, once", () => {
  const all = siteList.groups.flatMap((g) => g.sites)
  assert.equal(new Set(all).size, all.length)
  for (const g of siteList.groups) assert.ok(g.source.includes("http"), g.id)
  const p = withAgent()
  assert.equal(p.change({ SetBlocked: { sites: all } }, 0), true)
  for (const site of all) {
    // Written as a browser writes it, so a misspelled entry would show here.
    assert.equal(new URL(`https://${site}/`).hostname, site)
    for (const url of [`https://${site}/`, `http://login.${site}:8080/x`]) assert.deepEqual(p.call(deed({ action: "Open", touches: [url] }), 0), denied("BlockedSite"), url)
  }
  for (const url of ["https://www.google.com/", "https://github.com/", "https://www.borger.dk/", "https://www.dr.dk/", "https://stripe.example/"]) assert.equal(p.call(deed({ action: "Open", touches: [url] }), 0), "Allow", url)
})

test("the user's changes to the list win", () => {
  const sites = blockedSites(siteList, { opened: ["paypal.com"], closed: ["mail.example"] })
  assert.ok(!sites.includes("paypal.com") && sites.includes("mail.example") && sites.includes("danskebank.dk"))
})
