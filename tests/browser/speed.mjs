// How soon the user's windows are drawn: the small window with agents in it, and the history with 10,000 entries, from
// the moment the page is asked for until its contents are on the screen. Then how evenly the history scrolls.
// node speed.mjs <vivaldi|chrome>
import { load, report, sleep, until, withLab } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"

const [kind] = process.argv.slice(2), ROUNDS = 15
/** Page, what is there when it is drawn, and the most it may take, in ms. */
const PAGES = { panel: ["panel.html", ".agents li", 100], history: ["history.html", ".task", 200] }
const middle = (all) => all.toSorted((a, b) => a - b)[all.length >> 1]

const out = await withLab(kind, { args: DEVTOOLS, bare: true }, async (lab) => {
  const us = await ours(lab), cases = {}
  for (const id of ["travel-planner", "mail-sorter", "shopping-helper"]) await us.tell("newAgent", { id })
  // Forty days of work, in bursts, with a final action now and then.
  await us.inHidden(`const agents=["travel-planner","mail-sorter","shopping-helper"],sites=["rail.test","mail.test","shop.test","maps.test","library.test"],acts=["open","read","fill","click","read","wait","list","select"]
    await new Promise((ok,no)=>{const o=indexedDB.open("history",1);o.onupgradeneeded=()=>o.result.createObjectStore("entries",{keyPath:"n",autoIncrement:true});o.onerror=no;o.onsuccess=()=>{const t=o.result.transaction("entries","readwrite"),s=t.objectStore("entries");s.clear();let at=Date.now()-40*864e5
      for(let i=0;i<10000;i++){at+=i%25?20e3:8.4e6-5e5;const final=i%40===7,action=final?"click":acts[i%acts.length];s.add({time:Math.round(at),agent:agents[(i/25|0)%3],action,by:"agent",site:sites[(i/25|0)%5],tab:7,label:action==="click"?(final?"Buy now":"Show more"):"",decision:final?"final":i%97?"allowed":"refused",reason:final?"final_word":"",result:i%97?(i%501?"ok":"unknown"):"blocked_site",sent:true,ask:0,length:action==="fill"?12:0,ms:240})}
      t.oncomplete=()=>{o.result.close();ok()};t.onabort=no}})`)
  for (const [name, [file, there, most]] of Object.entries(PAGES)) {
    const page = await us.page(file)
    await page.send("Page.enable"); await page.send("Page.bringToFront")
    // Noted by the page itself: two frames after the contents came, they have been drawn.
    await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `{window.long=[];new PerformanceObserver((l)=>long.push(...l.getEntries().map(e=>[Math.round(e.startTime),e.duration]))).observe({type:"longtask",buffered:true});const seen=new MutationObserver(()=>{if(!document.querySelector(${JSON.stringify(there)}))return;seen.disconnect();requestAnimationFrame(()=>setTimeout(()=>{window.drawn=performance.now()}))});seen.observe(document,{childList:true,subtree:true})}` })
    const times = []
    for (let i = 0; i < ROUNDS; i++) {
      await page.run("window.drawn=0;location.reload()")
      await sleep(100)
      times.push(await until(() => page.run("return window.drawn").catch(() => 0), `${name} to be drawn`, 8000))
      // What the page does afterwards must not be in the way of the next round.
      await sleep(900)
    }
    const busy = await page.run("return window.long")
    const ms = Math.round(middle(times))
    cases[lab.last = `${name} is drawn within ${most} ms`] = { pass: ms <= most, ms, all: times.map(Math.round), busy }
    if (name === "history") {
      await sleep(500)
      const frames = await page.run("const gaps=[];let last=performance.now();for(let i=0;i<120;i++){await new Promise(requestAnimationFrame);const now=performance.now();gaps.push(now-last);last=now;scrollBy(0,120)}return {gaps,scrolled:scrollY,tasks:document.querySelectorAll('.task').length}")
      const slow = frames.gaps.filter((g) => g > 50).length
      cases["the history scrolls evenly"] = { pass: slow <= 2 && frames.scrolled > 5000, slow, longest: Math.round(Math.max(...frames.gaps)), scrolled: frames.scrolled, tasks: frames.tasks }
    }
  }
  return { kind, version: lab.version, load: load(), cases }
})
report(out)
