// How the user's windows look: contrast, names, order and room, in light and dark, wide and narrow. With a folder,
// the pictures are written there. node screens.mjs <vivaldi|chrome> [folder]
import fs from "node:fs"
import { load, report, sleep, until, withLab } from "./lab.mjs"
import { DEVTOOLS, ours, question } from "./ours.mjs"

const [kind, folder] = process.argv.slice(2)

/** Runs in the window. Every text against what is behind it, every control's name and size, and what does not fit. */
const measure = () => {
  const light = ([r, g, b]) => [r, g, b].map((c) => (c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0)
  const dot = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true })
  const rgba = (color) => { dot.clearRect(0, 0, 1, 1); dot.fillStyle = color; dot.fillRect(0, 0, 1, 1); const [r, g, b, a] = dot.getImageData(0, 0, 1, 1).data; return [r, g, b, a / 255] }
  const over = (top, under) => top.slice(0, 3).map((c, i) => c * top[3] + under[i] * (1 - top[3]))
  const behind = (el) => { const layers = []; for (let at = el; at; at = at.parentElement) { const c = rgba(getComputedStyle(at).backgroundColor); layers.push(c); if (c[3] === 1) break } let out = [255, 255, 255]; for (const l of layers.reverse()) out = over(l, out); return out }
  const ratio = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
  const shown = (e) => e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && e.getClientRects().length
  const pale = [], tiny = [], nameless = [], small = [], wide = []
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
      const box = (e.matches("input[type=radio]") ? e.closest("label") : e).getBoundingClientRect()
      if (box.height < 24 || box.width < 24) small.push(`${name.slice(0, 30)} ${Math.round(box.width)}x${Math.round(box.height)}`)
      // The edge of a field or button against what is around it.
      if (e.matches("input:not([type=radio]),select,textarea")) { const r = ratio(over(rgba(s.borderTopColor), behind(e)), behind(e.parentElement)); if (r < 3) pale.push(`edge of ${name.slice(0, 30)} ${r.toFixed(2)}`) }
    }
    const { right } = e.getBoundingClientRect()
    if (right > document.documentElement.clientWidth + 1 && !e.closest(".scroll,.unseen")) wide.push(`${e.tagName}.${e.className} ${Math.round(right)}`)
  }
  return { pale: [...new Set(pale)], tiny, nameless, small: [...new Set(small)], wide: wide.slice(0, 5) }
}

const out = await withLab(kind, { args: DEVTOOLS, bare: true }, async (lab) => {
  const { site } = lab, us = await ours(lab), cases = {}, url = (host, path) => `http://${host}:${site.port}${path}`
  const none = JSON.stringify({ pale: [], tiny: [], nameless: [], small: [], wide: [] })
  if (folder) fs.mkdirSync(folder, { recursive: true })
  /** Both themes, and a check in each. */
  const look = async (p, name, width, height = 0) => {
    await p.send("Page.bringToFront")
    for (const theme of ["light", "dark"]) {
      await p.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: theme }, { name: "prefers-reduced-motion", value: "reduce" }] })
      await p.send("Emulation.setDeviceMetricsOverride", { width, height: height || 800, deviceScaleFactor: 1, mobile: false })
      await sleep(150)
      const tall = Math.min(await p.run("return document.documentElement.scrollHeight"), 2600)
      await p.send("Emulation.setDeviceMetricsOverride", { width, height: height || tall, deviceScaleFactor: 1, mobile: false })
      await sleep(150)
      const got = await p.run(`return (${measure})()`)
      cases[lab.last = `${name}, ${width} wide, ${theme}`] = { pass: JSON.stringify(got) === none, ...got }
      if (folder) fs.writeFileSync(`${folder}/${name}-${theme}.png`, Buffer.from((await p.send("Page.captureScreenshot", { format: "png" })).data, "base64"))
    }
    await p.send("Emulation.clearDeviceMetricsOverride")
  }
  const narrow = async (p, name) => {
    await p.send("Emulation.setDeviceMetricsOverride", { width: 375, height: 800, deviceScaleFactor: 1, mobile: false }); await sleep(200)
    const got = await p.run(`return (${measure})()`)
    cases[lab.last = `${name}, 375 wide`] = { pass: JSON.stringify(got) === none, ...got }
    await p.send("Emulation.clearDeviceMetricsOverride")
  }

  const welcome = await until(() => us.find("welcome.html"), "the first page")
  await welcome.until("document.querySelectorAll('.groups').length===2")
  await look(welcome, "welcome", 1000); await narrow(welcome, "welcome")
  const panel = await us.page("panel.html#test")
  await panel.until("document.querySelector('.empty')")
  await look(panel, "panel-no-agents", 400)

  await us.tell("setNewAgents", { finals: "OnItsOwn" })
  const secrets = {}
  for (const id of ["travel-planner", "mail-sorter", "shopping-helper"]) secrets[id] = await us.tell("newAgent", { id })
  await us.tell("setFinals", { id: "shopping-helper", finals: "AskFirst" })
  await until(async () => (await panel.text()).includes("shopping-helper"), "the agents in the window")
  await look(panel, "panel-nothing-waits", 400)

  const planner = await lab.agent("travel-planner", secrets["travel-planner"]), shopper = await lab.agent("shopping-helper", secrets["shopping-helper"])
  const trip = (await planner.must({ do: "open", url: url("rail.test", "/gate") })).tab, shop = (await shopper.must({ do: "open", url: url("shop.test", "/shop?quiet") })).tab
  const buy = shopper.ask({ do: "click", tab: shop, selector: "#buy" }), first = await question(us, "shopping-helper")
  await panel.until("document.querySelector('.asks .yes:not(:disabled)')")
  await look(panel, "panel-question", 400)
  await us.tell("answer", { ask: first.ask, yes: true }); await buy
  const second = shopper.ask({ do: "click", tab: shop, selector: "#sure" }), next = await question(us, "shopping-helper", first.ask)
  await panel.until("document.querySelector('.asks')?.innerText.includes('cannot be undone')")
  await look(panel, "panel-question-in-a-dialog", 400)
  await us.tell("answer", { ask: next.ask, yes: false }); await second
  const waiting = planner.ask({ do: "handoff", tab: trip, message: "The rail site asks for your password. Please log in and press Continue." })
  await panel.until("document.querySelector('figure')")
  await look(panel, "panel-handover", 400)
  await panel.press("Continue"); await waiting
  await planner.ask({ do: "fill", tab: trip, selector: "#name", text: "someone" }); await planner.ask({ do: "open", url: "https://bank.example/" }); await planner.ask({ do: "open", url: "chrome://settings" })
  await us.tell("setSite", { site: "diary.test", closed: true }); await us.tell("setSite", { site: "library.test", closed: false }); await us.tell("setRealClicks", { site: "maps.test", on: true })

  const settings = await us.page("settings.html")
  await settings.until("document.querySelectorAll('#history-rows tr').length>5&&document.querySelectorAll('#agent-list li').length===3")
  const part = async (id) => { await settings.run(`for(const s of document.querySelectorAll('main>section'))s.style.display=s.id===${JSON.stringify(id)}||!${JSON.stringify(id)}?'':'none'`) }
  await narrow(settings, "settings")
  await part("agents")
  await settings.run("document.querySelectorAll('#agent-list details')[1].open=true")
  await look(settings, "settings-agents", 1000); await narrow(settings, "settings with an agent open")
  await settings.run("document.querySelector('#agent-id').value='note-taker';document.querySelector('#add-form button').click()")
  await settings.until("document.querySelector('.key')")
  // The picture shows a key that was never one.
  await settings.run("document.querySelector('.key').textContent='example-key-example-key-example-key-example';document.querySelectorAll('#agent-list details')[1].open=false")
  await look(settings, "settings-new-key", 1000); await narrow(settings, "a new key")
  for (const id of ["sites", "clicks", "history"]) { await part(id); await look(settings, `settings-${id}`, 1000); await narrow(settings, id) }

  await us.tell("stop")
  await panel.until("document.querySelector('header').innerText.includes('stopped')")
  await look(panel, "panel-stopped", 400)
  // Everything can be reached with the keyboard, and it shows where one is.
  await part("")
  for (const [p, name] of [[panel, "the small window"], [settings, "the settings"], [welcome, "the first page"]]) {
    await p.send("Page.bringToFront"); await p.send("Emulation.setFocusEmulationEnabled", { enabled: true }); await sleep(200)
    await p.run("document.activeElement.blur();window.been=[];addEventListener('focusin',e=>{const s=getComputedStyle(e.target);been.push([e.target,s.outlineStyle!=='none'&&parseFloat(s.outlineWidth)>=2])},true)")
    // From the first one on, so that the browser's own buttons are not among them.
    const count = await p.run("const radio=new Set(),all=[...document.querySelectorAll('a[href],button:not(:disabled),input,select,textarea,summary,[tabindex=\"0\"]')].filter(e=>e.checkVisibility()&&!(e.type==='radio'&&(radio.has(e.name)||!radio.add(e.name))));all[0].focus();return all.length")
    for (let i = 0; i < count - 1; i++) for (const type of ["keyDown", "keyUp"]) await p.send("Input.dispatchKeyEvent", { type, key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 })
    await sleep(500) // Vivaldi hands keys on a little later.
    const got = await p.run("return [new Set(been.map(b=>b[0])).size,been.filter(b=>!b[1]).map(b=>b[0].outerHTML.slice(0,80))]")
    cases[`all of ${name} is reached with Tab, with a mark`] = { pass: got[0] >= count && !got[1].length, of: count, got }
  }
  return { kind, version: lab.version, load: load(), cases }
})
report(out)
