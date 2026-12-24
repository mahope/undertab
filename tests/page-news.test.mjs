// What an answer says is new on a page, from the lines before and the lines now.
import assert from "node:assert/strict"
import fs from "node:fs"
import test from "node:test"
import vm from "node:vm"

const world = vm.createContext({})
vm.runInContext(fs.readFileSync(new URL("../extension/dist/page-news.js", import.meta.url), "utf8"), world)
const difference = (before, now) => structuredClone(world.Page.difference(before, now))

test("only lines that are new or different are told, and … stands for the rest", () => {
  assert.deepEqual(difference(["# Shop", "one", "two"], ["# Shop", "one", "new", "two"]), { now: ["…", "new", "…"], gone: [] })
  assert.deepEqual(difference(["a", "b"], ["a", "b"]), { now: [], gone: [] })
  assert.deepEqual(difference([], ["a", "b"]), { now: ["a", "b"], gone: [] })
})

test("what is no longer there is told, unless it is an element that looks different now", () => {
  assert.deepEqual(difference(["[k-1] button \"Buy\"", "Sale"], ["[k-1] button \"Buy\" (disabled)"]), { now: ["[k-1] button \"Buy\" (disabled)"], gone: ["Sale"] })
  // The same text on another element is another element.
  assert.deepEqual(difference(["[k-1] button \"Buy\""], ["[k-2] button \"Buy\""]), { now: ["[k-2] button \"Buy\""], gone: ["[k-1] button \"Buy\""] })
})

test("the same line twice counts twice", () => {
  assert.deepEqual(difference(["Delete"], ["Delete", "Delete"]), { now: ["…", "Delete"], gone: [] })
  assert.deepEqual(difference(["Delete", "x", "Delete"], ["Delete", "x"]), { now: [], gone: ["Delete"] })
})

test("only the last looks are remembered", () => {
  const { remember, lookedAt } = world.Page, first = remember(["a"]), rest = [1, 2, 3, 4].map((n) => remember([`${n}`]))
  assert.equal(lookedAt(first), undefined)
  assert.deepEqual([...lookedAt(rest.at(-1))], ["4"])
  world.Page.forgetLooks()
  assert.equal(lookedAt(rest.at(-1)), undefined)
})
