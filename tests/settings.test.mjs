// Where the user has let agents click with the browser's own input, and whether boxes about cookies are answered.
import assert from "node:assert/strict"
import test from "node:test"
import { readSettings, realClicksOn } from "../extension/dist/settings.js"

const stored = (settings) => { globalThis.chrome = { storage: { local: { get: async () => (settings === undefined ? {} : { settings }) } } }; return readSettings() }

test("no site is on until the user turns one on", async () => {
  for (const kept of [undefined, {}, { realClicks: null }, { realClicks: "shop.example" }, { realClicks: [""] }, { realClicks: [7] }])
    assert.equal(realClicksOn(await stored(kept), "https://shop.example/"), false, JSON.stringify(kept))
})

test("a site counts for itself and what is under it, and for nothing else", async () => {
  const settings = await stored({ realClicks: ["shop.example"] })
  for (const address of ["https://shop.example/a?b", "http://www.shop.example:8080", "https://a.b.shop.example"]) assert.equal(realClicksOn(settings, address), true, address)
  for (const address of ["https://notshop.example", "https://shop.example.evil.test", "https://example", "https://evil.test/shop.example", "https://shop.example@evil.test", "ftp://shop.example", "chrome://shop.example", "null", ""])
    assert.equal(realClicksOn(settings, address), false, address)
})

test("boxes about cookies are answered until the user turns it off, and only then not", async () => {
  for (const kept of [undefined, {}, { necessaryCookies: null }, { necessaryCookies: "false" }, { necessaryCookies: true }]) assert.equal((await stored(kept)).necessaryCookies, true, JSON.stringify(kept))
  assert.equal((await stored({ necessaryCookies: false })).necessaryCookies, false)
})
