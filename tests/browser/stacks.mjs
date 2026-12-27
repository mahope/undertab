// The empty tab that makes Vivaldi draw another leaves the stacks of the user's as they were, wherever the agent's tab
// is. No extension is told of the stacks, so they are read, and made, in the browser's own window. node stacks.mjs vivaldi
import { load, report, sleep, suite, until, withLab } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"
import { serve } from "./own-site.mjs"

const [kind] = process.argv.slice(2)
const site = await serve({ "/one": () => "<title>one</title><h1>A page of the user's</h1>", "/shop": () => "<title>shop</title><h1>Shop</h1>" })

const out = await withLab(kind, { args: DEVTOOLS, limitMs: 160_000 }, async (lab) => {
  const a = await lab.agent(), us = await ours(lab), { cases, user } = await suite(lab, a), told = await user() // From here on the mouse and the keys are ours.
  const made = await us.inHidden(`for(let i=0;i<6;i++)await chrome.tabs.create({url:${JSON.stringify(site.at("user.test", "/one"))},active:false});await new Promise((ok)=>setTimeout(ok,1500));return (await chrome.tabs.query({})).filter((t)=>t.url.endsWith("/one")).sort((a,b)=>a.index-b.index).map((t)=>t.id)`)
  const ui = await us.attach((await us.targets()).find((t) => /^chrome-extension:\/\/mpognobbkildjkofajifpdfhcoklimli\/.*window\.html/.test(t.url)).targetId)
  const middle = (find) => ui.run(`const r=(${find})?.getBoundingClientRect();return r&&[Math.round(screenX+r.x+Math.min(r.width/2,80)),Math.round(screenY+r.y+r.height/2)].map(String)`)
  const click = async (find) => { lab.x("mousemove", ...await middle(find), "click", "1"); await sleep(500) }
  const inRow = (id) => `document.getElementById("tab-${id}")`, stack = made.slice(2, 5)
  await click(inRow(stack[0]))
  lab.x("keydown", "ctrl")
  try { for (const id of stack.slice(1)) await click(inRow(id)) } finally { lab.x("keyup", "ctrl") }
  lab.x("key", "F2")
  await sleep(1000)
  lab.x("type", "--delay", "40", "stack tabs")
  const command = "[...document.querySelectorAll('.quick-command')].find((e)=>e.innerText.trim()==='Stack Tabs')"
  await until(() => middle(command), "the command that makes a stack")
  await click(command)

  /** The row, each tab with its stack, which is null for most. The names of the stacks are left out. */
  const row = (tab) => ui.run(`const stacks=[];return (await chrome.tabs.query({})).sort((a,b)=>a.index-b.index).map((t)=>{const g=JSON.parse(t.vivExtData||"{}").group;if(g&&!stacks.includes(g))stacks.push(g);return [t.id===${tab}?"ours":${JSON.stringify(stack)}.includes(t.id)?"stacked":"other",g?stacks.indexOf(g):null]})`)
  await until(async () => (await row(0)).filter(([, g]) => g === 0).length === 3, "the stack")
  await us.inHidden(`await chrome.tabs.update(${made[0]},{active:true})`)
  const index = (id) => us.inHidden(`return (await chrome.tabs.get(${id})).index`), put = (id, to) => us.inHidden(`await chrome.tabs.move(${id},{index:${to}})`)
  const same = (x, y) => JSON.stringify(x) === JSON.stringify(y)
  const mine = async (place) => {
    const { tab } = await a.must({ do: "open", url: site.at("shop.test", "/shop") })
    await sleep(400)
    await put(tab, -1)
    await sleep(300)
    if (place) { await put(tab, await place()); await sleep(400) }
    return tab
  }
  const trial = async (name, place, inside = false) => {
    const tab = await mine(place), before = await row(tab)
    const came = await us.inHidden(`const {redraw}=await import("/redraw.js");let came=false;chrome.tabs.onCreated.addListener((t)=>{if((t.pendingUrl||t.url).endsWith("/helper.html"))came=true});await redraw(${tab});await redraw(${tab},undefined,2);return came`)
    await sleep(700)
    const after = await row(tab)
    cases[name] = { pass: came && same(before, after) && before.some(([who, g]) => who === "ours" && (g !== null) === inside), came, before, after }
    await a.ask({ do: "close", tab })
  }
  await trial("right before a stack", () => index(stack[0]))
  await trial("right after a stack", async () => await index(stack.at(-1)) + 1)
  await trial("in the stack itself", () => index(stack[1]), true)
  await trial("last of all")
  for (const id of [...stack].reverse()) await put(id, 1) // Beside the user's own tab, first in the row.
  await sleep(500)
  await trial("last, with the stack near the front")
  for (const id of stack) await put(id, -1)
  await sleep(500)
  await trial("last, right after the stack")
  // Vivaldi opens a new tab beside the user's own, so also the agent's is in the stack then.
  for (const [i, id] of stack.entries()) {
    await us.inHidden(`await chrome.tabs.update(${id},{active:true})`)
    await sleep(500)
    await trial(`the user is in the stack, at ${i + 1} of 3`, undefined, true)
  }
  // Or the reading above could find nothing. A step in between two of them, and Vivaldi takes it in.
  const tab = await mine(() => index(stack[1]))
  cases["a tab that comes in between two of them is taken in"] = { pass: (await row(tab)).some(([who, g]) => who === "ours" && g !== null) }
  return { kind, version: lab.version, load: load(), user: told, cases }
})
report(out)
site.close()
