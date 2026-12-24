// What the user's windows build on, without a browser: who is heard, what a site is, and text from others.
import assert from "node:assert/strict"
import test from "node:test"
import { plain, siteText } from "../extension/dist/plain.js"
import { readChoices } from "../extension/dist/rules.js"
import { fromOurPage, siteIn, siteState } from "../extension/dist/windows.js"
import { blockedSites } from "../extension/dist/policy.js"
import { deed, withAgent } from "./core.mjs"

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

test("where there is little room, the end of a site's name is kept", () => {
  assert.equal(siteText("shop.test"), "shop.test")
  const text = siteText(`accounts.shop.test.${"a".repeat(60)}.attacker-site.test`)
  assert.deepEqual([text.length, text[0], text.endsWith(".attacker-site.test")], [60, "…", true])
})

test("the window tells of a site what the core does, whatever has been opened and closed", () => {
  const list = [{ id: "banks", title: "", sites: ["bank.test", "pay.shop.test"] }, { id: "mail", title: "", open: true, sites: ["mail.test"] }]
  const names = ["shop.test", "sub.shop.test", "pay.shop.test", "a.pay.shop.test", "bank.test", "my.bank.test", "mail.test", "in.mail.test", "notshop.test", "test"], some = ["shop.test", "sub.shop.test", "pay.shop.test", "bank.test", "my.bank.test", "in.mail.test"]
  // Each of them left alone, opened or closed, with each group open or closed.
  for (let n = 0; n < 3 ** some.length; n++) for (const flipped of [[], ["banks"], ["mail"]]) {
    const pick = (what) => some.filter((_, i) => Math.floor(n / 3 ** i) % 3 === what), opened = pick(1), closed = pick(2), openedGroups = flipped.filter((g) => g === "banks"), closedGroups = flipped.filter((g) => g === "mail")
    const shut = blockedSites({ groups: list }, { opened, closed, openedGroups, closedGroups }), sites = { groups: list.map((g) => ({ ...g, open: !!g.open, closed: g.open ? closedGroups.includes(g.id) : !openedGroups.includes(g.id) })), opened, closed }
    // The core itself for some of them: it takes longer.
    const core = n % 37 === 0 && withAgent(shut)
    for (const name of names) {
      const told = siteState(sites, name), want = shut.some((s) => name === s || name.endsWith(`.${s}`)), say = JSON.stringify({ name, opened, closed, flipped, told })
      assert.equal(told.closed, want, say)
      if (core) assert.equal(JSON.stringify(core.call(deed({ touches: [`https://${name}/`] }), 0)).includes("BlockedSite"), want, say)
      if (told.closed) assert.ok(shut.includes(told.at) && (told.by === "user" ? closed : list.flatMap((g) => g.sites)).includes(told.at), say)
    }
  }
})

test("choices that cannot be read are not taken for none", () => {
  assert.deepEqual(readChoices(undefined), { opened: [], closed: [], openedGroups: [], closedGroups: [] })
  for (const kept of [null, {}, { opened: [], closed: "a", openedGroups: [], closedGroups: [] }, { opened: [1], closed: [], openedGroups: [], closedGroups: [] }]) assert.throws(() => readChoices(kept), /cannot be read/)
})
