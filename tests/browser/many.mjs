// What is it about many open tabs that keeps the browser from drawing one with frames?
// node many.mjs <vivaldi|chrome> <what the other tabs are> [minutes]
import { sleep, suite, withLab } from "./lab.mjs"
import { serve } from "./own-site.mjs"

const [kind, others, minutes = "9"] = process.argv.slice(2), ends = Date.now() + minutes * 60_000
const site = await serve({
  "/one": () => "<title>one</title><body style='background:#eef'><h1>One page</h1>",
  "/three": (u) => `<title>three</title><body style='margin:40px'><iframe style="width:500px;height:300px;transform:rotate(15deg)" src="http://${u.searchParams.get("a") ?? "pay.test"}:${u.port}/middle?b=${u.searchParams.get("b") ?? "card.test"}"></iframe>`,
  "/middle": (u) => `<title>middle</title><body style='margin:0'><iframe style="width:420px;height:160px" src="http://${u.searchParams.get("b")}:${u.port}/inner"></iframe>`,
  "/inner": () => "<title>inner</title><body style='background:#fee'><h1>Pay</h1><input value=1>",
})
/** The tabs that stay: where they are, and whether a picture of each has been taken. */
const KINDS = {
  "one": [() => ["shop.test", "/one"], false], "one-pictured": [() => ["shop.test", "/one"], true],
  "frames": [() => ["shop.test", "/three"], false], "frames-pictured": [() => ["shop.test", "/three"], true],
  "own-sites": [(i) => [`top${i}.test`, `/three?a=mid${i}.test&b=low${i}.test`], false], "own-sites-pictured": [(i) => [`top${i}.test`, `/three?a=mid${i}.test&b=low${i}.test`], true],
}
const [where, pictured] = KINDS[others], steps = []
const out = await withLab(kind, { limitMs: minutes * 60_000 + 150_000 }, async (lab) => {
  const a = await lab.agent(), { user } = await suite(lab, a), left = []
  const shoot = async (tab) => { const r = await a.ask({ do: "screenshot", tab, format: "png" }); return !r.error || (/does not draw/.test(r.message) ? false : `${r.error}: ${r.message}`) }
  const open = async (host, path) => { const r = await a.ask({ do: "open", url: site.at(host, path) }); if (r.tab === undefined) throw new Error(`open: ${JSON.stringify(r).slice(0, 200)}`); await sleep(300); return r.tab }
  /** Opens a page with frames and one without, takes a picture of each, and closes them. */
  const probe = async (times) => {
    const got = { frames: 0, plain: 0, of: 0, other: [] }
    for (let i = 0; i < times && Date.now() < ends; i++) {
      got.of++
      for (const [what, path] of [["frames", "/three"], ["plain", "/one"]]) {
        const tab = await open("shop.test", path), ok = await shoot(tab)
        if (ok === false) got[what]++; else if (ok !== true) got.other.push(ok)
        await a.ask({ do: "close", tab })
      }
    }
    return got
  }
  let missed = 0
  try {
    for (const many of [0, 10, 20, 25, 30, 40, 60]) {
      while (left.length < many && Date.now() < ends) { const tab = await open(...where(left.length)); if (pictured && await shoot(tab) !== true) missed++; left.push(tab) }
      steps.push({ open: left.length, missed, ...await probe(12) })
    }
    // And is it well again when they are gone?
    for (const many of [30, 10, 0]) { while (left.length > many) await a.ask({ do: "close", tab: left.shift() }); await sleep(500); steps.push({ closedTo: many, ...await probe(8) }) }
  } catch (e) { steps.push({ stopped: String(e.message).slice(0, 300) }) }
  return { user: await user() }
})
console.log(JSON.stringify({ kind, others, user: out.user.untouched }))
for (const s of steps) console.log(JSON.stringify(s))
site.close()
