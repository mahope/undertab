// The compiled policy module, loaded the way the extension loads it.
import assert from "node:assert/strict"
import fs from "node:fs"
import test from "node:test"

const bytes = fs.readFileSync(new URL("../build/policy.wasm", import.meta.url))

test("the module asks for nothing from outside", () => {
  assert.deepEqual(WebAssembly.Module.imports(new WebAssembly.Module(bytes)), [])
})

test("decisions match the rules, and memory does not grow", () => {
  const e = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports
  e.__wasm_call_ctors?.()
  const put = (text) => {
    const b = new TextEncoder().encode(text), at = e.blood_alloc(b.length, 16) >>> 0
    assert.ok(at)
    new Uint8Array(e.memory.buffer, at, b.length).set(b)
    return [at, b.length]
  }
  const blocked = put("bank.example\nvault.test")
  const ask = (host, action, flags) => { const h = put(host); const r = e.policy_decide(...h, ...blocked, action, flags); e.blood_free(...h); return r }
  assert.equal(ask("shop.test", 0, 1), 0)
  assert.equal(ask("shop.test", 2, 1), 1)
  assert.equal(ask("shop.test", 2, 5), 0)
  assert.equal(ask("shop.test", 99, 1), 1)
  assert.equal(ask("shop.test", 0, 3), 2)
  assert.equal(ask("shop.test", 0, 0), 3)
  assert.equal(ask("www.BANK.example", 0, 5), 4)
  assert.equal(ask("", 0, 1), 5)
  const before = e.memory.buffer.byteLength
  for (let i = 0; i < 100_000; i++) ask("www.shop.test", 1, 1)
  assert.equal(e.memory.buffer.byteLength, before)
})
