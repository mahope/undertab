// The signed calls and the page scripts together: waiting, a click at a place, and that nothing is done for a call
// that has ended. node calls.mjs <vivaldi|chrome>
import { load, report, sleep, suite, until, withLab } from "./lab.mjs"

const [kind] = process.argv.slice(2), VIVALDI = kind === "vivaldi" // There a real click is never made.
const out = await withLab(kind, {}, async (lab) => {
  const { site } = lab, a = await lab.agent(), { cases, check, user } = await suite(lab, a)
  const open = async (path) => (await a.must({ do: "open", url: site.url + path })).tab
  const inPage = async (code) => { site.hits.delete("command"); await site.command(code); await until(() => site.hits.delete("command"), "the page to run a command") }

  const canvas = await open(`/click?name=${encodeURIComponent("position on canvas")}&id=place`)
  await check("click at the wrong place", canvas, { do: "click", selector: "#t", position: { x: 20, y: 50 } }, "ok", [])
  await check("click at a place outside", canvas, { do: "click", selector: "#t", position: { x: 500, y: 50 } }, "not_supported", [])
  await check("click at the right place", canvas, { do: "click", selector: "#t", position: { x: 100, y: 20 } }, "ok", ["place"])

  let tab = await open("/press")
  await check("wait for the page", tab, { do: "wait", for: "load" }, "ok", [])
  await check("wait for what is there", tab, { do: "wait", for: { text: "This cancels  your order." } }, "ok", [])
  const later = async (name, wait, code) => {
    const from = performance.now(), waiting = a.ask({ do: "wait", tab, for: wait })
    await sleep(600)
    const early = await Promise.race([waiting, sleep(0).then(() => null)])
    await inPage(code)
    const r = await waiting
    cases[name] = { pass: early === null && r.met === true, answer: r.message ?? r.met, ms: Math.round(performance.now() - from) }
  }
  await later("wait for a text", { text: "Ready now" }, "out.textContent='Ready now'")
  await later("wait for an element", { selector: "#fresh" }, "out.innerHTML='<b id=fresh>x</b>'")
  await check("wait for what never comes", tab, { do: "wait", for: { selector: "#never" }, timeoutMs: 1000 }, "timeout", [])
  await check("wait for a selector that cannot be read", tab, { do: "wait", for: { selector: "b[" } }, "malformed", [])
  await check("click with a selector that cannot be read", tab, { do: "click", selector: "b[" }, "malformed", [])

  // A page that is busy runs our script only when it has time. By then the call has ended. Its timers are
  // slow in the background, so a reply from the server starts the work.
  const busy = async () => { await inPage("fetch('/slow?ms=100').then(()=>{const end=Date.now()+2500;while(Date.now()<end);})"); await sleep(300) }
  const nothing = async (name, end) => {
    await inPage("amount.value='1';form.onsubmit=null;oninput=()=>report('hit',{id:'input'})"); await busy()
    site.hits.clear()
    const r = await end()
    await sleep(3200)
    cases[name] = { pass: !site.hits.size && (r === undefined || (r.error !== undefined && r.sent === false)), answer: r?.error, sent: r?.sent, hits: [...site.hits] }
    await check(`${name}: the page answers again`, tab, { do: "click", selector: "#plain" }, "ok", ["plain"])
  }
  await nothing("click out of time on a busy page", () => a.ask({ do: "click", tab, selector: "#plain", timeoutMs: 1000 }))
  await nothing("fill out of time on a busy page", () => a.ask({ do: "fill", tab, selector: "#amount", text: "7", timeoutMs: 1000 }))
  await nothing("click cancelled on a busy page", async () => {
    const click = a.ask({ do: "click", tab, selector: "#plain", id: "stop-me" })
    await sleep(300)
    await a.must({ do: "cancel", call: "stop-me" })
    return click
  })
  // Busy in bursts, so that the call ends while another of its steps waits for the page each time.
  const bursts = []
  for (let timeoutMs = 1000; timeoutMs <= 2500; timeoutMs += 300) {
    const ref = (await a.must({ do: "read", tab })).outline.match(/\[(\S+)\] button "Add"/)[1]
    await inPage("{const c=new MessageChannel();let n=6;c.port1.onmessage=()=>{const end=Date.now()+600;while(Date.now()<end);if(--n)c.port2.postMessage(0)};c.port2.postMessage(0)}")
    site.hits.clear()
    const r = await a.ask({ do: "click", tab, ...(timeoutMs % 200 ? { ref } : { selector: "#plain" }), timeoutMs })
    // A click that was already on its way may come, but soon.
    await sleep(400)
    const soon = site.hits.has("plain")
    await sleep(3600 - timeoutMs)
    const hit = site.hits.has("plain")
    bursts.push({ pass: r.error ? hit === soon && (r.sent || !hit) : hit, timeoutMs, answer: r.error ?? "ok", sent: r.sent, soon, hit })
  }
  cases["click out of time at any step: nothing was sent, and nothing comes"] = { pass: bursts.every((b) => b.pass) && bursts.some((b) => b.answer === "timeout"), bursts }

  // An editor that keeps the page busy as it gets the focus. The text would come after that.
  await inPage("{const e=document.body.appendChild(document.createElement('div'));e.id='rich';e.contentEditable='true';e.textContent='old';e.oninput=()=>report('hit',{id:'typed'});e.onfocus=()=>{report('hit',{id:'focused'});const end=Date.now()+2500;while(Date.now()<end);}}")
  site.hits.clear()
  const rich = await a.ask({ do: "fill", tab, selector: "#rich", text: "new", timeoutMs: 1000 })
  await sleep(3200)
  cases["fill out of time in an editor that is slow to take the focus"] = { pass: rich.error === "timeout" && [...site.hits].join() === "focused", answer: rich.error, hits: [...site.hits] }
  await a.must({ do: "close", tab })

  // Off until the user turns it on for the site. That a debugger came would show in the tab's own page.
  tab = (await a.must({ do: "open", url: `http://shop.test:${site.port}/press` })).tab
  await check("real click where the user has said nothing", tab, { do: "click", selector: "#plain", real: true }, VIVALDI ? "not_supported" : "real_click_off", [])
  const { message, sent } = await a.ask({ do: "click", tab, selector: "#plain", real: true })
  cases["real click that is off: nothing sent, and says what to do"] = { pass: sent === false && message.includes("handoff"), message, sent }
  await check("an ordinary click there", tab, { do: "click", selector: "#plain", real: false }, "ok", ["plain"])
  await a.must({ do: "real_clicks", sites: ["shop.test"] })
  await check("real click where the user has turned it on", tab, { do: "click", selector: "#plain", real: true }, ...(VIVALDI ? ["not_supported", []] : ["ok", ["plain"]]))
  if (!VIVALDI) {
    await a.must({ do: "real_clicks", sites: ["other.test"] })
    await check("real click after the user has turned it off", tab, { do: "click", selector: "#plain", real: true }, "real_click_off", [])
  }
  await a.must({ do: "close", tab })
  const b = await lab.agent()
  tab = (await b.must({ do: "open", url: `${site.url}/press` })).tab
  await busy()
  site.hits.clear()
  void b.ask({ do: "click", tab, selector: "#plain" })
  await sleep(300)
  b.leave()
  await sleep(3500)
  cases["click by a client that has left a busy page"] = { pass: !site.hits.has("plain"), hits: [...site.hits] }
  return { kind, version: lab.version, load: load(), user: await user(), cases }
})
report(out)
