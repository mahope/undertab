// The empty tab that makes Vivaldi draw another, in the browser itself: it comes behind and goes again, no
// other tab is moved, loaded or put in or out of a group, and how long many agents wait. When the browser does not do
// as it is told is in tests/redraw.test.mjs, and Vivaldi's stacks in stacks.mjs. node redraw.mjs <vivaldi|chrome>
import { load, report, sleep, suite, until, withLab } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"
import { serve } from "./own-site.mjs"

const [kind] = process.argv.slice(2)
const site = await serve({
  "/one": () => "<title>one</title><h1>A page of the user's</h1>",
  "/shop": (u) => `<title>shop</title><h1>Shop</h1><iframe width=500 height=300 src="http://pay.test:${u.port}/inner"></iframe>`,
  "/inner": () => "<title>inner</title><h1>Pay here</h1>",
})

const out = await withLab(kind, { args: DEVTOOLS, prefs: { session: { restore_on_startup: 1 } }, limitMs: 160_000 }, async (lab) => {
  const a = await lab.agent(), us = await ours(lab), { cases, user } = await suite(lab, a)
  const row = () => us.inHidden("return (await chrome.tabs.query({})).sort((a,b)=>a.windowId-b.windowId||a.index-b.index).map((t)=>[t.windowId,t.id,t.active,t.pinned,t.groupId])")
  const same = (x, y) => JSON.stringify(x) === JSON.stringify(y)
  const mine = async () => (await a.must({ do: "open", url: site.at("shop.test", "/shop") })).tab
  await us.inHidden(`for(let i=0;i<16;i++)await chrome.tabs.create({url:${JSON.stringify(site.at("user.test", "/one"))},active:false})`)
  await sleep(1500)
  const many = [await mine()]
  await us.inHidden(`const t=(await chrome.tabs.query({})).filter((t)=>t.url.endsWith("/one"));await chrome.tabs.update(t[0].id,{pinned:true});await chrome.tabs.move(${many[0]},{index:5});if(${kind === "chrome"}){await chrome.tabs.group({tabIds:[t[8].id,t[9].id]});await chrome.tabs.group({tabIds:[t[14].id,t[15].id]})}`)
  await sleep(800)

  const before = await row()
  const seen = await us.inHidden(`const {redraw}=await import("/redraw.js"),events=[],own=(u)=>!!u&&u.endsWith("/helper.html");let there=null,extra=new Set();
    const known=new Set((await chrome.tabs.query({})).map((t)=>t.id)),say=(what)=>(id)=>{if(known.has(id?.tabId??id))events.push(what)};
    for(const [e,what] of [["onMoved","moved"],["onRemoved","removed"],["onDetached","detached"],["onActivated","activated"]])chrome.tabs[e].addListener(say(what));
    chrome.tabs.onUpdated.addListener((id,c)=>{if(known.has(id)&&(c.status||c.url||"pinned" in c||"groupId" in c))events.push("updated "+JSON.stringify(c))});
    chrome.tabs.onCreated.addListener((t)=>{if(own(t.pendingUrl||t.url))there??={at:t.index,active:t.active}});
    const of=(await chrome.tabs.query({windowId:(await chrome.tabs.get(${many[0]})).windowId})).length,from=performance.now(),done=redraw(${many[0]});
    await done;return {there,of,events,ms:Math.round(performance.now()-from),left:(await chrome.tabs.query({})).filter((t)=>own(t.pendingUrl||t.url)).length}`)
  // Vivaldi has a setting for where new tabs come, and asks nobody else. Its own is right of the tab in front.
  cases["it comes behind, and goes"] = { pass: (kind === "vivaldi" ? seen.there?.at > 0 : seen.there?.at === seen.of) && !seen.there.active && seen.left === 0, ...seen }
  cases["no other tab is moved, loaded, closed or brought to the front"] = { pass: !seen.events.length && same(before, await row()), events: seen.events }

  let first
  if (kind === "vivaldi") {
    // What the user gets back with Ctrl+Shift+T is their own tab. The browser's own window can read the list.
    const ui = await us.attach((await us.targets()).find((t) => /^chrome-extension:\/\/mpognobbkildjkofajifpdfhcoklimli\/.*window\.html/.test(t.url)).targetId)
    first = async () => { await sleep(300); return ui.run("const [s]=await chrome.sessions.getRecentlyClosed({maxResults:1});return JSON.stringify([s?.tab?.sessionId,s?.tab?.url])") }
    await us.inHidden(`const known=new Set((await chrome.tabs.query({})).map((t)=>t.id));await chrome.tabs.create({url:${JSON.stringify(site.at("user.test", "/one?closed"))},active:false});await new Promise((ok)=>setTimeout(ok,1500));for(const t of await chrome.tabs.query({}))if(!known.has(t.id))await chrome.tabs.remove(t.id)`)
    const theirs = await first()
    let left = 0, last = theirs
    for (let i = 0; i < 20; i++) {
      await us.inHidden(`const {redraw}=await import("/redraw.js");await redraw(${many[0]})`)
      const top = await first()
      if (top !== last && top.includes("helper.html")) left++
      last = top
    }
    // Or this could find nothing: one that stays is in the list.
    await us.inHidden(`await chrome.tabs.create({url:"/helper.html",active:false});await new Promise((ok)=>setTimeout(ok,400));await (await import("/redraw.js")).closeHelpers()`)
    cases["the browser's list of closed tabs is the user's own"] = { pass: theirs.includes("one?closed") && left <= 1 && (await first()).includes("helper.html"), of: 20, left, theirs }
  }
  for (let i = 0; i < 23; i++) many.push(await mine())
  await sleep(1000)
  const full = await row(), shoot = async () => {
    const from = performance.now()
    return Promise.all(many.map(async (t) => { const r = await a.ask({ do: "screenshot", tab: t, format: "png" }); return [r.error ? `${r.error}: ${r.message}` : "ok", Math.round(performance.now() - from)] }))
  }
  const shots = await shoot(), longest = (list) => Math.max(...list.map(([, ms]) => ms))
  cases["pictures of twenty-four tabs at once"] = { pass: shots.every(([r]) => r === "ok"), longest: longest(shots), shots }
  const told = await user()
  if (kind === "vivaldi") {
    // The longest that agents can come to wait: none of these can be drawn at all. Vivaldi draws nothing in a minimized
    // window. That takes the user's focus, so nobody types from here on.
    const windows = (state) => us.inHidden(`for(const w of await chrome.windows.getAll())await chrome.windows.update(w.id,{state:"${state}"})`)
    const top = await first()
    await windows("minimized"); await sleep(1000)
    const waited = await shoot()
    const now = await first()
    cases["none comes in the list of closed tabs for a window that is minimized"] = { pass: now === top, top, now }
    await windows("normal"); await sleep(1000)
    cases["twenty-four that cannot be drawn get their answer within seven seconds"] = { pass: longest(waited) < 7000 && waited.every(([r]) => r === "ok" || r.startsWith("failed: the browser does not draw")), longest: longest(waited), waited }
  }
  cases["every tab is where it was"] = { pass: same(full, await row()) }

  // The browser ends while one is there, and opens its tabs again.
  await us.inHidden(`await chrome.tabs.create({url:"/helper.html",active:false});await new Promise((ok)=>setTimeout(ok,200))`)
  await lab.restart(); await us.again()
  const back = () => us.inHidden(`return (await chrome.tabs.query({})).filter((t)=>(t.pendingUrl||t.url).endsWith("/one")).length`)
  await until(async () => await back() >= 16, "the user's tabs from before", 10_000).catch(() => {})
  const helpers = () => us.inHidden(`return (await chrome.tabs.query({})).filter((t)=>(t.pendingUrl||t.url).endsWith("/helper.html")).length`)
  cases["none is left after the browser was closed meanwhile"] = { pass: await back() >= 16 && await until(async () => await helpers() === 0, "it to go", 10_000).then(() => true, () => false), back: await back() }
  return { kind, version: lab.version, load: load(), user: told, cases }
})
report(out)
site.close()
