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
  const command = await ui.run("const e=[...document.querySelectorAll('.quick-command')].find(e=>/(create|make|new).*stack|stack.*select|group.*select/i.test(e.innerText));if(!e)return null;const r=e.getBoundingClientRect();return {x:Math.round(screenX+r.x+80),y:Math.round(screenY+r.y+r.height/2),text:e.innerText}")
  say("command", command)
  if (command) { x("mousemove", command.x, command.y, "click", 1); await sleep(1500); shot("by-command") } else { x("key", "Escape"); await sleep(500) }
  if (!await made3()) {
    // A tab let go over the middle of another makes a stack.
    for (const [from, to] of [[made[3], made[2]], [made[4], made[2]]]) {
      const f = await at(from), g = await ui.run(`const r=document.getElementById("tab-${to}").getBoundingClientRect();return {x:Math.round(screenX+r.x+r.width/2),y:Math.round(screenY+r.y+r.height/2)}`)
      x("mousemove", f.x, f.y, "mousedown", 1); await sleep(300)
      for (let i = 1; i <= 12; i++) { x("mousemove", Math.round(f.x + (g.x - f.x) * i / 12), g.y); await sleep(50) }
      await sleep(1200); shot("dragging"); x("mouseup", 1); await sleep(1200)
    }
    x("mousemove", p.x, p.y, "click", 3); await sleep(1000); shot("menu"); x("key", "Escape")
  }
  await sleep(1500)
  say("after stacking", await look()); shot("stacked")
  say("facts of all, whole", await ui.run(`return (await chrome.tabs.query({})).map(t=>[t.id,t.index,t.groupId,t.vivExtData])`))
  const stacked = await made3()
  say("IS THERE A STACK", stacked)
  say("an extension sees of a stacked tab", await us.inHidden(`const t=await chrome.tabs.get(${made[3]});return [t.vivExtData,t.groupId]`))
  if (!stacked) return {}
  await us.inHidden(`await chrome.tabs.update(${made[0]},{active:true})`); await sleep(800)
  const { tab } = await a.must({ do: "open", url: site.at("shop.test", "/shop") })
  await sleep(600)
  const index = (id) => us.inHidden(`return (await chrome.tabs.get(${id})).index`), put = (id, i) => us.inHidden(`await chrome.tabs.move(${id},{index:${i}})`)
  for (const [name, before] of [["just before the stack", made[2]], ["in the middle of the stack", made[3]], ["just after the stack", made[5]]]) {
    await put(tab, (await index(before)) - ((await index(tab)) < (await index(before)) ? 1 : 0))
    await sleep(800)
    const was = [await facts(), await look()], ok = []
    for (let i = 0; i < 8; i++) {
      const away = await us.inHidden(`const {shift}=await import("/shift.js");const d=shift(${tab});await new Promise(r=>setTimeout(r,150));const w=(await chrome.tabs.get(${tab})).index;await d;return w`)
      await sleep(400)
      const now = [await facts(), await look()]
      ok.push([away, JSON.stringify(was[0]) === JSON.stringify(now[0]), JSON.stringify(was[1]) === JSON.stringify(now[1])])
      if (i === 0) say(`${name}, strip after`, now[1])
    }
    say(`${name}, facts`, was[0]); say(`${name}, [place while away, facts the same, strip the same]`, ok)
  }
  shot("at-last")
  return {}
})
site.close()
