// The page scripts have their own SHA-256, because the browser's exists on secure pages only.
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import fs from "node:fs"
import test from "node:test"
import vm from "node:vm"

const world = vm.createContext({ TextEncoder })
vm.runInContext(fs.readFileSync(new URL("../extension/dist/page-hash.js", import.meta.url), "utf8"), world)

test("the page scripts' SHA-256 agrees with Node's, at every length around a block", () => {
  for (const text of [...Array.from({ length: 200 }, (_, n) => "a".repeat(n)), "æøå 🦊", "x".repeat(100_000)])
    assert.equal(world.Page.sha256(text), createHash("sha256").update(text).digest("hex"), `length ${text.length}`)
})
