// The move that makes Vivaldi draw a tab, in the browser itself: every tab comes back to its place, pinned and grouped
// tabs stay as they are, also when the user is at it meanwhile, and how long many at once take. What a browser cannot
// be made to do is in tests/shift.test.mjs. node shift.mjs <vivaldi|chrome>
import { load, report, sleep, suite, withLab } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"
import { serve } from "./own-site.mjs"

const [kind] = process.argv.slice(2)
const site = await serve({
  "/one": () => "<title>one</title><h1>A page of the user's</h1>",
  "/shop": (u) => `<title>shop</title><h1>Shop</h1><iframe width=500 height=300 src="http://pay.test:${u.port}/inner"></iframe>`,
  "/inner": () => "<title>inner</title><h1>Pay here</h1>",
})

const out = await withLab(kind, { args: DEVTOOLS, limitMs: 160_000 }, async (lab) => {
  const a = await lab.agent(), us = await ours(lab), { cases, user } = await suite(lab, a)
  // The program moves tabs from its worker. This page is hidden, and there the browser lets a timer end only once a
  // second. Messages come without a wait, so here they tell when the time is up.
  await us.inHidden(`const live=new Set();let n=0;globalThis.clearTimeout=(id)=>{live.delete(id)};globalThis.setTimeout=(f,ms=0)=>{const id=++n,end=performance.now()+ms,c=new MessageChannel();live.add(id);c.port1.onmessage=()=>{if(!live.has(id))return c.port1.close();if(performance.now()<end)return c.port2.postMessage(0);live.delete(id);c.port1.close();f()};c.port2.postMessage(0);return id}`)
  const row = () => us.inHidden("return (await chrome.tabs.query({})).sort((a,b)=>a.windowId-b.windowId||a.index-b.index).map((t)=>[t.windowId,t.id,t.active,t.pinned,t.groupId])")
  /** Moves the tab as the program does. `meanwhile` is done while it is away. The rows before, meanwhile and after. */
  const go = (tab, meanwhile = "") => us.inHidden(`const {shift}=await import("/shift.js"),ids=async()=>(await chrome.tabs.query({windowId:(await chrome.tabs.get(MARK)).windowId})).sort((a,b)=>a.index-b.index).map((t)=>t.id);const before=await ids(),done=shift(${tab});await new Promise(ok=>setTimeout(ok,130));const away=await ids();${meanwhile};await done;return {before,away,after:await ids()}`.replaceAll("MARK", mark))
  const mine = async () => (await a.must({ do: "open", url: site.at("shop.test", "/shop") })).tab
  const users = await us.inHidden(`const made=[];for(let i=0;i<16;i++)made.push((await chrome.tabs.create({url:${JSON.stringify(site.at("user.test", "/one"))},active:false})).id);return made`)
  await sleep(1500)
  const real = await us.inHidden(`return (await chrome.tabs.query({})).filter((t)=>t.url.endsWith("/one")).map((t)=>t.id)`), mark = real[8] // Vivaldi gives a new tab another id.
  const tab = await mine()
  await sleep(500)
  const indexOf = (id) => us.inHidden(`return (await chrome.tabs.get(${id})).index`), put = (id, index) => us.inHidden(`await chrome.tabs.move(${id},{index:${index}})`)
  const same = (x, y) => JSON.stringify(x) === JSON.stringify(y)

  let got = await go(tab)
  cases["the last tab changes places and comes back"] = { pass: !same(got.before, got.away) && same(got.before, got.after), ...got }
  await put(tab, await indexOf(mark))
  got = await go(tab)
  cases["a tab with others on both sides comes back"] = { pass: !same(got.before, got.away) && same(got.before, got.after), ...got }

  const at = await indexOf(tab), next = await us.inHidden(`return (await chrome.tabs.query({windowId:(await chrome.tabs.get(${tab})).windowId,index:${at + 1}}))[0].id`)
  got = await go(tab, `await chrome.tabs.move(${next},{index:3})`)
  const place = (list, id) => list.filter((x) => x !== next).indexOf(id)
  cases["it finds its place when the user moves the other one"] = { pass: same(got.after.filter((x) => x !== next), got.before.filter((x) => x !== next)) && got.after.indexOf(next) === 3, was: place(got.before, tab), is: place(got.after, tab) }
  const beside = await us.inHidden(`return (await chrome.tabs.query({windowId:(await chrome.tabs.get(${tab})).windowId,index:${await indexOf(tab) + 1}}))[0].id`)
  if (beside !== mark) {
    got = await go(tab, `await chrome.tabs.remove(${beside})`)
    cases["and when the user closes it"] = { pass: same(got.after, got.before.filter((x) => x !== beside)), ...got }
  }

  // Pinned tabs are first in the row, so ours comes to be beside the last of them.
  const first = await us.inHidden(`const t=(await chrome.tabs.query({windowId:(await chrome.tabs.get(${tab})).windowId})).find((t)=>!t.active&&!t.pinned&&t.id!==${tab}&&t.id!==${mark});await chrome.tabs.update(t.id,{pinned:true});return t.id`)
  await sleep(500)
  const pinned = await us.inHidden(`return (await chrome.tabs.query({pinned:true})).length`)
  await put(tab, pinned)
  await sleep(300)
  const atPin = await row()
  await go(tab)
  cases["pinned tabs stay pinned and where they are"] = { pass: same(atPin, await row()) && atPin.some((t) => t[1] === first && t[3]), pinned }

  if (kind === "chrome") { // The groups of Vivaldi are its own, and no extension is told of them.
    const [g1, g2] = await us.inHidden(`const t=(await chrome.tabs.query({windowId:(await chrome.tabs.get(${tab})).windowId})).filter((t)=>!t.pinned&&!t.active&&t.id!==${tab});const a=await chrome.tabs.group({tabIds:t.slice(-4,-2).map((x)=>x.id)}),b=await chrome.tabs.group({tabIds:t.slice(-2).map((x)=>x.id)});return [a,b]`)
    const between = await us.inHidden(`return (await chrome.tabs.query({groupId:${g2}}))[0].index`)
    await put(tab, between - ((await indexOf(tab)) < between ? 1 : 0))
    const groups = await row()
    got = await go(tab)
    cases["groups keep their tabs, and ours gets into none"] = { pass: same(groups, await row()) && new Set(groups.map((t) => t[4])).size === 3, groups: [g1, g2], moved: !same(got.before, got.away) }
  }

  // Many agents at once. More than the queue can take in six seconds, so that the last ones give up.
  const many = []
  for (let i = 0; i < 8; i++) many.push(await mine())
  await sleep(1000)
  const before = await row(), waits = await us.inHidden(`const {shift}=await import("/shift.js"),from=performance.now();return Promise.all(${JSON.stringify(many)}.map(async(t)=>{await shift(t);return Math.round(performance.now()-from)}))`)
  cases["eight at once all come back"] = { pass: same(before, await row()) && Math.max(...waits) < 4000, waits }
  const crowd = await us.inHidden(`const {shift}=await import("/shift.js"),from=performance.now();return Promise.all(Array.from({length:32},(_,i)=>${JSON.stringify(many)}[i%8]).map(async(t)=>{await shift(t);return Math.round(performance.now()-from)}))`)
  await sleep(1500)
  cases["of thirty-two nobody waits longer than six seconds, and all come back"] = { pass: same(before, await row()) && Math.max(...crowd) < 7000 && Math.max(...crowd) > 5000, crowd }
  const from = performance.now(), shots = await Promise.all(many.map(async (t) => { const r = await a.ask({ do: "screenshot", tab: t, format: "png" }); return [r.error ? `${r.error}: ${r.message}` : "ok", Math.round(performance.now() - from)] }))
  cases["pictures of eight tabs at once"] = { pass: shots.every(([r]) => r === "ok"), shots }
  cases["and every tab is where it was"] = { pass: same(before, await row()) }
  const told = await user()
  if (kind === "vivaldi") {
    // The longest that agents can come to wait: none of these can be drawn, moved or not. Vivaldi draws nothing in a
    // minimized window. That takes the user's focus, so nobody types from here on.
    for (let i = 0; i < 16; i++) many.push(await mine())
    await sleep(1000)
    const full = await row(), windows = (state) => us.inHidden(`for(const w of await chrome.windows.getAll())await chrome.windows.update(w.id,{state:"${state}"})`)
    await windows("minimized"); await sleep(1000)
    const began = performance.now(), waited = await Promise.all(many.map(async (t) => { const r = await a.ask({ do: "screenshot", tab: t, format: "png" }); return [r.error ?? "ok", Math.round(performance.now() - began)] }))
    await windows("normal"); await sleep(1000)
    const longest = Math.max(...waited.map(([, ms]) => ms))
    cases["pictures of twenty-four tabs that cannot be drawn end within twelve seconds"] = { pass: longest < 12_000 && waited.some(([, ms]) => ms > 6000), longest, waited }
    cases["and every one of them is where it was"] = { pass: same(full, await row()) }
  }
  return { kind, version: lab.version, load: load(), user: told, cases }
})
report(out)
site.close()
