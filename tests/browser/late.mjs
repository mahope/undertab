// What is left of a call after it has ended, when the user has the tab or has pressed stop.
// node late.mjs <chrome|vivaldi>
import { report, sleep, until, withLab } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"
import { serve } from "./own-site.mjs"

const [kind] = process.argv.slice(2), loads = []
const later = (ms, text) => new Promise((ok) => setTimeout(ok, ms, { body: text }))
const site = await serve({
  // Fetches for two seconds, and leads to a file meanwhile.
  "/shop": () => { loads.push(Date.now()); return `<title>shop</title><h1>Shop</h1><input id=n><p id=o></p><button id=go onclick="o.textContent='Loading';fetch('/late?ms=1900');setTimeout(()=>location='/file',50)">Show</button><button id=b>Other</button>` },
  "/late": (u) => later(+u.searchParams.get("ms"), "x"),
  "/file": () => ({ headers: { "content-type": "application/zip", "content-disposition": "attachment; filename=a.zip" }, body: "PK" }),
})
// A page whose text comes at once and whose end never does.
import http from "node:http"
const slow = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.write(`<title>slow</title><h1>Log in</h1><input id=n autofocus>${"<p>text</p>".repeat(300)}`) })
await new Promise((ok) => slow.listen(0, "127.0.0.1", ok))

const out = await withLab(kind, { args: DEVTOOLS }, async (lab) => {
  const a = await lab.agent(), b = await lab.agent(a.id), us = await ours(lab), cases = {}
  const handover = (tab) => until(async () => (await us.tell("status")).handovers.find((h) => h.tab === tab), "the handover")
  const there = (tab) => us.inHidden(`return chrome.tabs.get(${tab}).then(t=>t.url,()=>"closed")`)

  // 1. `open` is still waiting for the page when another call of the agent gives the tab to the user, who keeps it.
  for (const what of ["has", "keeps"]) {
    const opening = a.ask({ do: "open", url: `http://shop.test:${slow.address().port}/`, timeoutMs: 6000 })
    const tab = await until(async () => (await b.ask({ do: "list" })).tabs.find((t) => t.url.includes(`:${slow.address().port}`))?.tab, "the tab")
    const giving = b.ask({ do: "handoff", tab, message: "Log in" }), h = await handover(tab)
    if (what === "keeps") await us.tell("keep", { tab, since: h.since })
    const before = await there(tab), opened = await opening
    await sleep(500)
    const after = await there(tab)
    cases[`a tab that the user ${what} is not closed when \`open\` runs out of time`] = { pass: after !== "closed", before, after, open: opened.error ?? "ok", handoff: await Promise.race([giving.then((r) => r.error ?? r.back), sleep(300).then(() => "waits")]) }
  }

  // 2. A click that is given up while it waits for what the page fetches. Then the user gets the tab, or presses stop.
  for (const what of ["handoff", "stop"]) for (const list of [false, true]) {
    const { tab } = await a.must({ do: "open", url: site.at("shop.test", "/shop") })
    loads.length = 0
    const click = { do: "click", selector: "#go" }, id = `c-${what}-${list}`
    const doing = a.ask(list ? { do: "steps", tab, id, steps: [click, { do: "click", selector: "#b" }] } : { ...click, tab, id })
    await sleep(700)
    if (what === "stop") await us.tell("stop")
    else { await b.ask({ do: "cancel", call: id }); void b.ask({ do: "handoff", tab, message: "Yours" }); await handover(tab) }
    const from = Date.now(), ended = (await doing).error, early = loads.filter((t) => t <= from).length
    await sleep(3000)
    const late = loads.filter((t) => t > from).map((t) => t - from)
    cases[`after ${what} the ended ${list ? "steps" : "click"} does nothing in the tab`] = { pass: late.length === 0, ended, early, late }
    if (what === "stop") await us.tell("resume")
  }
  return { kind, version: lab.version, cases }
})
report(out)
process.exit(process.exitCode ?? 0)
