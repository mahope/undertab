// The page scripts tell an element from a frame by a list of types. One that is not on it is never recognised there.
import assert from "node:assert/strict"
import fs from "node:fs"
import test from "node:test"

const folder = new URL("../extension/src/", import.meta.url)
const source = fs.readdirSync(folder).filter((f) => /^page.*\.ts$/.test(f)).map((f) => fs.readFileSync(new URL(f, folder), "utf8")).join("\n")

test("every type of node that the page scripts ask for is on the list", () => {
  const list = source.match(/const KNOWN_BY[^=]*= \[([^]*?)\n  \]/)[1], known = new Set([...list.matchAll(/\[(\w+), "/g)].map((m) => m[1]))
  const asked = new Set([...source.matchAll(/instanceof ((?:HTML|SVG|MathML)\w*|Element|Document\w*|ShadowRoot|Text)\b/g)].map((m) => m[1]))
  assert.ok(asked.size > 15)
  assert.deepEqual([...asked].filter((type) => !known.has(type)), [])
})
