// The core reads addresses itself. If it ever read one differently from the browser, a blocked site
// could be opened under another name. So: whatever text the core allows, the browser's own parser
// must find the same harmless site in it. Node uses the parser of the same standard.
import assert from "node:assert/strict"
import test from "node:test"
import { deed, newPolicy, agent } from "./core.mjs"

let seed = 20261223
const random = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return Math.floor((seed / 2 ** 32) * n) }
const pick = (list) => list[random(list.length)]
const some = (from, most) => Array.from({ length: random(most + 1) }, () => pick(from)).join("")

const BLOCKED = ["bank.example", "xn--bnk-ula.example", "192.0.2.7", "[2001:db8::7]"]
const parts = {
  scheme: ["https", "http", "HTTPS", "hTTp", "chrome", "javascript", "blob:https", "view-source:http", "", " https", "ht\ttp"],
  slashes: ["://", "://", "://", ":", ":/", ":///", ":\\\\", ":/\\"],
  user: ["", "", "", "shop.example@", "a:b@", "@", "bank.example\\@", "shop.example/@", "shop.example?@", "shop.example#@"],
  sub: ["", "", "www.", "WWW.", "a-b.c_d.", ".", "b\u00ad", "shop.example.", "\t"],
  host: [...BLOCKED, "BANK.example", "bänk.example", "bank。example", "ｂank.example", "b%61nk.example", "bank%2eexample", "0xc0000207", "3221225991", "192.0.519", "0300.0.2.7", "192.0.2.7.", "[::ffff:192.0.2.7]", "[2001:DB8:0::7]", "[::ffff:c000:207]", "shop.example", "mybank.example", "bank.example.test", "192.0.2.70"],
  dot: ["", "", ".", "..", "\u3002"],
  port: ["", "", ":443", ":80", ":8443", ":", ":0", ":99999", ":080"],
  rest: ["", "/", "/x?y#z", "?bank.example", "#@shop.example", "\\@shop.example", "/%2e%2e/", " ", "\n"],
}
const text = () => random(6) === 0 ? some("htps:/\\.@#?[]%0x1ab\t bank.exmpl", 40) : Object.values(parts).map(pick).join("")

const p = newPolicy(BLOCKED)
p.change({ SetAgent: { agent: agent("a") } }, 0)
const allows = (url) => p.call(deed({ action: "Open", tab: 0, touches: [url] }), 0) === "Allow"
/** A judge of its own, on the browser's reading. */
const isBlocked = ({ hostname }) => {
  const h = hostname.replace(/\.$/, "")
  return ["bank.example", "xn--bnk-ula.example"].some((s) => h === s || h.endsWith(`.${s}`)) || h === "192.0.2.7" || h === "[2001:db8::7]" || h === "[::ffff:c000:207]"
}

test("nothing the core allows is blocked in the browser's eyes", () => {
  const n = 60_000
  let allowed = 0, blocked = 0
  for (let i = 0; i < n; i++) {
    const url = text()
    const read = URL.canParse(url) ? new URL(url) : undefined
    if (read && isBlocked(read)) blocked++
    if (!allows(url)) continue
    allowed++
    assert.ok(read, JSON.stringify(url))
    assert.ok(/^https?:$/.test(read.protocol) && !read.username && !read.password && !isBlocked(read), JSON.stringify(url))
  }
  // Without both kinds the test would say nothing.
  assert.ok(allowed > n / 100 && blocked > n / 20, `${allowed} allowed, ${blocked} blocked`)
})

test("what the browser has cleaned up is judged by site alone", () => {
  let checked = 0
  for (let i = 0; i < 60_000; i++) {
    const url = text()
    if (!URL.canParse(url)) continue
    const read = new URL(url)
    if (!/^https?:$/.test(read.protocol) || read.username || read.password || read.port === "0") continue
    // Names no real site has, which the core refuses and the browser reads.
    if (/\.\.|^\.|[^a-z0-9.\-_[\]:]/.test(read.hostname)) continue
    checked++
    assert.equal(allows(read.href), !isBlocked(read), read.href)
  }
  assert.ok(checked > 5_000, `${checked}`)
})
