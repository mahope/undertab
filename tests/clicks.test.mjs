// The browser test of clicks goes red for anything but the clicks that are known not to work. This tries that rule.
import assert from "node:assert/strict"
import test from "node:test"
import { KNOWN, unexpected } from "./browser/clicks-known.mjs"
import { CASES } from "./browser/pages.mjs"

const names = Object.keys(CASES), tools = Object.entries(KNOWN).filter(([, k]) => k.tool)
/** What a run gives when only the known ones fail. */
const run = () => ({
  results: Object.fromEntries(names.map((n) => [n, KNOWN[n] ? { hit: false, ...(KNOWN[n].tool && { error: `not_supported: use ${KNOWN[n].tool}` }) } : { hit: true }])),
  others: Object.fromEntries(tools.map(([n]) => [n, { hit: true }])),
})

test("nine clicks are known not to work, and nothing is wrong when only they fail", () => {
  assert.equal(Object.keys(KNOWN).length, 9)
  const { results, others } = run()
  assert.deepEqual(unexpected(names, results, others), [])
})

test("another click that fails is told, also when a known one works in its place", () => {
  for (const name of names.filter((n) => !KNOWN[n])) {
    const { results, others } = run()
    results[name] = { hit: false }
    results["window.open"] = { hit: true }
    assert.deepEqual(unexpected(names, results, others), [`${name}: the click did nothing`])
  }
})

test("a tool that does not do it, and a refusal that does not name it, are told", () => {
  for (const [name, { tool }] of tools) {
    const a = run(), b = run()
    a.others[name].hit = false
    b.results[name].error = "failed"
    assert.deepEqual(unexpected(names, a.results, a.others), [`${name}: ${tool} did not do it`])
    assert.deepEqual(unexpected(names, b.results, b.others), [`${name}: the refusal does not name ${tool}`])
  }
})

test("a known click that fails in another way is told", () => {
  const { results, others } = run()
  results["window.open"].error = "timeout"
  assert.deepEqual(unexpected(names, results, others), ["window.open: timeout"])
})

test("what was never tried does not count as working", () => {
  const { results, others } = run()
  assert.equal(unexpected(names, {}, {}).length, names.length - 9 + 2 * tools.length)
  assert.deepEqual(unexpected(names.filter((n) => n !== "slider"), results, others), ["slider: was not tried"])
})
