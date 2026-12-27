// Does a new tab in a minimized window bring it back over what the user does? node front.mjs <vivaldi|chrome>
import { suite, sleep, withLab } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"
import { serve } from "./own-site.mjs"
const [kind] = process.argv.slice(2)
const site = await serve({ "/one": () => "<title>one</title><h1>one</h1>" })
await withLab(kind, { args: DEVTOOLS, limitMs: 200_000 }, async (lab) => {
  const a = await lab.agent(), us = await ours(lab), { cases } = await suite(lab, a)
  const url = JSON.stringify(site.at("shop.test", "/one"))
  const states = () => us.inHidden("return (await chrome.windows.getAll()).map((w)=>[w.state,w.focused])")
  const x = (...args) => { try { return String(lab.x(...args) ?? "").trim() } catch (e) { return `x: ${e.message.slice(0, 80)}` } }
  await states()
  const trial = async (name, act) => {
    for (let i = 0; i < 3; i++) {
      await us.inHidden(`for(const w of await chrome.windows.getAll())await chrome.windows.update(w.id,{state:"minimized"})`)
      await sleep(1200)
      const before = await states()
      cases[`${name} ${i} before`] = { pass: true }
      const tab = await act()
      const soon = await states(); await sleep(1000)
      const later = await states()
      cases[`${name} ${i}`] = { pass: true }
      console.log("FRONT", kind, name, i, JSON.stringify({ before, soon, later, seen: cases[`${name} ${i}`]?.noticed ?? null, shown: x("search", "--onlyvisible", "--class", kind) }))
      if (tab) await a.ask({ do: "close", tab })
      await us.inHidden(`for(const w of await chrome.windows.getAll()){if(w.tabs?.length===0)continue;await chrome.windows.update(w.id,{state:"normal"})}`)
      await sleep(800)
    }
  }
  await trial("nothing", async () => 0)
  await trial("a tab of the agent's", async () => (await a.must({ do: "open", url: site.at("shop.test", "/one") })).tab)
  await trial("a tab behind", async () => { await us.inHidden(`const t=await chrome.tabs.create({url:${url},active:false})`); return 0 })
  await trial("our own page", async () => { await us.inHidden(`const t=await chrome.tabs.create({url:"/helper.html",active:false})`); return 0 })
  await trial("a window of its own, minimized", async () => { await us.inHidden(`const w=await chrome.windows.create({url:${url},state:"minimized"})`); return 0 })
  await trial("a tab made asleep elsewhere", async () => { await us.inHidden(`const l=await chrome.tabs.query({url:"*://shop.test/*"});if(l[0])await chrome.tabs.duplicate(l[0].id)`); return 0 })
})
site.close()
