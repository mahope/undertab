// Where does Vivaldi put the empty tab, for how long, and does anything of the user's move on the screen? node place.mjs vivaldi
import { suite, sleep, withLab } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"
import { serve } from "./own-site.mjs"
const site = await serve({ "/one": () => "<title>one</title><h1>one</h1>" })
await withLab("vivaldi", { args: DEVTOOLS, limitMs: 200_000 }, async (lab) => {
  const a = await lab.agent(), us = await ours(lab)
  await suite(lab, a)
  await us.inHidden(`for(let i=0;i<12;i++)await chrome.tabs.create({url:${JSON.stringify(site.at("user.test", "/one"))},active:false})`)
  await sleep(1500)
  const ui = await us.attach((await us.targets()).find((t) => /^chrome-extension:\/\/mpognobbkildjkofajifpdfhcoklimli\/.*window\.html/.test(t.url)).targetId)
  const say = (...x) => console.log("PLACE", ...x.map((v) => typeof v === "string" ? v : JSON.stringify(v)))
  say("prefs", await ui.run(`const o={};for(const k of ["vivaldi.tabs.new_placement","vivaldi.tabs.new_page.placement","vivaldi.tabs.bar.position","vivaldi.tabs.related_placement"])try{o[k]=await new Promise((ok)=>vivaldi.prefs.get(k,(v)=>ok([v,chrome.runtime.lastError?.message])))}catch(e){o[k]=String(e)};return o`).catch(String))
  say("placement names", await ui.run(`const all=await new Promise((ok)=>vivaldi.prefs.getAll?vivaldi.prefs.getAll(ok):ok(null));return JSON.stringify(all)?.match(/"[^"]*placement[^"]*":[^,]*/g)`).catch(String))
  const tabs = await us.inHidden(`return (await chrome.tabs.query({})).sort((a,b)=>a.index-b.index).map((t)=>[t.id,t.index,t.active])`)
  say("row", tabs)
  // What is seen: the left side of each tab that was there, in each frame.
  const film = (ms) => ui.run(`const was=new Map(),el=()=>[...document.querySelectorAll('[id^="tab-"]')].filter((e)=>/^tab-\\d+$/.test(e.id)),known=new Set(${JSON.stringify(tabs.map(([id]) => id))}.map((id)=>"tab-"+id));
    const all=[];const from=performance.now();while(performance.now()-from<${ms}){const now=el().map((e)=>{const r=e.getBoundingClientRect();return [e.id,Math.round(r.left),Math.round(r.width)]});const s=JSON.stringify(now);if(all.at(-1)?.[1]!==s)all.push([Math.round(performance.now()-from),s]);await new Promise(requestAnimationFrame)}
    const first=JSON.parse(all[0][1]);return {frames:all.length,tabs:first.length,worst:Math.max(0,...all.flatMap(([,s])=>JSON.parse(s).filter(([id])=>known.has(id)).map(([id,l])=>Math.abs(l-(first.find(([i])=>i===id)?.[1]??l))))),others:all.flatMap(([t,s])=>{const n=JSON.parse(s).sort((a,b)=>a[1]-b[1]);const i=n.findIndex(([id])=>!known.has(id));return i<0?[]:[[t,i,n.length]]}).slice(0,6),end:Math.max(0,...JSON.parse(all.at(-1)[1]).map(([id,l])=>Math.abs(l-(first.find(([i])=>i===id)?.[1]??l))))}`)
  const trial = async (name, create, stay, active) => {
    await us.inHidden(`await chrome.tabs.update(${tabs[active][0]},{active:true})`); await sleep(500)
    for (let i = 0; i < 3; i++) {
      const seen = film(1300)
      await sleep(100)
      const r = await us.inHidden(`const from=performance.now(),at=()=>Math.round(performance.now()-from),log=[],all=await chrome.tabs.query({}),known=new Set(all.map((t)=>t.id)),n=all.length,row=()=>chrome.tabs.query({}).then((l)=>l.sort((a,b)=>a.index-b.index).map((t)=>t.id).filter((i)=>known.has(i)).join());
        const was=await row(),url=chrome.runtime.getURL("helper.html");
        const on={onCreated:(t)=>log.push([at(),"created",t.id,t.index]),onMoved:(id,m)=>log.push([at(),"moved",known.has(id)?"theirs":id,m.fromIndex,m.toIndex]),onRemoved:(id)=>log.push([at(),"removed",id]),onReplaced:(x,y)=>log.push([at(),"replaced",x,y]),onAttached:(id,m)=>log.push([at(),"attached",id,m.newPosition])};
        for(const [e,f] of Object.entries(on))chrome.tabs[e].addListener(f);
        const made=await chrome.tabs.create({url,active:false,${create}});log.push([at(),"answer",made.id,made.index]);
        let last="";const look=async()=>{const h=(await chrome.tabs.query({})).filter((t)=>!known.has(t.id)).map((t)=>[t.id,t.index]);const s=JSON.stringify(h);if(s!==last){last=s;log.push([at(),"is",h])}};
        const end=performance.now()+${stay};do await look();while(performance.now()<end);
        for(let k=0;k<200;k++){const h=(await chrome.tabs.query({})).filter((t)=>!known.has(t.id));if(!h.length&&k>20)break;for(const t of h)await chrome.tabs.remove(t.id).catch(()=>{});}
        for(const [e,f] of Object.entries(on))chrome.tabs[e].removeListener(f);
        return {n,same:was===await row(),log}`)
      say(name, r, await seen)
      await sleep(400)
    }
  }
  const last = tabs.length - 1
  await trial("index n, at once, user first", "index:n", 0, 0)
  await trial("index n, 300 ms, user first", "index:n", 300, 0)
  await trial("index n, 300 ms, user in the middle", "index:n", 300, 6)
  await trial("no index, 300 ms, user in the middle", "", 300, 6)
  await trial("index n and opener last, 300 ms, user in the middle", `index:n,openerTabId:${tabs[last][0]}`, 300, 6)
  await trial("index n and opener last, at once, user in the middle", `index:n,openerTabId:${tabs[last][0]}`, 0, 6)
  await trial("index n, 300 ms, user last", "index:n", 300, last)
})
site.close()
