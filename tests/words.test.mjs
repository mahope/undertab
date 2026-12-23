// The texts of the user's windows, without a browser: every language has all of them, and the right one is chosen.
import assert from "node:assert/strict"
import fs from "node:fs"
import test from "node:test"
import { readSettings } from "../extension/dist/settings.js"
import { da } from "../extension/dist/words-da.js"
import { en } from "../extension/dist/words-en.js"
import { languageOf } from "../extension/dist/words.js"

const root = new URL("..", import.meta.url), read = (file) => fs.readFileSync(new URL(file, root), "utf8")
/** Every text with the way to it. For a function its number of arguments, for a text the places it has for others' words. */
function* texts(at, way = "") {
  if (typeof at === "function") yield [way, `function of ${at.length}`]
  else if (typeof at === "string") yield [way, `text ${(at.match(/\{\w+\}/g) ?? []).sort().join()}`]
  else for (const [key, value] of Object.entries(at)) yield* texts(value, `${way}.${key}`)
}
/** The texts themselves, with functions called on something that fits. */
function* said(at, way = "") {
  if (typeof at === "function") yield [way, [[2, 3], ["agent", "Click"], ["Click", "agent"], [["a.test", "b.test"]]].map((args) => { try { return String(at(...args)) } catch { return "undefined" } }).find((text) => !/undefined|NaN/.test(text)) ?? ""]
  else if (typeof at === "string") yield [way, at]
  else for (const [key, value] of Object.entries(at)) yield* said(value, `${way}.${key}`)
}

test("Danish has every text that English has, with room for the same things, and none besides", () => {
  assert.ok([...texts(en)].length > 250)
  assert.deepEqual(new Map([...texts(da)].sort()), new Map([...texts(en)].sort()))
})

test("no text is empty, and none was left in English", () => {
  const same = new Set([".name", ".badge.title", ".settings.languages.en", ".settings.languages.da"]), english = new Map(said(en))
  for (const [way, text] of said(da)) if (!way.startsWith(".quote")) assert.ok(text.trim(), `${way} is empty in Danish`)
  for (const [way, text] of english) assert.ok(text.trim(), `${way} is empty in English`)
  const left = [...said(da)].filter(([way, text]) => text.split(/\s+/).length > 2 && text === english.get(way) && !same.has(way)).map(([way]) => way)
  assert.deepEqual(left, [])
})

test("every text that a page asks for is there", () => {
  for (const file of ["settings.html", "history.html", "welcome.html", "panel.html"])
    for (const [, way] of read(`extension/ui/${file}`).matchAll(/data-word="([^"]+)"/g))
      for (const all of [en, da]) assert.equal(typeof way.split(".").reduce((at, key) => at?.[key], all), "string", `${file}: ${way}`)
})

test("the browser's own list of keys has the command in both languages", () => {
  const manifest = JSON.parse(read("extension/dist/manifest.json")), names = [...JSON.stringify(manifest).matchAll(/__MSG_(\w+)__/g)].map((m) => m[1])
  assert.deepEqual(names, ["stop"])
  for (const [folder, all] of [["en", en], ["da", da]]) assert.equal(JSON.parse(read(`extension/dist/_locales/${folder}/messages.json`)).stop.message, all.stop.button)
})

test("the browser's language is used, unless the user has chosen another", () => {
  for (const [chosen, browser, language] of [["auto", "da", "da"], ["auto", "da-DK", "da"], ["auto", "DA", "da"], ["auto", "en-US", "en"], ["auto", "de", "en"], ["auto", "", "en"], ["da", "en-US", "da"], ["en", "da-DK", "en"]])
    assert.equal(languageOf(chosen, browser).language, language, `${chosen} ${browser}`)
})

test("a language that cannot be read is none", async () => {
  const kept = (language) => { globalThis.chrome = { storage: { local: { get: async () => ({ settings: { language } }) } } }; return readSettings() }
  for (const [stored, language] of [["da", "da"], ["en", "en"], ["auto", "auto"], [undefined, "auto"], ["xx", "auto"], [7, "auto"], ["constructor", "auto"]]) assert.equal((await kept(stored)).language, language, String(stored))
})
