// How many clicks does the page see for one real click? node presses.mjs <vivaldi|chrome>
import { said, sleep, suite, withLab } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"
import { serve } from "./own-site.mjs"
const [kind] = process.argv.slice(2)
const site = await serve({ "/page": () => `<title>page</title><button id=b>Go</button> <input id=f> <p id=o></p><pre id=log></pre><script>
let n=0;const say=(s)=>{log.textContent+=s+"; "};
for(const t of ["pointerdown","mousedown","mouseup","click","keydown","visibilitychange"])addEventListener(t,(e)=>say(t+" "+Math.round(e.timeStamp)+" d"+e.detail+(e.ctrlKey?" ctrl":"")+(e.isTrusted?"":" untrusted")+(t==="visibilitychange"?document.visibilityState:"")),true);
b.onclick=(e)=>o.textContent=(e.isTrusted?'pressed for real':'pressed')+' '+ ++n</script>` })
await withLab(kind, { args: DEVTOOLS, limitMs: 150_000 }, async (lab) => {
  const a = await lab.agent(), us = await ours(lab)
  await suite(lab, a)
  await a.must({ do: "real_clicks", sites: ["shop.test"] })
  const windows = (state) => us.inHidden(`for(const w of await chrome.windows.getAll())await chrome.windows.update(w.id,{state:${JSON.stringify(state)}})`)
  const open = async () => (await a.must({ do: "open", url: site.at("shop.test", "/page") })).tab
  const show = async (name, tab, r) => { await sleep(1500); const t = await us.inHidden(`return (await chrome.scripting.executeScript({target:{tabId:${tab}},func:()=>document.querySelector("#o").textContent+" | "+document.querySelector("#log").textContent}))[0].result`); console.log(`TRACE ${kind} ${name}: ${said(r)} sent=${r.sent} -> ${t.slice(0, 1500)}`); console.log(`TRACE ${kind} ${name} outline: ${JSON.stringify((await a.must({ do: "read", tab })).outline.slice(0, 300))}`) }
  const real = (tab) => a.ask({ do: "click", tab, selector: "#b", real: true })
  let tab = await open(); await show("a plain one", tab, await real(tab))
  tab = await open(); await sleep(500); await windows("minimized"); await sleep(1500)
  let asked = real(tab); await sleep(2000); await windows("normal"); await show("one that waited", tab, await asked)
  tab = await open(); await show("a plain one after that", tab, await real(tab))
  tab = await open(); await sleep(500); await windows("minimized"); await sleep(1500); await windows("normal"); await sleep(1500); await show("one after the window was away", tab, await real(tab))
  await show("the same again", tab, await real(tab))
  return {}
}).catch((e) => console.log("TRACE failed", String(e.message).slice(0, 500)))
site.close()
