// What the user's windows build on, without a browser: who is heard, what a site is, and text from others.
import assert from "node:assert/strict"
import test from "node:test"
import { plain } from "../extension/dist/plain.js"
import { readChoices } from "../extension/dist/rules.js"
import { fromOurPage, siteIn } from "../extension/dist/windows.js"

test("only our own pages are heard, not our scripts beside a page and nobody else's", () => {
  const ours = "chrome-extension://own/"
  globalThis.chrome = { runtime: { id: "own", getURL: (path) => ours + path } }
  assert.equal(fromOurPage({ id: "own", url: `${ours}panel.html#a` }), true)
  for (const sender of [{ id: "own", url: "https://shop.example/" }, { id: "own", url: `https://shop.example/${ours}` }, { id: "own", url: "chrome-extension://ownx/panel.html" }, { id: "own" }, { id: "other", url: `${ours}panel.html` }, { url: `${ours}panel.html` }, {}])
    assert.equal(fromOurPage(sender), false, JSON.stringify(sender))
})

test("a site is read the way the browser does, and anything else is none", () => {
  for (const [typed, site] of [["Shop.Example", "shop.example"], [" https://shop.example:8080/a?b#c ", "shop.example"], ["shop.example.", "shop.example"], ["blåbær.example", "xn--blbr-roah.example"], ["user@shop.example", "shop.example"], ["127.1", "127.0.0.1"]])
    assert.equal(siteIn(typed), site, typed)
  for (const typed of ["", " ", "two words", "chrome://settings", "chrome-extension://own/panel.html", "file:///etc", "javascript:alert(1)", "http://", "a..b/ c"]) assert.equal(siteIn(typed), "", typed)
})

test("text from others is shown plainly: one line, nothing hidden, nothing turned around, and cut with a mark", () => {
  assert.deepEqual(plain("Delete order"), { text: "Delete order", hidden: false, cut: false })
  assert.deepEqual(plain("a\n\n b\t\u2028c\u3164d"), { text: "a b c d", hidden: false, cut: false })
  for (const sign of ["\u202e", "\u2066", "\u200b", "\u200e", "\u0000", "\u001b", "\u{e0041}", "\ue000"]) assert.deepEqual(plain(`Al${sign}low`), { text: "Allow", hidden: true, cut: false }, sign.codePointAt(0).toString(16))
  assert.deepEqual(plain(`e${"\u0301".repeat(40)}`).text.length, 3)
  const { text, cut } = plain("🦊".repeat(300), 100)
  assert.deepEqual([[...text].length, text.endsWith("🦊…"), cut], [100, true, true])
  assert.equal(plain("👩‍👩‍👧 ok").hidden, false)
})

test("choices that cannot be read are not taken for none", () => {
  assert.deepEqual(readChoices(undefined), { opened: [], closed: [], openedGroups: [], closedGroups: [] })
  for (const kept of [null, {}, { opened: [], closed: "a", openedGroups: [], closedGroups: [] }, { opened: [1], closed: [], openedGroups: [], closedGroups: [] }]) assert.throws(() => readChoices(kept), /cannot be read/)
})
