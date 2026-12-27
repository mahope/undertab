// Which pages does the browser not draw in a tab behind the user's, and what makes it draw them after all?
// node undrawn.mjs <vivaldi|chrome> <part> [minutes]. Even parts keep their tabs open, odd ones close them.
import { sleep, suite, withLab } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"
import { serve } from "./own-site.mjs"

const [kind, part = "0", minutes = "8"] = process.argv.slice(2), ends = Date.now() + minutes * 60_000
const HOWS = { scaled: "transform:scale(.6) translate(30px,20px)", turned: "transform:rotate(15deg)", plain: "" }
const site = await serve({
  "/one": () => "<title>one</title><body style='background:#eef'><h1>One page</h1>",
  "/two": (u) => `<title>two</title><body style='margin:40px'><iframe style="width:500px;height:300px;transform:rotate(15deg)" src="http://card.test:${u.port}/inner"></iframe>`,
  "/three": (u) => `<title>three</title><body style='margin:40px'><iframe style="border:7px solid #444;padding:11px;width:500px;height:300px;${HOWS[u.searchParams.get("how")]}" src="http://pay.test:${u.port}/middle"></iframe>`,
  "/middle": (u) => `<title>middle</title><body style='margin:0;height:900px'><div style=height:60px></div><iframe style="width:420px;height:160px;border:3px solid #999" src="http://card.test:${u.port}/inner"></iframe><script>scrollTo(0,30)</script>`,
  "/inner": () => "<title>inner</title><body style='background:#fee'><h1>Pay</h1><input value=1>",
})
const PAGES = ["/one", "/two", "/three?how=plain", "/three?how=scaled", "/three?how=turned"]

/** Runs in a page of the extension. */
const helpers = `
  const target={tabId:TAB}, cmd=(m,p={},ms=1500)=>Promise.race([chrome.debugger.sendCommand(target,m,p),new Promise((_,no)=>setTimeout(()=>no(new Error("silent")),ms))])
  const on=()=>chrome.debugger.attach(target,"1.3"), off=()=>chrome.debugger.detach(target).catch(()=>{})
  const ready=async()=>{await cmd("Emulation.setFocusEmulationEnabled",{enabled:true});await cmd("Page.startScreencast",{format:"jpeg",quality:1,maxWidth:16,maxHeight:16})}
  const shot=(ms=1500,more={})=>cmd("Page.captureScreenshot",{format:"png",...more},ms).then(()=>true,()=>false)
  const nudge=(code)=>chrome.scripting.executeScript({target:{tabId:TAB,allFrames:true},func:code}).catch(()=>{})
  const from=performance.now(), since=()=>Math.round(performance.now()-from)`
const now = `for(const ms of [1500,1500,2000]){await on();try{await ready();if(await shot(ms))return [true,since()]}catch{}finally{await off()}}return [false,since()]`
const RESCUES = {
  "the same again": `await on();try{await ready();return await shot(2000)}finally{await off()}`,
  "five seconds without a stop": `await on();try{await ready();return await shot(5000)}finally{await off()}`,
  "the screencast stopped and started": `await on();try{await ready();await cmd("Page.stopScreencast");await ready();return await shot(2000)}finally{await off()}`,
  "another size of window": `await on();try{await ready();const {cssLayoutViewport:v}=await cmd("Page.getLayoutMetrics");await cmd("Emulation.setDeviceMetricsOverride",{width:v.clientWidth,height:v.clientHeight+1,deviceScaleFactor:0,mobile:false});const r=await shot(2000);await cmd("Emulation.clearDeviceMetricsOverride");return r}finally{await off()}`,
  "beyond the viewport": `await on();try{await ready();return await shot(2000,{captureBeyondViewport:true})}finally{await off()}`,
  "every frame painted anew": `await on();try{await ready();const s=shot(2000);await nudge(()=>{const e=document.documentElement;e.style.willChange="transform";requestAnimationFrame(()=>requestAnimationFrame(()=>{e.style.willChange=""}))});return await s}finally{await off()}`,
  "the frame moved by a pixel": `await on();try{await ready();const s=shot(2000);await nudge(()=>{for(const f of document.querySelectorAll("iframe")){f.style.marginLeft="1px";setTimeout(()=>{f.style.marginLeft=""},100)}});return await s}finally{await off()}`,
}

const tally = {}, rescued = {}, lines = []
const out = await withLab(kind, { args: DEVTOOLS, limitMs: minutes * 60_000 + 120_000 }, async (lab) => {
  const a = await lab.agent(), us = await ours(lab), { user } = await suite(lab, a), names = Object.keys(RESCUES)
  let n = 0, undrawn = 0
  while (Date.now() < ends) {
    const page = PAGES[(n * 7 + Number(part) + Math.floor(n / PAGES.length)) % PAGES.length]; n++
    const { tab } = await a.must({ do: "open", url: site.at("shop.test", page) })
    await sleep(300)
    const run = (code) => us.inHidden(`${helpers.replaceAll("TAB", tab)};${code}`)
    const [ok, ms] = await run(now), t = tally[page] ??= { of: 0, undrawn: 0, slow: 0, longest: 0 }
    t.of++; if (ok) { t.longest = Math.max(t.longest, ms); if (ms > 1500) t.slow++ }
    if (!ok) {
      t.undrawn++
      const tried = []
      for (let i = 0; i < names.length; i++) {
        const name = names[(i + undrawn) % names.length], r = rescued[name] ??= { tried: 0, drew: 0 }, got = await run(RESCUES[name]).catch((e) => String(e.message).slice(0, 90))
        r.tried++; tried.push([name, got]); if (got === true) { r.drew++; break }
      }
      undrawn++; lines.push({ n, page, tried })
    }
    if (part % 2 || n % 25 === 0) await a.ask({ do: "close", tab })
  }
  return { n, user: await user() }
})
console.log(JSON.stringify({ kind, part, n: out.n, user: out.user.untouched, tally, rescued }))
for (const l of lines) console.log(JSON.stringify(l))
site.close()
