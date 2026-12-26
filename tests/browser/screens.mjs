// How the user's windows look: contrast, names, order, room, and that what others wrote stands apart, in light and dark,
// wide and narrow, in English and Danish. With a folder, the pictures are written there.
// node screens.mjs <vivaldi|chrome> <panel|pages|knock|files> [folder]
import fs from "node:fs"
import { HELLO } from "../client.mjs"
import { connect } from "../host.mjs"
import { load, report, sleep, until, withLab } from "./lab.mjs"
import { DEVTOOLS, ours, question } from "./ours.mjs"
import { serve } from "./own-site.mjs"

const [kind, part = "panel", folder] = process.argv.slice(2)

/** Runs in the window. Every text against what is behind it, every control's name and size, and what does not fit. */
const measure = () => {
  const light = ([r, g, b]) => [r, g, b].map((c) => (c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0)
  const dot = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true })
  const rgba = (color) => { dot.clearRect(0, 0, 1, 1); dot.fillStyle = color; dot.fillRect(0, 0, 1, 1); const [r, g, b, a] = dot.getImageData(0, 0, 1, 1).data; return [r, g, b, a / 255] }
  const over = (top, under) => top.slice(0, 3).map((c, i) => c * top[3] + under[i] * (1 - top[3]))
  const behind = (el) => { const layers = []; for (let at = el; at; at = at.parentElement) { const c = rgba(getComputedStyle(at).backgroundColor); layers.push(c); if (c[3] === 1) break } let out = [255, 255, 255]; for (const l of layers.reverse()) out = over(l, out); return out }
  const ratio = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
  const shown = (e) => e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && e.getClientRects().length
  const pale = [], tiny = [], nameless = [], small = [], wide = [], cut = [], alike = []
  const probe = document.body.appendChild(document.createElement("i")); probe.style.background = "var(--theirs)"
  const ground = rgba(getComputedStyle(probe).backgroundColor).join(); probe.remove()
  for (const e of document.body.querySelectorAll("*")) {
    if (!shown(e)) continue
    const s = getComputedStyle(e), own = [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim())
    if (own && !e.matches(":disabled,.unseen")) {
      const back = behind(e), r = ratio(over(rgba(s.color), back), back), large = parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.66 && s.fontWeight >= 700)
      if (parseFloat(s.fontSize) < 14) tiny.push(e.textContent.slice(0, 30))
      if (r < (large ? 3 : 4.5)) pale.push(`${e.tagName} ${e.textContent.slice(0, 30)} ${r.toFixed(2)}`)
    }
    if (e.matches("button,a,input,select,textarea,summary")) {
      const name = e.getAttribute("aria-label") || e.labels?.[0]?.textContent || e.textContent
      if (!name?.trim()) nameless.push(e.outerHTML.slice(0, 80))
      const box = (e.matches("input[type=radio],input[type=checkbox]") ? e.closest("label") : e).getBoundingClientRect(), least = e.matches("a:not(.main)") ? 24 : 44
      if (box.height < least - 0.5 || box.width < 24) small.push(`${name.slice(0, 30)} ${Math.round(box.width)}x${Math.round(box.height)}`)
      // The edge of a field or button against what is around it.
      if (e.matches("input:not([type=radio]),select,textarea")) { const r = ratio(over(rgba(s.borderTopColor), behind(e)), behind(e.parentElement)); if (r < 3) pale.push(`edge of ${name.slice(0, 30)} ${r.toFixed(2)}`) }
    }
    // What others wrote has a ground that nothing of ours has. The site on the ear of a card is written by the browser.
    if (e.matches(".theirs bdi") ? !e.closest(".ear") && rgba(s.backgroundColor).join() !== ground : rgba(s.backgroundColor).join() === ground) alike.push(`${e.tagName}.${e.className} ${e.textContent.slice(0, 30)}`)
    // Also what is in it: the name of a site is in an element of its own.
    if ((own || e.querySelector(".theirs")) && s.overflowX !== "visible" && e.scrollWidth > e.clientWidth + 1 && !e.matches(".unseen")) cut.push(e.textContent.slice(0, 40))
    const { right } = e.getBoundingClientRect()
    if (right > document.documentElement.clientWidth + 1 && !e.closest(".scroll,.unseen")) wide.push(`${e.tagName}.${e.className} ${Math.round(right)}`)
  }
  // The font that comes with the extension is there, and it is what the text is set in.
  const set = getComputedStyle(document.body).fontFamily, face = [...document.fonts].some((f) => f.status === "loaded") && set.startsWith('"Schibsted') ? [] : [set]
  return { face, pale: [...new Set(pale)], tiny, nameless, small: [...new Set(small)], wide: wide.slice(0, 5), cut, alike }
}

/** Runs in one of our pages: a history of three days, made up, with something of everything. */
const past = (rows) => new Promise((ok, no) => {
  const midnight = new Date().setHours(0, 0, 0, 0), opening = indexedDB.open("history", 1)
  opening.onupgradeneeded = () => opening.result.createObjectStore("entries", { keyPath: "n", autoIncrement: true })
  opening.onsuccess = () => {
    const change = opening.result.transaction("entries", "readwrite"), all = change.objectStore("entries")
    for (const [at, agent, action, site, more] of rows)
      all.add({ time: at < 0 ? Date.now() + at * 60_000 : midnight - at * 60_000, agent, action, by: "agent", site, tab: 7, label: "", decision: "allowed", reason: "", result: "ok", sent: true, ask: 0, length: 0, ms: 400, ...more })
    change.oncomplete = () => { opening.result.close(); ok() }
    change.onabort = no
  }
})
const run = (from, agent, site, actions, more = {}) => actions.map((action, i) => [from < 0 ? from + i * 0.4 : from - i, agent, action, site, { ...(action === "fill" && { length: 12 }), ...(action === "click" && { label: "Show more" }), ...more }])
const PAST = [
  ...run(1900, "mail-sorter", "mail.test", ["open", "read", "click", "read", "click", "read"]), [1893, "mail-sorter", "open", "bank.test", { decision: "refused", result: "blocked_site", sent: false }],
  ...run(700, "travel-planner", "rail.test", ["open", "read", "fill", "fill", "select", "click", "read"]), [692, "travel-planner", "click", "rail.test", { label: "Reserve seats", decision: "final" }],
  ...run(420, "shopping-helper", "shop.test", ["open", "read", "fill", "click", "read"]), [414, "shopping-helper", "click", "shop.test", { label: "Buy now", decision: "asked", ask: 9 }], [413, "shopping-helper", "approve", "shop.test", { by: "user", label: "Buy now", ask: 9 }],
  [400, "shopping-helper", "submit", "parcel.test", { label: "Send", decision: "final", result: "unknown", sent: false }],
  [390, "", "stop", "", { by: "user" }], [380, "", "resume", "", { by: "user" }],
  ...run(-12, "shopping-helper", "shop.test", ["open", "read", "click", "read", "fill"]), ...run(-4, "travel-planner", "rail.test", ["open", "read", "fill", "fill"]),
]

const out = await withLab(kind, { args: DEVTOOLS, bare: true }, async (lab) => {
  const { site } = lab, us = await ours(lab), cases = {}, url = (host, path) => `http://${host}:${site.port}${path}`
  const none = JSON.stringify({ face: [], pale: [], tiny: [], nameless: [], small: [], wide: [], cut: [], alike: [] })
  if (folder) fs.mkdirSync(folder, { recursive: true })
  const size = (p, width, height = 800) => p.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false })
  const theme = (p, value) => p.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value }, { name: "prefers-reduced-motion", value: "reduce" }] })
  const check = async (p, name) => { const got = await p.run(`return (${measure})()`); cases[lab.last = name] = { pass: JSON.stringify(got) === none, ...got } }
  /** Both themes, a picture and a check in each, and a check with little room: 320 is a window of 1280 at 400 %. */
  const look = async (p, name, width, picture = true) => {
    await p.send("Page.bringToFront"); await p.run("if(document.activeElement?.matches('a'))document.activeElement.blur()")
    for (const t of picture ? ["light", "dark"] : ["light"]) {
      await theme(p, t); await size(p, width); await sleep(120)
      await size(p, width, Math.min(await p.run("return Math.ceil(document.body.getBoundingClientRect().height)"), 2600)); await sleep(120)
      await p.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1 }) // Nothing is pointed at.
      await check(p, `${name}, ${width} wide, ${t}`)
      if (folder && picture) fs.writeFileSync(`${folder}/${name}-${t}.png`, Buffer.from((await p.send("Page.captureScreenshot", { format: "png" })).data, "base64"))
    }
    await size(p, 320); await sleep(120)
    await check(p, `${name}, 320 wide`)
    await p.send("Emulation.clearDeviceMetricsOverride")
  }
  const danish = async (p, until) => { await us.tell("setLanguage", { language: "da" }); await p.until(`document.documentElement.lang==='da'&&${until}`) }
  const english = () => us.tell("setLanguage", { language: "en" })
  /** Everything can be reached with the keyboard, and it shows where one is. */
  const keys = async (p, name) => {
    await p.send("Page.bringToFront"); await p.send("Emulation.setFocusEmulationEnabled", { enabled: true }); await sleep(200)
    await p.run("document.activeElement.blur();window.been=[];addEventListener('focusin',e=>{const s=getComputedStyle(e.target.matches('.pills input')?e.target.nextElementSibling:e.target.matches('.choice input')?e.target.closest('label'):e.target);been.push([e.target,s.outlineStyle!=='none'&&parseFloat(s.outlineWidth)>=2])},true)")
    // From the first one on, so that the browser's own buttons are not among them.
    const count = await p.run("const radio=new Set(),all=[...document.querySelectorAll('a[href],button:not(:disabled),input,select,textarea,summary,[tabindex=\"0\"]')].filter(e=>e.checkVisibility()&&!(e.type==='radio'&&(radio.has(e.name)||!radio.add(e.name))));all[0].focus();return all.length")
    for (let i = 0; i < count - 1; i++) for (const type of ["keyDown", "keyUp"]) await p.send("Input.dispatchKeyEvent", { type, key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 })
    await sleep(500) // Vivaldi hands keys on a little later.
    const got = await p.run("return [new Set(been.map(b=>b[0])).size,been.filter(b=>!b[1]).map(b=>b[0].outerHTML.slice(0,80))]")
    cases[lab.last = `all of ${name} is reached with Tab, with a mark`] = { pass: got[0] >= count && !got[1].length, of: count, got }
  }
  const agents = async () => {
    await us.tell("setNewAgents", { finals: "OnItsOwn" })
    const secrets = {}
    for (const id of ["travel-planner", "mail-sorter", "shopping-helper"]) secrets[id] = await us.tell("newAgent", { id })
    await us.tell("setFinals", { id: "shopping-helper", finals: "AskFirst" })
    return secrets
  }

  if (part === "pages") {
    const steps = "document.querySelectorAll('.groups').length===2&&document.querySelector('section:not([hidden])')"
    const welcome = await until(() => us.find("welcome.html"), "the first page")
    const go = (n) => welcome.run(`for(const s of document.querySelectorAll('main>section'))s.hidden=s.id!=='step-${n}'`)
    await welcome.until(steps)
    for (const [n, name] of [[1, "welcome"], [2, "welcome-sites"], [3, "welcome-agent"]]) { await go(n); await look(welcome, name, 1000) }
    await go(2); await keys(welcome, "the first page")
    await danish(welcome, steps)
    for (const [n, name] of [[1, "welcome-da"], [2, "welcome-sites-da"], [3, "welcome-agent-da"]]) { await go(n); await look(welcome, name, 1000, n !== 2) }
    await english()

    const empty = await us.page("history.html")
    await empty.until("!document.querySelector('#none').hidden")
    await look(empty, "history-empty", 1000, false)
    await agents()
    await us.tell("setSite", { site: "diary.test", closed: true }); await us.tell("setSite", { site: "library.test", closed: false }); await us.tell("setRealClicks", { site: "maps.test", on: true })
    await us.inHidden(`await (${past})(${JSON.stringify(PAST)})`)
    await empty.until("document.querySelectorAll('.task').length>6")
    await look(empty, "history", 1000)
    await empty.run("document.querySelectorAll('.task details')[1].open=true;document.querySelectorAll('.task details')[3].open=true"); await sleep(100)
    await look(empty, "history-opened", 1000, false)
    await keys(empty, "the history")
    await empty.run("const s=document.querySelector('#search');s.value='nothing like it';s.dispatchEvent(new Event('input',{bubbles:true}))")
    await look(empty, "history-no-match", 1000, false)

    await us.tell("pauseAgent", { id: "mail-sorter" })
    const settings = await us.page("settings.html"), ready = "document.querySelectorAll('#agent-list li').length===3&&document.querySelector('#groups li')"
    await settings.until(ready)
    await settings.run("const f=document.querySelector('#find-site');f.value='notes.test';f.dispatchEvent(new Event('input',{bubbles:true}))")
    await look(settings, "settings", 1000)
    await settings.run("for(const d of document.querySelectorAll('details'))d.open=true")
    await look(settings, "settings-opened", 1000, false)
    await settings.run("for(const d of document.querySelectorAll('details'))d.open=false")
    await keys(settings, "the settings")
    await settings.run("document.querySelector('#agent-id').value='note-taker';document.querySelector('#add-form button').click()")
    await settings.until("document.querySelector('#secret .place')")
    await settings.run("document.querySelector('#secret .place').textContent='/home/you/.config/undertab/note-taker.key'")
    await look(settings, "settings-new-agent", 1000)
    await settings.run("const f=document.querySelector('#secret .fold');f.open=true;f.querySelector('.buttons button').click()")
    await settings.until("document.querySelector('.key')")
    // The picture shows a key that was never one.
    await settings.run("document.querySelector('.key').textContent='example-key-example-key-example-key-example'")
    await look(settings, "settings-new-key", 1000)
    // Downloads are off, because the browser asks where to save each file.
    await settings.run("[...document.querySelectorAll('#secret button')].at(-1).click()")
    await us.inHidden("await chrome.storage.local.set({asksWhere:true})")
    await settings.until("document.querySelector('#asks-where button')")
    await look(settings, "settings-no-downloads", 1000)
    await danish(settings, "document.querySelectorAll('#agent-list li').length===4&&document.querySelector('#groups li')")
    await look(settings, "settings-da", 1000)
    await settings.run("for(const d of document.querySelectorAll('details'))d.open=true")
    await look(settings, "settings-da-opened", 1000, false)
    await empty.until("document.documentElement.lang==='da'&&document.querySelectorAll('.task').length>6")
    await look(empty, "history-da", 1000, false)
    return { kind, part, version: lab.version, load: load(), cases }
  }

  if (part === "knock") {
    await agents()
    const panel = await us.page("panel.html#test"), welcome = await until(() => us.find("welcome.html"), "the first page"), armed = "document.querySelector('.knock .allow:not(:disabled)')"
    const ask = async (agent) => {
      const c = await connect(lab.port), next = async () => JSON.parse(await c.replies.next())
      c.send(JSON.stringify(HELLO)); c.send(JSON.stringify({ v: 3, type: "knock", session: (await next()).session, agent })); await next()
      return (await us.tell("status")).knocks.find((k) => k.agent === agent).knock
    }
    // Pictures of what a user sees at first: nothing has been chosen for new agents.
    await us.inHidden("const {settings}=await chrome.storage.local.get('settings');delete settings.newAgents;await chrome.storage.local.set({settings})")
    for (const [agent, name] of [["research-helper", "panel-knock"], ["travel-planner", "panel-knock-known-name"]]) {
      const n = await ask(agent), there = `document.querySelector('.knock h2')?.textContent.startsWith('${agent}')&&${armed}`
      await panel.send("Page.bringToFront"); await panel.until(there); await look(panel, name, 400)
      if (agent === "research-helper") await keys(panel, "the question who may come in")
      await danish(panel, there); await look(panel, `${name}-da`, 400); await english()
      await panel.until(`document.documentElement.lang==='en'&&${there}`)
      if (agent === "research-helper") {
        await welcome.run("for(const s of document.querySelectorAll('main>section'))s.hidden=s.id!=='step-3'")
        await welcome.send("Page.bringToFront"); await welcome.until(armed); await look(welcome, "welcome-knock", 1000)
        await danish(welcome, "document.querySelector('.knock')"); await welcome.run("for(const s of document.querySelectorAll('main>section'))s.hidden=s.id!=='step-3'"); await welcome.until(armed)
        await look(welcome, "welcome-knock-da", 1000, false); await english()
      }
      await us.tell("turnAway", { knock: n })
    }
    // As long as a name can be, with others behind it.
    await ask("a".repeat(64)); await ask("second")
    await panel.send("Page.bringToFront"); await panel.until(`document.querySelector('.knock h2')?.textContent.startsWith('aaaa')&&${armed}`)
    await look(panel, "panel-knock-long-name", 400, false)
    return { kind, part, version: lab.version, load: load(), cases }
  }

  if (part === "files") {
    const own = await serve({ "/report": () => ({ type: "text/csv", body: "a,b" }), "/post": () => "<title>post</title><form><label for=f>Attach documents</label> <input type=file id=f multiple></form><a id=get href=/report download>Annual report 2025</a>" })
    try {
      const secrets = await agents(), a = await lab.agent("shopping-helper", secrets["shopping-helper"]), panel = await us.page("panel.html#test"), armed = "document.querySelector('.asks .yes:not(:disabled)')"
      const { tab } = await a.must({ do: "open", url: own.at("shop.test", "/post") }), file = (name, size) => ({ name, mime: "application/pdf", data: Buffer.alloc(size, "x").toString("base64") })
      let last
      for (const [name, request] of [["panel-upload", { do: "upload", selector: "#f", files: [file("Invoice 2025-114, signed copy for the accountant.pdf", 48_213), file("letter.pdf", 1200)] }], ["panel-download", { do: "download", selector: "#get" }]]) {
        const waits = a.ask({ ...request, tab }), asked = await question(us, "shopping-helper", last)
        last = asked.ask
        await panel.until(armed); await look(panel, name, 400)
        await danish(panel, armed); await look(panel, `${name}-da`, 400); await english()
        await panel.until(`document.documentElement.lang==='en'&&${armed}`)
        await us.tell("answer", { ask: asked.ask, yes: false }); await waits
      }
    } finally { own.close() }
    return { kind, part, version: lab.version, load: load(), cases }
  }

  // Agents that have worked for a while: the worker reads that from the history when it starts.
  const secrets = await agents()
  await us.inHidden(`await (${past})(${JSON.stringify(PAST)})`)
  await us.inHidden("setTimeout(()=>chrome.runtime.reload(),100)")
  await sleep(1500); await us.again()
  await until(async () => (await us.tell("status").catch(() => ({}))).connected, "the host again")
  const panel = await us.page("panel.html#test")
  await panel.until("document.querySelector('.agents')")
  const planner = await lab.agent("travel-planner", secrets["travel-planner"]), shopper = await lab.agent("shopping-helper", secrets["shopping-helper"])
  const trip = (await planner.must({ do: "open", url: url("rail.test", "/gate") })).tab, shop = (await shopper.must({ do: "open", url: url("shop.test", "/shop?quiet") })).tab
  await planner.ask({ do: "fill", tab: trip, selector: "#name", text: "someone" }); await shopper.must({ do: "read", tab: shop })
  await panel.until("document.querySelectorAll('.agents [data-tab]').length===2&&document.querySelectorAll('.mark.work').length===2")
  await look(panel, "panel-working", 400)
  await danish(panel, "document.querySelectorAll('.mark.work').length===2"); await look(panel, "panel-working-da", 400); await english()
  await panel.until("document.documentElement.lang==='en'&&document.querySelector('.agents')")

  // One is paused, and the other goes on. The way back opens a moment later.
  const paused = "document.querySelector('[data-key=pause-travel-planner]:not(:disabled)')&&document.querySelectorAll('.mark.work').length===1"
  await us.tell("pauseAgent", { id: "travel-planner" })
  await panel.until(paused); await look(panel, "panel-paused", 400)
  await danish(panel, paused); await look(panel, "panel-paused-da", 400); await english()
  await us.tell("resumeAgent", { id: "travel-planner" })
  await panel.until("document.documentElement.lang==='en'&&document.querySelector('.agents')&&!document.querySelector('.mark.stop')")

  const buy = shopper.ask({ do: "click", tab: shop, selector: "#buy" }), first = await question(us, "shopping-helper")
  const armed = "document.querySelector('.asks .yes:not(:disabled)')"
  await panel.until(armed)
  await look(panel, "panel-question", 400)
  await danish(panel, armed); await look(panel, "panel-question-da", 400); await english()
  await panel.until(`document.documentElement.lang==='en'&&${armed}`)
  await us.tell("answer", { ask: first.ask, yes: true }); await buy
  const second = shopper.ask({ do: "click", tab: shop, selector: "#sure" }), next = await question(us, "shopping-helper", first.ask)
  await panel.until(`document.querySelector('.asks')?.innerText.includes('cannot be undone')&&${armed}`)
  await look(panel, "panel-question-in-a-dialog", 400)
  await us.tell("answer", { ask: next.ask, yes: false }); await second
  const waiting = planner.ask({ do: "handoff", tab: trip, message: "The rail site asks for your password. Please log in and press Continue." })
  await panel.until("document.querySelector('figure')&&!document.querySelector('[data-key$=continue]').disabled")
  await look(panel, "panel-handover", 400)
  await danish(panel, "document.querySelector('figure')&&!document.querySelector('[data-key$=continue]').disabled"); await look(panel, "panel-handover-da", 400, false); await english()
  await panel.until("document.documentElement.lang==='en'&&document.querySelector('figure')&&!document.querySelector('[data-key$=continue]').disabled")
  await keys(panel, "the small window")
  await panel.press("Continue"); await waiting
  // A name that begins like a site the user knows, and is too long for one line.
  const far = (await shopper.must({ do: "open", url: url("accounts.shop.test.login-session.attacker-site.test", "/shop?quiet") })).tab, third = shopper.ask({ do: "click", tab: far, selector: "#buy" }), last = await question(us, "shopping-helper", next.ask)
  await panel.until(`document.querySelector('.ear')?.innerText.includes('attacker-site.test')&&${armed}`)
  await look(panel, "panel-question-long-site", 400)
  await us.tell("answer", { ask: last.ask, yes: false }); await third
  await us.tell("stop")
  await panel.until("document.querySelector('header').innerText.includes('stopped')&&!document.querySelector('header button').disabled")
  await look(panel, "panel-stopped", 400)
  await us.tell("resume")
  for (const id of ["travel-planner", "mail-sorter", "shopping-helper"]) await us.tell("removeAgent", { id })
  await panel.until("!document.querySelector('.agents')&&document.querySelector('.empty')")
  await look(panel, "panel-no-agents", 400)
  // As long as a name can be, with nothing to break it at.
  await us.tell("newAgent", { id: "a".repeat(64) })
  await panel.until("document.querySelector('.agents')")
  await look(panel, "panel-long-name", 400, false)
  return { kind, part, version: lab.version, load: load(), cases }
})
report(out)
