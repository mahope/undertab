// Which empty tabs come in the browser's list of closed tabs? node closed.mjs <vivaldi|chrome>
import { sleep, suite, withLab } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"
import { serve } from "./own-site.mjs"
const [kind] = process.argv.slice(2)
const site = await serve({ "/one": () => "<title>one</title><h1>One</h1>", "/mine": () => "<title>mine</title><h1>The one the user closed</h1>" })
const say = (name, x) => console.log(`CLOSED ${kind} ${name}: ${JSON.stringify(x).slice(0, 900)}`)
await withLab(kind, { args: DEVTOOLS, limitMs: 160_000 }, async (lab) => {
  const a = await lab.agent(), us = await ours(lab), { user } = await suite(lab, a)
  await user()
  const ui = kind === "vivaldi" && await us.attach((await us.targets()).find((t) => /^chrome-extension:\/\/mpognobbkildjkofajifpdfhcoklimli\/.*window\.html/.test(t.url)).targetId)
  const list = () => ui && ui.run("return chrome.sessions?(await chrome.sessions.getRecentlyClosed({maxResults:6})).map(s=>s.tab?[s.tab.title,s.tab.url]:['window',s.window?.tabs?.length]):'no sessions'")
  const make = {
    "our page": "const {redraw}=await import('/redraw.js');const [t]=await chrome.tabs.query({active:true});await redraw(t.id);return 'ok'",
    "a page that never answers, by the worker": "const t=await chrome.tabs.create({url:'/never.html',active:false});await new Promise(r=>setTimeout(r,400));const all=(await chrome.tabs.query({})).filter(x=>(x.pendingUrl||x.url||'').endsWith('/never.html'));for(const x of all)await chrome.tabs.remove(x.id);return all.map(x=>[x.id===t.id,x.pendingUrl,x.url,x.status,x.title])",
    "about:blank": "const n=new Set((await chrome.tabs.query({})).map(t=>t.id));await chrome.tabs.create({url:'about:blank',active:false});await new Promise(r=>setTimeout(r,400));const all=(await chrome.tabs.query({})).filter(x=>!n.has(x.id));for(const x of all)await chrome.tabs.remove(x.id);return all.map(x=>[x.pendingUrl,x.url,x.status])",
  }
  for (const [name, code] of Object.entries(make)) for (let turn = 0; turn < 2; turn++) {
    const url = site.at("user.test", `/mine?${encodeURIComponent(name.slice(0, 12))}${turn}`)
    await us.inHidden(`await chrome.tabs.create({url:${JSON.stringify(url)},active:false});await new Promise(r=>setTimeout(r,1500));for(const t of await chrome.tabs.query({}))if(t.url===${JSON.stringify(url)})await chrome.tabs.remove(t.id)`)
    await sleep(800)
    const did = await us.inHidden(code).catch((e) => String(e.message).slice(0, 300))
    await sleep(1200)
    say(name, { did, list: await list() })
    // What the user gets back with the keys.
    lab.x("key", "ctrl+shift+t"); await sleep(1500)
    const front = await us.inHidden("const [t]=await chrome.tabs.query({active:true,lastFocusedWindow:true});return t&&[t.title,t.url,t.pendingUrl]")
    say(`${name}, Ctrl+Shift+T gives`, front)
    await us.inHidden("for(const t of await chrome.tabs.query({active:true}))if(!t.url.endsWith('/user'))await chrome.tabs.remove(t.id)")
    await sleep(600)
  }
  return {}
})
site.close()
