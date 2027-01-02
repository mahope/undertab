// The compiled policy core behind the extension's own loader.
import assert from "node:assert/strict"
import test from "node:test"
import { blockedSites, NO_CHOICES } from "../extension/dist/policy.js"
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
  assert.deepEqual(p.call(submit, 3, 1), { AllowFinal: { why: "AlwaysAsks" } })
  assert.deepEqual(p.call(submit, 4, 1), denied("ApprovalVoid"))
  p.change("Stop", 5)
  assert.deepEqual(p.call(deed(), 6), denied("Stopped"))
})

test("input the core cannot read is refused and changes nothing", () => {
  const p = withAgent(), before = structuredClone(p.state)
  for (const bad of [{ action: "Fly" }, { touches: null }, { tab: -1 }, { tab: 1.5 }, { page: undefined }, { target: {} }]) assert.deepEqual(p.call(deed(bad), 0), denied("Malformed"), JSON.stringify(bad))
  // A missing limit must not read as no limit.
  for (const missing of ["level", "finals", "scope", "script", "until"]) assert.equal(p.change({ SetAgent: { agent: agent("a", { [missing]: undefined }) } }, 0), false, missing)
  assert.equal(p.change({ Forget: {} }, 0), false)
  assert.deepEqual(p.state, before)
})

test("a long text comes back whole", () => {
  const p = withAgent(), detail = "æ".repeat(300_000)
  assert.ok(p.call(deed({ action: "Upload", target: button, detail }), 0).Ask)
  assert.equal(p.state.asks[0].deed.detail, detail)
})

test("a trap is an error, changes nothing, and the next call is judged as before", () => {
  const p = withAgent(), before = structuredClone(p.state), core = p.core
  // A length past the end of the memory: the real core traps, and then refuses every call.
  p.core = { ...core, policy_call: (at, _, ...rest) => core.policy_call(at, 0xffffffff, ...rest) }
  assert.throws(() => p.call(deed(), 0), WebAssembly.RuntimeError)
  assert.throws(() => core.blood_alloc(16, 16), WebAssembly.RuntimeError)
  assert.deepEqual(p.state, before)
  assert.equal(p.call(deed(), 0), "Allow")
  assert.deepEqual(p.call(deed({ tab: 2 }), 0), withAgent().call(deed({ tab: 2 }), 0))
  // A stack overflow is the engine's RangeError, not a trap, and leaves the instance as useless: here it traps inside
  // first, and the error that comes out is the engine's. It must not be hidden by a trap from freeing afterwards.
  const next = p.core, overflow = new RangeError("Maximum call stack size exceeded")
  p.core = { ...next, policy_call: (at, _, ...rest) => {
    assert.throws(() => next.policy_call(at, 0xffffffff, ...rest), WebAssembly.RuntimeError)
    throw overflow
  } }
  assert.throws(() => p.call(deed(), 0), (error) => error === overflow)
  assert.deepEqual(p.state, before)
  assert.equal(p.call(deed(), 0), "Allow")
})

/** The next change fails in the core: it traps, or it gives no answer. */
const failing = {
  trap: (p) => { const core = p.core; p.core = { ...core, policy_change: (at, _, ...rest) => core.policy_change(at, 0xffffffff, ...rest) } },
  "no answer": (p) => { const core = p.core; p.core = { ...core, policy_change: () => { p.core = core; return 0 } } },
}

test("stop and pause hold when the core fails, and do the same as when it does not", () => {
  const submit = (id, tab) => deed({ agent: id, tab, action: "Submit", target: button })
  const two = () => {
    const p = withAgent()
    p.change({ SetAgent: { agent: agent("b") } }, 0)
    p.change({ TabOpened: { tab: 2, agent: "b" } }, 0)
    for (const [ask, id] of [[1, "a"], [2, "b"]]) {
      assert.equal(p.call(submit(id, ask), 0).Ask.id, ask)
      assert.equal(p.change({ Approve: { ask } }, 0), true)
    }
    return p
  }
  const pause = { PauseAgent: { id: "a" } }
  for (const [how, fail] of Object.entries(failing)) {
    for (const change of ["Stop", pause]) {
      const p = two(), right = two(), what = `${how}: ${JSON.stringify(change)}`
      assert.equal(right.change(change, 1), true)
      fail(p)
      assert.equal(p.change(change, 1), true, what)
      assert.deepEqual(p.state, right.state, what)
      assert.deepEqual(p.call(deed(), 2), denied(change === "Stop" ? "Stopped" : "AgentPaused"), what)
      assert.deepEqual(p.call(submit("b", 2), 2, 2), change === "Stop" ? denied("Stopped") : { AllowFinal: { why: "AlwaysAsks" } }, what)
      // Once more changes nothing, and it is lifted in the same way.
      fail(p)
      assert.equal(p.change(change, 3), true, what)
      assert.deepEqual(p.state.paused, right.state.paused, what)
      assert.equal(p.change(change === "Stop" ? "Resume" : { ResumeAgent: { id: "a" } }, 4), true, what)
      assert.equal(p.call(deed(), 5), "Allow", what)
    }
    // Nothing else counts as done when the core fails.
    for (const change of ["Resume", { PauseAgent: { id: "nobody" } }, { Approve: { ask: 1 } }, { RemoveAgent: { id: "a" } }]) {
      const p = two(), before = structuredClone(p.state), what = `${how}: ${JSON.stringify(change)}`
      fail(p)
      if (how === "trap") assert.throws(() => p.change(change, 1), WebAssembly.RuntimeError, what)
      else assert.equal(p.change(change, 1), false, what)
      assert.deepEqual(p.state, before, what)
    }
  }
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
  for (const url of ["https://www.google.com/", "https://github.com/", "https://www.borger.dk/", "https://www.dr.dk/", "https://stripe.example/"]) assert.equal(p.call(deed({ action: "Open", touches: [url] }), 0), "Allow", url)
  assert.equal(p.change({ SetBlocked: { sites: all } }, 0), true)
  for (const site of all) {
    // Written as a browser writes it, so a misspelled entry would show here.
    assert.equal(new URL(`https://${site}/`).hostname, site)
    for (const url of [`https://${site}/`, `http://login.${site}:8080/x`]) assert.deepEqual(p.call(deed({ action: "Open", touches: [url] }), 0), denied("BlockedSite"), url)
  }
})

test("the user's changes to the list win", () => {
  const sites = blockedSites(siteList, { ...NO_CHOICES, opened: ["paypal.com"], closed: ["mail.example"] })
  assert.ok(!sites.includes("paypal.com") && sites.includes("mail.example") && sites.includes("danskebank.dk"))
})

test("a group is closed or opened in one go, and a site of its own counts before it", () => {
  const start = blockedSites(siteList, NO_CHOICES)
  for (const g of siteList.groups) {
    assert.equal(g.sites.some((s) => start.includes(s)), !g.open, g.id)
    const changed = blockedSites(siteList, { ...NO_CHOICES, [g.open ? "closedGroups" : "openedGroups"]: [g.id] })
    assert.equal(g.sites.every((s) => changed.includes(s) === !!g.open), true, g.id)
  }
  assert.deepEqual(siteList.groups.filter((g) => g.open).map((g) => g.id), ["webmail", "public", "health"])
  assert.ok(!blockedSites(siteList, { ...NO_CHOICES, closedGroups: ["webmail"], opened: ["mail.google.com"] }).includes("mail.google.com"))
})

test("the button for only the necessary cookies is let through without a question, and no other", () => {
  const p = withAgent(), box = { ...button, text: "Kun nødvendige", context: "Vi bruger cookies til statistik." }, consent = (more, page = {}) => p.call(deed({ action: "Consent", target: more && { ...box, ...more }, ...page }), 0)
  assert.equal(consent({}), "Allow")
  assert.deepEqual(consent({ text: "Accepter alle" }), denied("NotNecessary"))
  assert.deepEqual(consent(null), denied("Malformed"))
  assert.deepEqual(consent({}, { touches: ["https://www.danskebank.dk/"] }), denied("BlockedSite"))
  assert.deepEqual(consent({}, { tab: 2 }), denied("ForeignTab"))
  p.change({ SetAgent: { agent: agent("a", { level: "ReadOnly" }) } }, 0)
  assert.deepEqual(consent({}), denied("ReadOnly"))
})
