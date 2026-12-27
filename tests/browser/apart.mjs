// Does a tab get drawn in a window of its own, and does the browser's sleep for tabs have a say?
// node apart.mjs <vivaldi|chrome> <plain|small|minimized|rescue> [minutes]. With NO_SLEEP=1 the lab turns the sleep off.
import { sleep, suite, withLab } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"
import { serve } from "./own-site.mjs"

const [kind, how = "plain", minutes = "8"] = process.argv.slice(2), ends = Date.now() + minutes * 60_000
const site = await serve({
  "/one": () => "<title>one</title><body style='background:#eef'><h1>One page</h1>",
  "/three": (u) => `<title>three</title><body style='margin:40px'><iframe style="width:500px;height:300px" src="http://pay.test:${u.port}/middle"></iframe>`,
  "/middle": (u) => `<title>middle</title><body style='margin:0'><iframe style="width:420px;height:160px" src="http://card.test:${u.port}/inner"></iframe>`,
  "/inner": () => "<title>inner</title><body style='background:#fee'><h1>Pay</h1><input value=1>",
})
/** Moves a tab to a window of its own and says what became of it. The window that had the focus keeps it, or we hear of it. */
const move = (tab, more) => `const w=await chrome.windows.create({tabId:${tab},focused:false,...${JSON.stringify(more)}});const got=await chrome.windows.get(w.id);const t=await chrome.tabs.get(${tab}).catch(()=>null);return {window:w.id,state:got.state,focused:got.focused,same:t?.windowId===w.id}`
const SMALL = { width: 500, height: 400 }, MINI = { state: "minimized" }

const tally = { of: 0, undrawn: 0, focused: 0, notMoved: 0, other: {} }, rescued = { small: { tried: 0, drew: 0 }, minimized: { tried: 0, drew: 0 } }, tabs = [], moves = []
let ms = []
const out = await withLab(kind, { args: DEVTOOLS, limitMs: minutes * 60_000 + 150_000 }, async (lab) => {
  const a = await lab.agent(), us = await ours(lab), { user } = await suite(lab, a)
  await us.inHidden(`for(let i=0;i<25;i++)await chrome.tabs.create({url:${JSON.stringify(site.at("user.test", "/one"))},active:false})`)
  await sleep(3000)
  const states = () => us.inHidden("const t=await chrome.tabs.query({});return {tabs:t.length,discarded:t.filter(x=>x.discarded).length,frozen:t.filter(x=>x.frozen).length,unloaded:t.filter(x=>x.status==='unloaded').length}")
  const shoot = async (tab) => { const r = await a.ask({ do: "screenshot", tab, format: "png" }); if (!r.error) return true; if (/does not draw/.test(r.message)) return false; const e = `${r.error}: ${r.message}`; tally.other[e] = (tally.other[e] ?? 0) + 1; return e }
  tabs.push(await states())
  while (Date.now() < ends) {
    const { tab } = await a.must({ do: "open", url: site.at("shop.test", "/three") })
    await sleep(300)
    if (how === "small" || how === "minimized") {
      const got = await us.inHidden(move(tab, how === "small" ? SMALL : MINI)).catch((e) => ({ failed: String(e.message).slice(0, 160) }))
      if (moves.length < 3) moves.push(got)
      if (got.focused) tally.focused++
      if (!got.same) tally.notMoved++
      await sleep(300)
    }
    const from = performance.now(), ok = await shoot(tab)
    tally.of++; if (ok === true) ms.push(Math.round(performance.now() - from))
    if (ok === false) {
      tally.undrawn++
      if (how === "rescue") {
        const which = tally.undrawn % 2 ? "small" : "minimized", got = await us.inHidden(move(tab, which === "small" ? SMALL : MINI)).catch((e) => ({ failed: String(e.message).slice(0, 160) }))
        if (moves.length < 6) moves.push(got)
        await sleep(300)
        rescued[which].tried++; if (await shoot(tab) === true) rescued[which].drew++
        if (got.focused) tally.focused++
      }
    }
    await a.ask({ do: "close", tab })
  }
  tabs.push(await states(), JSON.parse((await import("node:fs")).readFileSync(`${lab.profile}/Local State`, "utf8")).performance_tuning ?? "nothing is set about sleep")
  return { user: await user() }
})
ms.sort((x, y) => x - y)
console.log(JSON.stringify({ kind, how, sleepOff: !!process.env.NO_SLEEP, tally, rescued, median: ms[ms.length >> 1], longest: ms.at(-1), tabs, moves }))
console.log(JSON.stringify({ user: { ...out.user, noticed: out.user.noticed?.slice(0, 6), of: out.user.noticed?.length } }))
site.close()
