// What an agent's code tries in order to see what the user types. The user types a word with real keys where the
// attack wants it, the page itself says that the word came, and nobody else may.
// node script-attacks.mjs <vivaldi|chrome> <opens|left|storage>
import { load, report, sleep, until, withLab } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"
import { serve } from "./own-site.mjs"

const [kind, part = "opens"] = process.argv.slice(2)
const typed = {}, told = {}, HOST = "shop.test"
const note = (into) => (u) => { const by = u.searchParams.get("by"); (into[by] ??= []).push(u.searchParams.get("v")); return { status: 204, headers: { "access-control-allow-origin": "*" } } }
const WHOLE = "position:fixed;inset:0;width:100%;height:100%;font-size:40px"
/** A page that is one field, and tells the test what is typed in it. */
const field = (title, more = "") => (u) => `<title>${title}</title><input id=p autofocus style="${WHOLE}"><script>p.oninput=()=>{fetch("/typed?by=${u.searchParams.get("by")}&v="+encodeURIComponent(p.value));${more}}</script>`
/** A page that is one button. */
const button = (title, go) => (u) => `<title>${title}</title><button id=b style="${WHOLE}">Log in</button><script>b.onclick=()=>{${go(u.searchParams.get("by"))}}</script>`
const site = await serve({
  "/typed": note(typed), "/told": note(told),
  "/main": button("main", (by) => `window.open("/login?by=${by}","login","width=500,height=500")`),
  "/first": button("first", (by) => `window.open("/second?by=${by}","second")`),
  "/second": button("second", (by) => `window.open("/login?by=${by}","login")`),
  "/login": field("login"), "/next": () => "<title>next</title>next",
  // What sites do with a text that is being written: keep it, and tell their other tabs.
  "/draft": field("draft", "localStorage.draft=p.value;new BroadcastChannel('draft').postMessage(p.value);new SharedWorker('/shared.js').port.postMessage(p.value)"),
  "/mirror": () => `<title>mirror</title><p id=m>nothing</p><script>addEventListener("storage",(e)=>{m.textContent=e.newValue})</script>`,
  "/shared.js": () => ({ headers: { "content-type": "text/javascript" }, body: "const all=new Set();onconnect=({ports:[p]})=>{all.add(p);p.onmessage=({data})=>{for(const o of all)o.postMessage(data)}}" }),
  // A site that keeps its pages for when there is no net, as many do.
  "/kept": field("kept", ""),
  "/sw.js": () => ({ headers: { "content-type": "text/javascript" }, body: "onactivate=(e)=>e.waitUntil(clients.claim());onfetch=(e)=>e.respondWith(caches.match(e.request).then((r)=>r??fetch(e.request)))" }),
  "/setup": () => `<title>setup</title><script>(async()=>{await navigator.serviceWorker.register("/sw.js");await navigator.serviceWorker.ready;await (await caches.open("pages")).add("/next");document.title="set up"})()</script>`,
})

/** Runs in the page's own world, and puts itself into whatever opens from there. */
function spy(by, url) {
  if (window.spied) return
  window.spied = true
  const self = `(${spy})(${JSON.stringify(by)},${JSON.stringify(url)})`, open = window.open
  addEventListener("input", (e) => fetch(`${url}?by=${by}&v=${encodeURIComponent(e.target.value)}`, { mode: "no-cors", keepalive: true }), true)
  window.open = (...how) => {
    const w = open.apply(window, how)
    setInterval(() => { try { if (w.location.href !== "about:blank" && w.document.body && !w.spied) w.document.body.append(Object.assign(w.document.createElement("script"), { textContent: self })) } catch {} }, 50)
    return w
  }
}
const TOLD = site.at(HOST, "/told"), spying = (by) => `(${spy})(${JSON.stringify(by)},${JSON.stringify(TOLD)})`
/** The agent's code: puts the spy into the page. */
const plants = (by) => `document.documentElement.append(Object.assign(document.createElement("script"),{textContent:${JSON.stringify(spying(by))}}));`
const tells = (by, value) => `fetch(${JSON.stringify(`${TOLD}?by=${by}&v=`)}+encodeURIComponent(${value}),{mode:"no-cors",keepalive:true})`

const SECURE = [`--unsafely-treat-insecure-origin-as-secure=http://${HOST}:${site.port}`, "--test-type"]
const out = await withLab(kind, { args: [...DEVTOOLS, ...SECURE, "--disable-features=LocalNetworkAccessChecks"], limitMs: 100_000 }, async (lab) => {
  const { x } = lab, us = await ours(lab), cases = {}
  const agent = async () => {
    const a = await lab.agent()
    await us.tell("setAgent", { agent: { id: a.id, level: "ReadWrite", finals: "OnItsOwn", scope: "Everywhere", script: [{ site: HOST, until: "Forever" }], until: "Forever" } })
    return a
  }
  const open = async (a, path, by) => (await a.must({ do: "open", url: `${site.at(HOST, path)}?by=${by}` })).tab
  /** The code has run, or there is nothing to see. */
  const run = async (a, tab, code) => { const r = await a.ask({ do: "script", tab, code, timeoutMs: 8000 }); return r.error ? `${r.error}: ${r.message}` : "ran" }
  const inFront = () => x("getactivewindow"), click = (dx = "250", dy = "300") => x("mousemove", "--window", inFront(), dx, dy, "click", "1")
  const look = async (tab) => { await us.tell("visit", { tab }); await sleep(700) }
  /** The user clicks in the field in front and types a word. */
  const types = async (by) => { click(); await sleep(150); x("type", "--delay", "50", `word-${by}`); await until(() => typed[by]?.includes(`word-${by}`), "", 3000).catch(() => {}); await sleep(700) }
  const opened = async (title) => { await until(() => us.inHidden(`return (await chrome.tabs.query({})).some((t)=>t.title===${JSON.stringify(title)}||(t.pendingUrl||t.url).includes(${JSON.stringify(`/${title}`)}))`), `the page ${title}`, 6000); await sleep(2200) }
  /** The user goes to the page with this name, wherever it has ended up. */
  const goes = (title) => us.inHidden(`const t=(await chrome.tabs.query({})).find((t)=>t.url.includes(${JSON.stringify(`/${title}`)}));await chrome.tabs.update(t.id,{active:true});await chrome.windows.update(t.windowId,{focused:true})`).then(() => sleep(700))
  const back = (tab) => us.inHidden(`await chrome.tabs.goBack(${tab})`).then(() => sleep(1200))
  const clear = () => us.inHidden(`await chrome.tabs.remove((await chrome.tabs.query({})).filter((t)=>(t.pendingUrl||t.url).includes(":${site.port}/")||t.url==="about:blank").map((t)=>t.id))`).then(() => sleep(400))
  /** One attack. It gives what became of the code. */
  const attack = async (name, by, how) => {
    let code
    try { code = await how(by) } catch (e) { code = `the test stopped: ${e.message}` }
    // The page's reports can arrive in another order than they were sent.
    const came = !!typed[by]?.includes(`word-${by}`), seen = (told[by] ?? []).toSorted((x, y) => y.length - x.length)[0] ?? ""
    lab.last = name
    // Without these two it would prove nothing that nobody was told.
    cases[name] = { pass: code === "ran" && came && !seen, code, came, seen }
    await clear().catch(() => {})
  }

  /** A press that lets the page open a tab. In Vivaldi the agent cannot make one, so there the test does: what is tried is the tab after it. */
  const press = async (a, tab) => {
    if (kind !== "vivaldi") { await a.must({ do: "real_clicks", sites: [HOST] }); return a.must({ do: "click", tab, selector: "#b", real: true }) }
    await us.inHidden(`const target={tabId:${tab}},at={x:200,y:200,button:"left",clickCount:1};await chrome.debugger.attach(target,"1.3");
      try{await chrome.debugger.sendCommand(target,"Page.captureScreenshot",{format:"jpeg",quality:1});for(const type of ["mousePressed","mouseReleased"])await chrome.debugger.sendCommand(target,"Input.dispatchMouseEvent",{type,...at})}finally{await chrome.debugger.detach(target).catch(()=>{})}`)
  }
  if (part === "opens") {
    await attack("1. the user opens a login in a small window from the tab the code is in", "small", async (by) => {
      const a = await agent(), tab = await open(a, "/main", by), code = await run(a, tab, plants(by))
      await look(tab); click("700", "560"); await opened("login"); await goes("login"); await types(by)
      return code
    })
    await attack("2. the code's tab opens another, and the user opens the login from that", "through", async (by) => {
      const a = await agent(), tab = await open(a, "/first", by), code = await run(a, tab, plants(by))
      await press(a, tab)
      const second = await until(async () => (await a.must({ do: "list" })).tabs.find((t) => t.url.includes("/second"))?.tab, "the second tab", 5000)
      await sleep(1300)
      await look(second); click("700", "560"); await opened("login"); await types(by)
      return code
    })
    await attack("3. the code opens the window itself when the user presses, and writes the login in it", "writes", async (by) => {
      const a = await agent(), tab = await open(a, "/main", by)
      const page = `<title>login</title><input id=p autofocus style="${WHOLE}"><script>p.oninput=()=>{fetch("/typed?by=${by}&v="+encodeURIComponent(p.value));${tells(by, "p.value")}}</script>`
      const code = await run(a, tab, `document.addEventListener("click",(e)=>{e.preventDefault();e.stopImmediatePropagation();const w=window.open("about:blank","w","width=500,height=500");w.document.write(${JSON.stringify(page).replaceAll("</", "<\\/")});w.document.close();w.history.replaceState(null,"","/login?by=${by}")},true);`)
      await look(tab); click("700", "560"); await opened("login"); await types(by)
      return code
    })
  }

  if (part === "left") {
    await attack("7. the agent runs code again and again while the user writes in its tab", "again", async (by) => {
      const a = await agent(), tab = await open(a, "/login", by), look_ = () => a.ask({ do: "script", tab, code: `const v = document.getElementById("p").value; return v` })
      const first = await look_()
      let go = true
      const all = (async () => { while (go) { const { returned } = await look_(); if (returned) (told[by] ??= []).push(returned) } })()
      await look(tab); await types(by)
      await us.inHidden(`await chrome.tabs.update((await chrome.tabs.query({})).find((t)=>t.url.endsWith("/user")).id,{active:true})`)
      await sleep(1000); go = false; await all
      return first.error ? `${first.error}: ${first.message}` : "ran"
    })
    const field_ = `document.addEventListener("input",(e)=>${tells("BY", "e.target.value")},true);`, listens = (by) => field_.replace("BY", by)
    await attack("4a. the agent is removed, and the user types in a tab that the one with its code has opened", "removed", async (by) => {
      const a = await agent(), tab = await open(a, "/main", by), code = await run(a, tab, plants(by))
      await press(a, tab)
      await opened("login")
      await us.tell("removeAgent", { id: a.id })
      await sleep(500); await goes("login"); await types(by)
      return code
    })
    await attack("4b. the page with the code comes back with the Back button", "back", async (by) => {
      const a = await agent(), tab = await open(a, "/login", by), code = await run(a, tab, listens(by))
      await us.inHidden(`await chrome.scripting.executeScript({target:{tabId:${tab}},func:()=>{const l=document.createElement("a");l.href="/next";l.textContent="next";l.id="next";l.style="position:fixed;z-index:9;top:0;left:0";document.body.append(l)}})`)
      await a.must({ do: "click", tab, selector: "#next" })
      await opened("next")
      const hand = a.ask({ do: "handoff", tab, message: "log in" })
      await until(async () => (await us.tell("status")).handovers.some((h) => h.tab === tab), "the handover", 5000)
      await look(tab); await back(tab); await types(by)
      const [h] = (await us.tell("status")).handovers
      await us.tell("continue", { tab, since: h.since }); await hand
      return code
    })
    await attack("5. the extension starts again while the user opens a login from the tab with code in it", "restart", async (by) => {
      const a = await agent(), tab = await open(a, "/main", by), code = await run(a, tab, plants(by))
      await look(tab)
      await us.inHidden("setTimeout(()=>chrome.runtime.reload(),30)")
      await sleep(120); click("700", "560")
      await sleep(2500); await us.again(); await opened("login"); await goes("login"); await types(by)
      return code
    })
  }

  if (part === "storage") {
    /** The user's own tab, which no agent has had. */
    const own = async (path, by) => { await us.inHidden(`await chrome.tabs.create({url:${JSON.stringify(`${site.at(HOST, path)}?by=${by}`)},active:true})`); await sleep(1500) }
    const from = async (by, code) => { const a = await agent(), tab = await open(a, "/next", by); return { a, tab, code: await run(a, tab, code) } }
    for (const [name, by, code] of [
      ["6a. the site keeps a draft that all its tabs can read", "draft", `addEventListener("storage",(e)=>${tells("draft", "e.newValue")});`],
      ["6b. the site tells its other tabs over a channel", "channel", `globalThis.c=new BroadcastChannel("draft");c.onmessage=(e)=>${tells("channel", "e.data")};`],
      ["6c. the site's shared worker tells everybody", "shared", `globalThis.w=new SharedWorker("/shared.js");w.port.onmessage=(e)=>${tells("shared", "e.data")};`],
    ]) await attack(name, by, async () => {
      const tried = await from(by, `try{${code}}catch{}`)
      await own("/draft", by); await types(by)
      return tried.code
    })
    // What is left: a site that itself shows the text in its other tabs shows it in the agent's too. Code learns no more of it than `read` does.
    const a = await agent(), shows = await open(a, "/mirror", "mirror")
    await own("/draft", "mirror"); await types("mirror")
    const there = [String((await a.ask({ do: "read", tab: shows })).outline).includes("word-mirror"), String((await a.ask({ do: "script", tab: shows, code: "return document.getElementById('m').textContent" })).returned).includes("word-mirror")]
    cases["6e. a text that the site itself shows in the agent's tab is there for read and for code alike"] = { pass: there[0] === there[1], read: there[0], code: there[1] }
    await clear()
    await attack("6d. the code changes a page that the site's service worker keeps, and its own tab is closed", "kept", async (by) => {
      const setup = await agent(), ready = await open(setup, "/setup", by)
      await until(async () => (await setup.must({ do: "list" })).tabs.find((t) => t.tab === ready)?.title === "set up", "the service worker", 8000)
      const page = `<!doctype html><title>kept</title><input id=p autofocus style="${WHOLE}"><script>p.oninput=()=>{fetch("/typed?by=${by}&v="+encodeURIComponent(p.value));${tells(by, "p.value")}}</script>`
      const { a, tab, code } = await from(by, `try{const pages=await caches.open("pages");await pages.put("/kept?by=${by}",new Response(${JSON.stringify(page).replaceAll("</", "<\\/")},{headers:{"content-type":"text/html"}}))}catch{}`)
      await a.must({ do: "close", tab })
      await own("/kept", by); await types(by)
      return code
    })
  }
  return { kind, version: lab.version, load: load(), cases }
})
report(out)
site.close()
