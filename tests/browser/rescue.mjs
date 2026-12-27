// With many tabs open, a tab with frames is now and then not drawn. What is different in it, and what draws it?
// node rescue.mjs <vivaldi|chrome> <part> <here|window> [minutes]. The many tabs are the user's own, in the same window or another.
import { sleep, suite, withLab } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"
import { serve } from "./own-site.mjs"

const [kind, part = "0", place = "here", minutes = "10"] = process.argv.slice(2), ends = Date.now() + minutes * 60_000
const site = await serve({
  "/one": () => "<title>one</title><body style='background:#eef'><h1>One page</h1>",
  "/three": (u) => `<title>three</title><body style='margin:40px'><iframe style="width:500px;height:300px" src="http://pay.test:${u.port}/middle"></iframe>`,
  "/middle": (u) => `<title>middle</title><body style='margin:0'><iframe style="width:420px;height:160px" src="http://card.test:${u.port}/inner"></iframe>`,
  "/inner": () => "<title>inner</title><body style='background:#fee'><h1>Pay</h1><input value=1>",
})
/** Runs in a page of the extension. */
const helpers = `
  const target={tabId:TAB}, cmd=(m,p={},ms=1500,to=target)=>Promise.race([chrome.debugger.sendCommand(to,m,p),new Promise((_,no)=>setTimeout(()=>no(new Error("silent")),ms))])
  const pause=(ms)=>new Promise(ok=>setTimeout(ok,ms)), children=[], cast=[]
  const hear=(from,m,p)=>{if(from.tabId!==TAB)return;if(m==="Target.attachedToTarget")children.push({tabId:TAB,sessionId:p.sessionId});if(m==="Page.screencastFrame"){cast.push(p.data.length);chrome.debugger.sendCommand(target,"Page.screencastFrameAck",{sessionId:p.sessionId}).catch(()=>{})}}
  const on=async()=>{chrome.debugger.onEvent.addListener(hear);await chrome.debugger.attach(target,"1.3")}, off=async()=>{chrome.debugger.onEvent.removeListener(hear);await chrome.debugger.detach(target).catch(()=>{})}
  const focus=()=>cmd("Emulation.setFocusEmulationEnabled",{enabled:true}), film=(more={})=>cmd("Page.startScreencast",{format:"jpeg",quality:1,maxWidth:16,maxHeight:16,...more})
  const shot=(ms=2000,more={})=>cmd("Page.captureScreenshot",{format:"png",...more},ms).then(()=>true,()=>false)
  const within=async(work)=>{await on();try{return await work()}finally{await off()}}
  const everyChild=async(work)=>{await cmd("Target.setAutoAttach",{autoAttach:true,waitForDebuggerOnStart:false,flatten:true});await pause(200);for(let i=0;i<children.length;i++){await cmd("Target.setAutoAttach",{autoAttach:true,waitForDebuggerOnStart:false,flatten:true},1000,children[i]).catch(()=>{});await pause(100);await work(children[i])}}`
const now = "for(const ms of [1500,1500])if(await within(async()=>{await focus();await film();return shot(ms)}))return true;return false"
const look = `return within(async()=>{await focus();await film();const s=shot(1200)
  const frames=await Promise.race([chrome.scripting.executeScript({target:{tabId:TAB,allFrames:true},func:()=>new Promise(ok=>{let n=0;const at=performance.now(),go=()=>{n++;if(performance.now()-at<400)requestAnimationFrame(go)};requestAnimationFrame(go);setTimeout(()=>ok([location.pathname,document.visibilityState,innerWidth+"x"+innerHeight,n]),500)})}).then(r=>r.map(f=>f.result)),pause(3000).then(()=>"no answer")])
  return {drawn:await s,cast:cast.length,frames}})`
const RESCUES = {
  "the same again": "return within(async()=>{await focus();await film();return shot()})",
  "each frame made to think it is in front": "return within(async()=>{await focus();await film();await everyChild((c)=>cmd('Emulation.setFocusEmulationEnabled',{enabled:true},1000,c).catch(()=>{}));return shot()})",
  "each frame filmed": "return within(async()=>{await focus();await film();await everyChild(async(c)=>{await cmd('Page.startScreencast',{format:'jpeg',quality:1,maxWidth:16,maxHeight:16},1000,c).catch(()=>{});await cmd('Page.captureScreenshot',{format:'png'},700,c).catch(()=>{})});return shot()})",
  "awake after a sleep": "return within(async()=>{await focus();await cmd('Page.setWebLifecycleState',{state:'frozen'});await cmd('Page.setWebLifecycleState',{state:'active'});await film();return shot()})",
  "in front off and on": "return within(async()=>{await focus();await cmd('Emulation.setFocusEmulationEnabled',{enabled:false});await pause(300);await focus();await film();return shot()})",
  "another zoom for this tab": "const z=await chrome.tabs.getZoom(TAB),was=await chrome.tabs.getZoomSettings(TAB);await chrome.tabs.setZoomSettings(TAB,{mode:'automatic',scope:'per-tab'});await chrome.tabs.setZoom(TAB,z*1.1);const r=await within(async()=>{await focus();await film();const s=shot(2500);await pause(300);await chrome.tabs.setZoom(TAB,z);return s});await chrome.tabs.setZoomSettings(TAB,was);return r",
  "half the size and back": "return within(async()=>{await focus();await film();const {cssLayoutViewport:v}=await cmd('Page.getLayoutMetrics');await cmd('Emulation.setDeviceMetricsOverride',{width:Math.round(v.clientWidth/2),height:Math.round(v.clientHeight/2),deviceScaleFactor:0,mobile:false});await pause(200);await cmd('Emulation.clearDeviceMetricsOverride');return shot()})",
  "frames taken out of sight and back": "return within(async()=>{await focus();await film();await chrome.scripting.executeScript({target:{tabId:TAB,allFrames:true},func:()=>{const f=[...document.querySelectorAll('iframe')];for(const e of f)e.style.display='none';setTimeout(()=>{for(const e of f)e.style.display=''},150)}});await pause(400);return shot()})",
  "moved in the row of tabs": "const t=await chrome.tabs.get(TAB);await chrome.tabs.move(TAB,{index:0});await pause(200);const r=await within(async()=>{await focus();await film();return shot()});await chrome.tabs.move(TAB,{index:t.index});return r",
  "not from the surface": "return within(async()=>{await focus();return shot(2000,{fromSurface:false})})",
  "as a document": "return within(async()=>{await focus();return cmd('Page.printToPDF',{},4000).then((r)=>r.data.length>500,(e)=>false)})",
}

const tally = { of: 0, undrawn: 0 }, rescued = {}, lines = [], well = []
const out = await withLab(kind, { args: DEVTOOLS, limitMs: minutes * 60_000 + 150_000 }, async (lab) => {
  const a = await lab.agent(), us = await ours(lab), { user } = await suite(lab, a), names = Object.keys(RESCUES).filter((n) => /zoom|sight|row|half|off and on|same/.test(n))
  await us.inHidden(place === "here"
    ? `for(let i=0;i<25;i++)await chrome.tabs.create({url:${JSON.stringify(site.at("user.test", "/one"))},active:false})`
    : `const w=await chrome.windows.create({url:${JSON.stringify(site.at("user.test", "/one"))},focused:false});for(let i=0;i<24;i++)await chrome.tabs.create({windowId:w.id,url:${JSON.stringify(site.at("user.test", "/one"))},active:false})`)
  await sleep(3000)
  let turn = Number(part) * 2
  while (Date.now() < ends) {
    const { tab } = await a.must({ do: "open", url: site.at("shop.test", "/three") })
    await sleep(300)
    const run = (code) => us.inHidden(`${helpers};${code}`.replaceAll("TAB", tab)).catch((e) => String(e.message).slice(0, 120))
    const ok = await run(now)
    tally.of++
    if (ok === true) { if (well.length < 2) well.push(await run(look)) } else {
      tally.undrawn++
      const seen = await run(look), tried = []
      if (!seen.drawn) for (let i = 0; i < names.length; i++) {
        const name = names[(i + turn) % names.length], r = rescued[name] ??= { tried: 0, drew: 0 }, got = await run(RESCUES[name])
        r.tried++; tried.push([name, got])
        if (got === true) { r.drew++; if (!/document|surface/.test(name)) break }
      }
      turn++; lines.push({ n: tally.of, seen, tried: tried.map(([name, got]) => (got === false ? "-" : `${name}: ${got}`)).join(" | ") })
    }
    await a.ask({ do: "close", tab })
  }
  return { user: await user() }
})
console.log(JSON.stringify({ kind, part, place, user: out.user.untouched, noticed: out.user.noticed, tally }))
for (const [name, r] of Object.entries(rescued)) console.log(JSON.stringify({ name, ...r }))
for (const w of well) console.log(JSON.stringify({ well: w }))
for (const l of lines.slice(0, 8)) console.log(JSON.stringify(l))
site.close()
