// Do Vivaldi's tab stacks and workspaces survive that a tab beside them changes places? node stack.mjs vivaldi
import { execFileSync } from "node:child_process"
import { sleep, suite, withLab } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"
import { serve } from "./own-site.mjs"
const site = await serve({ "/one": () => "<title>one</title><h1>One</h1>", "/shop": () => "<title>shop</title><h1>Shop</h1>" })
const say = (name, x) => console.log(`STACK ${name}: ${JSON.stringify(x).slice(0, 1800)}`)
await withLab("vivaldi", { args: DEVTOOLS, limitMs: 200_000 }, async (lab) => {
  const a = await lab.agent(), us = await ours(lab)
  const x = (...args) => execFileSync("xdotool", args.map(String), { env: lab.env, encoding: "utf8" })
  const shot = (name) => execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "x11grab", "-video_size", "1440x960", "-i", lab.env.DISPLAY, "-frames:v", "1", `out/${name}.png`], { env: lab.env })
  const all = await us.targets()
  say("targets", all.map((t) => [t.type, t.url.slice(0, 90)]))
  const made = await us.inHidden(`const m=[];for(let i=0;i<6;i++)m.push((await chrome.tabs.create({url:${JSON.stringify(site.at("user.test", "/one"))},active:false})).id);await new Promise(r=>setTimeout(r,1500));return (await chrome.tabs.query({})).filter(t=>t.url.endsWith("/one")).sort((a,b)=>a.index-b.index).map(t=>t.id)`)
  say("made", made)
  say("what an extension sees of a tab", await us.inHidden(`const t=await chrome.tabs.get(${made[0]});return [Object.keys(t),t.vivExtData,t.groupId]`))
  const ui = await us.attach(all.find((t) => /^chrome-extension:\/\/mpognobbkildjkofajifpdfhcoklimli\/.*window\.html/.test(t.url)).targetId)
  const facts = () => ui.run(`return (await chrome.tabs.query({})).sort((a,b)=>a.windowId-b.windowId||a.index-b.index).map(t=>[t.id,t.index,t.active,(()=>{try{const v=JSON.parse(t.vivExtData||"{}");return [v.group,v.workspaceId,t.groupId]}catch{return t.vivExtData}})()])`)
  say("facts at first", await facts())
  const strip = () => ui.run(`return [...document.querySelectorAll('#tabs-container .tab-position, #tabs-tabbar-container .tab-position, .tab-strip .tab-position')].map(e=>[e.className.replace(/\\s+/g,' ').slice(0,80),e.querySelector('[data-id],[id]')?.id,e.querySelectorAll('.tab').length,(e.style.cssText.match(/PositionX:[^;]*|PositionY:[^;]*/g)||[]).join()])`)

  // As a user does it: hold Ctrl and press three tabs, then Ctrl+G. If that makes no stack, the menu's command is looked for.
  const at = (id) => ui.run(`const e=document.getElementById("tab-${id}");const r=e.getBoundingClientRect();return {x:Math.round(screenX+r.width*0.6+r.x),y:Math.round(screenY+r.y+r.height/2)}`)
  const look = () => ui.run(`return [...document.querySelectorAll('.tab-position')].map(e=>[e.className,[...e.querySelectorAll('[id^=tab-]')].map(x=>x.id+" "+x.className).join("|").slice(0,300)])`)
  say("window", [await ui.run("return [screenX,screenY,innerWidth,innerHeight,devicePixelRatio]"), await at(made[2])])
  // The first is brought to the front, and the two after it are chosen beside it.
  const [p, q, s] = [await at(made[2]), await at(made[3]), await at(made[4])]
  x("mousemove", p.x, p.y, "click", 1); await sleep(800)
  x("keydown", "ctrl"); x("mousemove", q.x, q.y, "click", 1); await sleep(300); x("mousemove", s.x, s.y, "click", 1); await sleep(300); x("keyup", "ctrl"); await sleep(300)
  shot("selected"); say("selected", await look())
  const many = () => ui.run("return document.querySelectorAll('.tab-position').length")
  const alone = await many(), made3 = async () => (await many()) < alone || (await facts()).some((f) => f[3]?.[0] || f[3]?.[2] >= 0)
  x("key", "F2"); await sleep(1200); x("type", "--delay", 40, "stack"); await sleep(1200); shot("commands")
  say("commands", await ui.run("return [...document.querySelectorAll('.quick-command')].map(e=>e.innerText.replace(/\\s+/g,' ')).slice(0,20)"))
  const command = await ui.run("const e=[...document.querySelectorAll('.quick-command')].find(e=>e.innerText.trim()==='Stack Tabs');if(!e)return null;const r=e.getBoundingClientRect();return {x:Math.round(screenX+r.x+80),y:Math.round(screenY+r.y+r.height/2),text:e.innerText}")
  say("command", command)
  x("mousemove", command.x, command.y, "click", 1)
  await sleep(1500)
  say("after stacking", await look()); shot("stacked")
  say("facts of all, whole", await ui.run(`return (await chrome.tabs.query({})).map(t=>[t.id,t.index,t.groupId,t.vivExtData])`))
  const stacked = await made3()
  say("IS THERE A STACK", stacked)
  say("an extension sees of a stacked tab", await us.inHidden(`const t=await chrome.tabs.get(${made[3]});return [t.vivExtData,t.groupId]`))
  if (!stacked) return {}
  await us.inHidden(`await chrome.tabs.update(${made[0]},{active:true})`); await sleep(800)
  const { tab } = await a.must({ do: "open", url: site.at("shop.test", "/shop") })
  await sleep(800)
  /** The row as text: T is the agent's tab, u the user's active one, h our own page, and brackets are a stack. */
  const seen = () => ui.run(`const made=${JSON.stringify(made)};let last="",s="";for(const t of (await chrome.tabs.query({})).sort((a,b)=>a.index-b.index)){let g="";try{g=JSON.parse(t.vivExtData||"{}").group??""}catch{};if(g!==last){if(last)s+=")";if(g)s+="(";last=g}s+=t.id===${tab}?"T":made.includes(t.id)?"abcdefgh"[made.indexOf(t.id)]:/panel/.test(t.url)?"h":"u"}return s+(last?")":"")`)
  const index = (id) => us.inHidden(`return (await chrome.tabs.get(${id})).index`), put = (id, i) => us.inHidden(`await chrome.tabs.move(${id},{index:${i}})`)
  say("ROW at first", await seen())
  const go = async (ways, from) => {
    for (const [name, to] of ways) {
      await put(tab, -1); await sleep(500)
      const clean = await seen()
      if (from !== null) { await put(tab, from); await sleep(700) }
      const before = await seen(), was = await index(tab)
      await put(tab, to(was)); await sleep(300)
      const away = await seen()
      await put(tab, was); await sleep(700)
      const after = await seen()
      say("WAY " + name, { clean, before, away, after, same: before === after })
    }
  }
  const all4 = [["one to the right", (i) => i + 1], ["one to the left", (i) => i - 1], ["to the end", () => -1], ["to the front", () => 0]]
  const first = await index(made[2])
  say("T right before the stack", ""); await go(all4, first)
  say("T after the first of the stack", ""); await go(all4, first + 1)
  say("T before the last of the stack", ""); await go(all4, first + 2)
  say("T right after the stack", ""); await go(all4, first + 3)
  say("T at the end", ""); await go(all4.slice(1).filter(([n]) => n !== "to the end"), null)
  // The stack is the last in the row.
  for (const id of [made[5]]) await put(id, 1)
  await us.inHidden("const t=await chrome.tabs.getCurrent();await chrome.tabs.move(t.id,{index:1})"); await sleep(600)
  say("T at the end, right after the stack", ""); await go(all4.slice(1).filter(([n]) => n !== "to the end"), null)
  const f2 = await index(made[2])
  say("T right before the stack that is last", ""); await go(all4, f2)
  say("ROW at last", await seen())
  shot("at-last")
  return {}
})
site.close()
