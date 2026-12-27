// With many tabs open, a tab with frames is now and then not drawn. What is different in it, and what draws it?
// node rescue.mjs <vivaldi|chrome> <part> <here|window> [minutes]. The many tabs are the user's own, in the same window or another.
import { sleep, suite, withLab } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"
import { serve } from "./own-site.mjs"

const [kind, part = "0", place = "here", minutes = "10"] = process.argv.slice(2), ends = Date.now() + minutes * 60_000
const told = {}, marks = []
const site = await serve({
  "/one": () => "<title>one</title><body style='background:#eef'><h1>One page</h1><script>const say=(w)=>navigator.sendBeacon('/said?'+w);say('load');for(const e of ['visibilitychange','blur','focus','resize','pagehide','freeze'])(e==='visibilitychange'||e==='freeze'?document:window).addEventListener(e,()=>say(e+document.visibilityState))</script>",
  "/said": (u) => { const w = u.search.slice(1); told[w] = (told[w] ?? 0) + 1; return "" },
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
const at = "const it=await chrome.tabs.get(TAB),n=(await chrome.tabs.query({windowId:it.windowId})).length,by=it.index+1<n?it.index+1:it.index-1;const to=(i)=>chrome.tabs.move(TAB,{index:i});const take=()=>within(async()=>{await focus();await film();return shot()});"
const RESCUES = {
  "to the front, picture there, back": at + "await to(0);await pause(200);const r=await take();await to(it.index);return r",
  "one step, picture there, back": at + "await to(by);await pause(200);const r=await take();await to(it.index);return r",
  "one step, back at once, picture": at + "await to(by);await to(it.index);await pause(200);return take()",
  "one step, a pause, back, picture": at + "await to(by);await pause(300);await to(it.index);await pause(200);return take()",
  "to the front, a pause, back, picture": at + "await to(0);await pause(300);await to(it.index);await pause(200);return take()",
  "one step with the debugger on, picture there, back": at + "return within(async()=>{await focus();await film();const s=shot(3500);await pause(300);await to(by);const r=await s;await to(it.index);return r})",
  "one step the other way, picture there, back": at + "await to(Math.max(0,it.index-2));await pause(200);const r=await take();await to(it.index);return r",
}

const tally = { of: 0, undrawn: 0 }, rescued = {}, lines = [], well = []
const out = await withLab(kind, { args: DEVTOOLS, limitMs: minutes * 60_000 + 150_000 }, async (lab) => {
  const a = await lab.agent(), us = await ours(lab), { user } = await suite(lab, a), names = Object.keys(RESCUES)
  await us.inHidden(place === "here"
    ? `for(let i=0;i<25;i++)await chrome.tabs.create({url:${JSON.stringify(site.at("user.test", "/one"))},active:false})`
    : `const w=await chrome.windows.create({url:${JSON.stringify(site.at("user.test", "/one"))},focused:false});for(let i=0;i<24;i++)await chrome.tabs.create({windowId:w.id,url:${JSON.stringify(site.at("user.test", "/one"))},active:false})`)
  await sleep(3000)
  marks.push({ ...told })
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
        if (got === true) { r.drew++; break }
      }
      turn++; lines.push({ n: tally.of, seen, tried: tried.map(([name, got]) => (got === false ? "-" : `${name}: ${got}`)).join(" | ") })
    }
    await a.ask({ do: "close", tab })
  }
  marks.push({ ...told })
  return { user: await user() }
})
console.log(JSON.stringify({ kind, part, place, user: out.user.untouched, noticed: out.user.noticed, tally, marks }))
for (const [name, r] of Object.entries(rescued)) console.log(JSON.stringify({ name, ...r }))
for (const w of well) console.log(JSON.stringify({ well: w }))
for (const l of lines.slice(0, 8)) console.log(JSON.stringify(l))
site.close()
