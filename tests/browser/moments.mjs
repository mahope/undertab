// The user's windows at a bad moment: stop pressed twice in a hurry, the name of a site that is made long to hide whose
// it is, and a history that is open while calls are under way or while much more happens than it reads at a time.
// node moments.mjs <vivaldi|chrome>
import { load, report, said, sleep, until, withLab } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"

const [kind] = process.argv.slice(2)
const out = await withLab(kind, { args: DEVTOOLS, bare: true }, async (lab) => {
  const { site } = lab, us = await ours(lab), cases = {}
  const same = (name, got, want) => { const pass = JSON.stringify(got) === JSON.stringify(want); cases[lab.last = name] = { pass, got, ...(!pass && { want }) } }
  await us.tell("setNewAgents", { finals: "OnItsOwn" })
  const a = await lab.agent("helper", await us.tell("newAgent", { id: "helper" })), b = await lab.agent("other", await us.tell("newAgent", { id: "other" }))

  // Stop, with the mouse and with the keyboard.
  const panel = await us.page("panel.html#moments"), stopped = async () => (await us.tell("status")).stopped
  await panel.send("Page.bringToFront"); await panel.send("Emulation.setFocusEmulationEnabled", { enabled: true })
  const ready = () => panel.until("document.querySelector('header button.stop')"), resume = "document.querySelector('header button:not(.stop):not(:disabled)')"
  const mouse = async (type, x, y) => panel.send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 })
  const ends = []
  for (const between of [60, 180, 350, 600]) {
    await ready()
    const [x, y] = await panel.run("const r=document.querySelector('header button').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]")
    for (const wait of [between, 0]) { await mouse("mousePressed", x, y); await mouse("mouseReleased", x, y); await sleep(wait) }
    await sleep(500)
    ends.push(await stopped())
    if (!ends.at(-1)) continue
    await panel.until(resume); await panel.press("Let agents go on")
    await until(async () => !(await stopped()), "agents to be let go")
  }
  same("two quick presses on stop are a stop", ends, [true, true, true, true])
  await ready()
  await panel.run("document.querySelector('header button').focus()")
  const enter = async () => { for (const type of ["keyDown", "keyUp"]) await panel.send("Input.dispatchKeyEvent", { type, key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, ...(type === "keyDown" && { text: "\r" }) }) }
  await enter(); await until(stopped, "the stop"); await enter(); await sleep(400)
  const still = await stopped()
  if (still) await panel.until(resume)
  same("so are two on Enter, and the keyboard is still at the button afterwards", [still, await panel.run("return document.activeElement===document.querySelector('header button')")], [true, true])
  if (still) await enter()
  await until(async () => !(await stopped()), "agents to be let go with the keyboard")

  // A name that begins like a site the user knows. Its end says whose it is.
  const long = `accounts.shop.test.login-session.${"a".repeat(60)}.attacker-site.test`
  await us.tell("setFinals", { id: "helper", finals: "AskFirst" })
  const { tab } = await a.must({ do: "open", url: `http://${long}:${site.port}/shop?quiet` }), buy = a.ask({ do: "click", tab, selector: "#buy" })
  await panel.until("document.querySelector('.ear')")
  const whole = await panel.run(`const e=document.querySelector('.ear'),b=e.querySelector('bdi'),out=e.getBoundingClientRect(),all=[...b.getClientRects()];return [b.textContent,all.every(r=>r.left>=out.left&&r.right<=out.right+0.5&&r.top>=out.top&&r.bottom<=out.bottom+0.5),document.documentElement.scrollWidth<=innerWidth]`)
  same("the name of a site is shown whole", whole, [long, true, true])
  await us.tell("answer", { ask: (await us.tell("status")).questions[0].ask, yes: false }); await buy

  // The history is open while the user has a tab. That call has no end yet, and nothing was cut off.
  const past = await us.page("history.html")
  await past.until("document.querySelector('.task')")
  const wait = a.ask({ do: "handoff", tab, message: "Log in" })
  const { since } = await until(async () => (await us.tell("status")).handovers[0], "the handover")
  const show = "for(const d of document.querySelectorAll('.task details'))d.open=true;", count = (k) => past.run(`return Number(document.querySelector('[data-count=${k}]').textContent)`)
  await past.run(show); await past.until("document.querySelector('.steps')?.innerText.includes('Still under way')")
  same("a call under way is not said to be cut off", [await count("unknown"), await past.run("return document.querySelector('.steps').innerText.includes('Handed over the tab')"), await past.run("return document.body.innerText.includes('stopped meanwhile')")], [0, true, false])

  // Then more happens at once than it reads in one go, as when its window has been asleep.
  const steps = () => past.run("return [...document.querySelectorAll('.task')].filter(t=>t.querySelector('h3')?.firstChild.data==='other').reduce((n,t)=>n+Number(t.querySelector('summary').textContent.replace(/\\D/g,'')),0)")
  const before = await steps()
  await us.inHidden(`await new Promise((ok,no)=>{const o=indexedDB.open('history',1);o.onerror=no;o.onsuccess=()=>{const t=o.result.transaction('entries','readwrite'),s=t.objectStore('entries');
    for(let i=0;i<500;i++)s.add({time:Date.now()-1000+i,agent:'other',action:'click',by:'agent',site:'shop.test',tab:9,label:'Buy now',decision:i===3?'final':'allowed',reason:'',result:'ok',sent:true,ask:0,length:0,ms:1});t.oncomplete=()=>{o.result.close();ok()};t.onabort=no}})`)
  await until(async () => (await steps()) > before, "the history to go on")
  same("nothing is left out when much has happened", [await steps() - before, await count("final")], [500, 2])
  await us.tell("continue", { tab, since })
  same("the agent goes on", said(await wait), "ok")
  await past.until("!document.body.innerText.includes('Still under way')", "the end of the handover in the history")
  same("a call that lasted has its end in the history", [await count("unknown"), await past.run("return document.body.innerText.includes('stopped meanwhile')")], [0, false])
  const [given] = (await us.tell("history", { limit: 600 })).filter((e) => e.action === "handoff")
  same("and is written down with when it began", [Math.abs(given.time - since) < 1500, given.time + given.ms <= Date.now()], [true, true])

  // One that was cut off is told as before: the worker starts anew.
  void a.ask({ do: "handoff", tab, message: "Log in" }).catch(() => {})
  await until(async () => (await us.tell("status")).handovers[0], "another handover")
  await us.inHidden("setTimeout(()=>chrome.runtime.reload(),100)")
  await sleep(1500); await us.again()
  const again = await us.page("history.html")
  await again.until("document.querySelector('.task')")
  same("a call that was cut off is unknown", await again.run("return Number(document.querySelector('[data-count=unknown]').textContent)"), 1)
  void b
  return { kind, version: lab.version, load: load(), cases }
})
report(out)
