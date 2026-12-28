// Pictures and real clicks while the user has many tabs open. Vivaldi then does not draw some pages with frames from
// other sites until another tab has come and gone. Every page must be drawn, and nothing of the user's may
// have changed. `slow` counts those that took longer than the first try. node many.mjs <vivaldi|chrome>
import { load, report, sleep, suite, withLab } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"
import { serve } from "./own-site.mjs"

const [kind] = process.argv.slice(2), MANY = 25
const site = await serve({
  "/one": () => "<title>one</title><h1>A page of the user's</h1>",
  "/shop": (u) => `<title>shop</title><h1>Shop</h1><button id=b>Go</button> <p id=o></p><script>let n=0;b.onclick=(e)=>o.textContent=(e.isTrusted?"pressed for real ":"pressed ")+ ++n</script><iframe width=500 height=300 src="http://pay.test:${u.port}/middle"></iframe>`,
  "/middle": (u) => `<title>middle</title><iframe width=420 height=160 src="http://card.test:${u.port}/inner"></iframe>`,
  "/inner": () => "<title>inner</title><h1>Pay here</h1>",
})

const out = await withLab(kind, { args: DEVTOOLS, limitMs: 160_000 }, async (lab) => {
  const a = await lab.agent(), us = await ours(lab), { cases, user } = await suite(lab, a)
  await a.must({ do: "real_clicks", sites: ["shop.test"] })
  /** Every tab in its order, with what the user would see change. */
  const row = () => us.inHidden("return JSON.stringify((await chrome.tabs.query({})).map((t)=>[t.windowId,t.index,t.id,t.active,t.pinned,t.groupId]))")
  let same = true, all = 0
  const rounds = async (times, request, good, place) => {
    const answers = []
    let slow = 0, slowest = 0
    for (let i = 0; i < times; i++) {
      const { tab } = await a.must({ do: "open", url: site.at("shop.test", "/shop") })
      await sleep(300)
      // A tab of the user's that comes after it, so that it has one on both sides without having been moved itself.
      const next = place && await us.inHidden(`return (await chrome.tabs.create({url:${JSON.stringify(site.at("user.test", "/one"))},active:false})).id`)
      if (next) await sleep(300)
      const before = await row(), from = performance.now(), r = await a.ask({ ...request, tab })
      const ms = Math.round(performance.now() - from)
      if (ms > 1500) slow++
      slowest = Math.max(slowest, ms)
      same &&= before === await row()
      if (!good(r)) answers.push(r.error ? `${r.error}: ${r.message}` : JSON.stringify(r).slice(0, 200))
      await a.ask({ do: "close", tab })
    }
    all += slow
    return { pass: !answers.length, of: times, slow, slowest, answers }
  }
  const picture = [{ do: "screenshot", format: "png" }, (r) => r.data?.length > 500], press = [{ do: "click", selector: "#b", real: true }, (r) => r.changed && JSON.stringify(r).includes("pressed for real 1")]
  cases["pictures with few tabs"] = await rounds(6, ...picture)
  await us.inHidden(`for(let i=0;i<${MANY};i++)await chrome.tabs.create({url:${JSON.stringify(site.at("user.test", "/one"))},active:false})`)
  await sleep(2000)
  cases["pictures with many tabs"] = await rounds(16, ...picture)
  // Now the tab of the agent has tabs on both sides, and the one after it is the user's.
  cases["pictures of a tab among the user's own"] = await rounds(8, ...picture, true)
  // A real click takes the keyboard in Vivaldi, as the user has been told, so nobody types from here on.
  const told = await user()
  cases["real clicks with many tabs"] = await rounds(12, ...press)
  // Or nothing here was tried. If a new Vivaldi draws them all at once, redraw.ts can go.
  if (kind === "vivaldi") cases["some were not drawn at first"] = { pass: all > 2, all }
  cases["every tab is where it was, and in front as before"] = { pass: same }
  return { kind, version: lab.version, load: load(), user: told, cases }
})
report(out)
site.close()
