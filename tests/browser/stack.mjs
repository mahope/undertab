// Do Vivaldi's tab stacks and workspaces survive that a tab beside them changes places? node stack.mjs vivaldi
import { sleep, suite, withLab } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"
import { serve } from "./own-site.mjs"
const site = await serve({ "/one": () => "<title>one</title><h1>One</h1>", "/shop": () => "<title>shop</title><h1>Shop</h1>" })
const say = (name, x) => console.log(`STACK ${name}: ${JSON.stringify(x).slice(0, 1800)}`)
await withLab("vivaldi", { args: DEVTOOLS, limitMs: 200_000 }, async (lab) => {
  const a = await lab.agent(), us = await ours(lab)
  await suite(lab, a)
  const all = await us.targets()
  say("targets", all.map((t) => [t.type, t.url.slice(0, 90)]))
  const made = await us.inHidden(`const m=[];for(let i=0;i<6;i++)m.push((await chrome.tabs.create({url:${JSON.stringify(site.at("user.test", "/one"))},active:false})).id);await new Promise(r=>setTimeout(r,1500));return (await chrome.tabs.query({})).filter(t=>t.url.endsWith("/one")).sort((a,b)=>a.index-b.index).map(t=>t.id)`)
  say("made", made)
  say("what an extension sees of a tab", await us.inHidden(`const t=await chrome.tabs.get(${made[0]});return [Object.keys(t),t.vivExtData,t.groupId]`))
  const ui = await us.attach(all.find((t) => /^chrome-extension:\/\/mpognobbkildjkofajifpdfhcoklimli\/.*window\.html/.test(t.url)).targetId)
  const facts = () => ui.run(`return (await chrome.tabs.query({})).sort((a,b)=>a.windowId-b.windowId||a.index-b.index).map(t=>[t.id,t.index,t.active,(()=>{try{const v=JSON.parse(t.vivExtData||"{}");return [v.group,v.workspaceId]}catch{return t.vivExtData}})()])`)
  say("facts at first", await facts())
  const stack = (ids, group) => ui.run(`const out=[];for(const id of ${JSON.stringify(ids)}){const t=await chrome.tabs.get(id);let v={};try{v=JSON.parse(t.vivExtData||"{}")}catch{};v.group=${JSON.stringify(group)};const n=await chrome.tabs.update(id,{vivExtData:JSON.stringify(v)});out.push(n.vivExtData)}return out`)
  say("stacked", await stack(made.slice(2, 5), "6f0a1c52-1111-4111-8111-000000000001"))
  await sleep(1500)
  say("an extension sees of a stacked tab", await us.inHidden(`const t=await chrome.tabs.get(${made[3]});return [t.vivExtData,t.groupId]`))
  const strip = () => ui.run(`return [...document.querySelectorAll('#tabs-container .tab-position, #tabs-tabbar-container .tab-position, .tab-strip .tab-position')].map(e=>[e.className.replace(/\\s+/g,' ').slice(0,80),e.querySelector('[data-id],[id]')?.id,e.querySelectorAll('.tab').length,(e.style.cssText.match(/PositionX:[^;]*|PositionY:[^;]*/g)||[]).join()])`)
  say("strip", await strip())
  const { tab } = await a.must({ do: "open", url: site.at("shop.test", "/shop") })
  await sleep(600)
  const index = (id) => us.inHidden(`return (await chrome.tabs.get(${id})).index`), put = (id, i) => us.inHidden(`await chrome.tabs.move(${id},{index:${i}})`)
  for (const [name, before] of [["just before the stack", made[2]], ["in the middle of the stack", made[3]], ["just after the stack", made[5]]]) {
    await put(tab, (await index(before)) - ((await index(tab)) < (await index(before)) ? 1 : 0))
    await sleep(800)
    const was = [await facts(), await strip()], ok = []
    for (let i = 0; i < 8; i++) {
      const away = await us.inHidden(`const {shift}=await import("/shift.js");const d=shift(${tab});await new Promise(r=>setTimeout(r,150));const w=(await chrome.tabs.get(${tab})).index;await d;return w`)
      await sleep(400)
      const now = [await facts(), await strip()]
      ok.push([away, JSON.stringify(was[0]) === JSON.stringify(now[0]), JSON.stringify(was[1]) === JSON.stringify(now[1])])
      if (i === 0) say(`${name}, strip after`, now[1])
    }
    say(`${name}, facts`, was[0]); say(`${name}, [place while away, facts the same, strip the same]`, ok)
  }
  return {}
})
site.close()
