// What becomes of the user's keys after a real click. node presses.mjs <vivaldi|chrome> <harm|ways>
import { said, sleep, withLab } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"
import { serve } from "./own-site.mjs"
const [kind, part] = process.argv.slice(2)
const site = await serve({
  "/page": () => `<title>page</title><form id=form><input id=text name=t> <input id=pass type=password name=p> <button id=send>Send</button></form><button id=b>Buy</button> <button id=go onclick="location.href='/next'">Next</button><p id=o></p><script>
const n={mouse:0,keys:0,down:0,up:0,submit:0,at:[]};onclick=(e)=>{if(!e.isTrusted)n.other=(n.other??0)+1;else if(e.detail)n.mouse++;else n.keys++};onkeydown=(e)=>{n.down++;n.at.push(e.key.length>1?e.key:"c")};onkeyup=()=>n.up++;form.onsubmit=(e)=>{e.preventDefault();n.submit++};
let press=0,touch=0;onmousedown=(e)=>{press++;n.ctrl=e.ctrlKey};onpointerdown=(e)=>{n.pointer=e.pointerType};
globalThis.told=()=>{o.textContent=JSON.stringify({...n,text:text.value,pass:pass.value.length,on:document.activeElement.id,focus:document.hasFocus(),seen:document.visibilityState})}
addEventListener("tell",told)</script>`,
  "/next": () => `<title>next</title><p>The next page</p><input id=text autofocus><p id=o></p><script>let k=0;onkeydown=()=>k++;addEventListener("tell",()=>{o.textContent=JSON.stringify({next:true,down:k,text:text.value})})</script>`,
})
const log = (...a) => console.log("TRACE", kind, ...a)
await withLab(kind, { args: DEVTOOLS, limitMs: 170_000 }, async (lab) => {
  const a = await lab.agent(), us = await ours(lab), { x } = lab
  await a.must({ do: "real_clicks", sites: ["shop.test"] })
  const open = async () => { const { tab } = await a.must({ do: "open", url: site.at("shop.test", "/page") }); await sleep(400); return tab }
  const inTab = (tab, code) => us.inHidden(`return (await chrome.scripting.executeScript({target:{tabId:${tab}},func:()=>{${code}}}))[0].result`)
  const told = (tab) => inTab(tab, `dispatchEvent(new Event("tell"));return document.querySelector("#o").textContent`)
  const users = () => lab.site.user.value
  /** The user goes back to their own field with the mouse. */
  const back = async () => { x("mousemove", ...lab.field, "click", "1"); await sleep(400) }
  const type = async (text) => { x("type", "--delay", "35", text); await sleep(300) }
  const key = async (...k) => { x("key", ...k); await sleep(200) }
  const mine = async (what) => { const before = users(); await type(what); return users().length - before.length }
  await back(); log("before anything, of 3 letters the user got", await mine("abc"))
  if (part === "harm") {
    const real = (tab, selector) => a.ask({ do: "click", tab, selector, real: true })
    for (const [name, selector] of [["a button", "#b"], ["a text field", "#text"], ["a password field", "#pass"], ["the button of a form", "#send"], ["a button that leads on", "#go"]]) {
      await back()
      const tab = await open(), before = users(), r = await real(tab, selector)
      await sleep(500)
      await type("secret word"); await key("Return"); await sleep(300)
      log(`${name}: ${said(r)}; typed 11 characters and Enter; the user got ${users().length - before.length}; page ${await told(tab)}`)
      await a.ask({ do: "close", tab })
    }
    // How long. One letter now and then.
    await back()
    const tab = await open(); await real(tab, "#text")
    const from = Date.now(), where = []
    for (const at of [1, 5, 15, 30, 45]) { await sleep(Math.max(0, from + at * 1000 - Date.now())); const before = users(); await type("k"); where.push(`${at} s: ${users() !== before ? "the user" : "not the user"}`) }
    log(`how long: ${where.join(", ")}; page ${await told(tab)}`)
    // What brings it back.
    await us.inHidden("const [t]=await chrome.tabs.query({active:true,lastFocusedWindow:true});await chrome.tabs.update(t.id,{active:true})"); log("the user's tab made active again, of 3 letters the user got", await mine("abc"))
    await a.ask({ do: "close", tab }); await sleep(500); log("the agent's tab closed, of 3 letters the user got", await mine("abc"))
    await back(); log("the user has clicked in their field, of 3 letters the user got", await mine("abc"))
  } else {
    // The same press in other ways, on the plain browser. `code` has `s`, which sends to the tab, and the point `x`,`y`.
    const mouse = `await s("Input.dispatchMouseEvent",{type:"mouseMoved",x,y});await s("Input.dispatchMouseEvent",{type:"mousePressed",x,y,button:"left",clickCount:1});await s("Input.dispatchMouseEvent",{type:"mouseReleased",x,y,button:"left",clickCount:1});`
    const swallow = `await chrome.scripting.executeScript({target,func:()=>{for(const t of ["keydown","keypress","keyup","beforeinput"])addEventListener(t,(e)=>{if(e.isTrusted){e.preventDefault();e.stopImmediatePropagation()}},true)}});`
    const ways = {
      "the mouse": mouse,
      "a touch": `await s("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y}]});await s("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});`,
      "a touch with Ctrl": `await s("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y}],modifiers:2});await s("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[],modifiers:2});`,
      "a tap": `await s("Input.synthesizeTapGesture",{x,y,gestureSourceType:"touch"});`,
      "a tap of the mouse": `await s("Input.synthesizeTapGesture",{x,y,gestureSourceType:"mouse"});`,
      "a touch made of the mouse": `await s("Input.emulateTouchFromMouseEvent",{type:"mousePressed",x:Math.round(x),y:Math.round(y),button:"left",clickCount:1});await s("Input.emulateTouchFromMouseEvent",{type:"mouseReleased",x:Math.round(x),y:Math.round(y),button:"left",clickCount:1});`,
      "the mouse, and the page's window blurred": `${mouse}await chrome.scripting.executeScript({target,func:()=>{document.activeElement?.blur();window.blur()}});`,
      "the mouse, with the user's input to that tab ignored": `await s("Input.setIgnoreInputEvents",{ignore:true});${mouse}`,
      "the mouse, and the keys stopped in the page": swallow + mouse,
      "the mouse without focus emulation": `await s("Emulation.setFocusEmulationEnabled",{enabled:false});${mouse}`,
    }
    for (const selector of ["#b", "#text"]) for (const [name, code] of Object.entries(ways)) {
      await back()
      const tab = await open(), before = users()
      const r = await us.inHidden(`const target={tabId:${tab}},late=(p)=>Promise.race([p,new Promise((_,no)=>setTimeout(no,3000,new Error("no answer")))]),s=(m,p={})=>late(chrome.debugger.sendCommand(target,m,p));
        const [{result:[x,y]}]=await chrome.scripting.executeScript({target,func:(q)=>{const b=document.querySelector(q).getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2]},args:[${JSON.stringify(selector)}]});
        await chrome.debugger.attach(target,"1.3");
        try{await s("Emulation.setFocusEmulationEnabled",{enabled:true});await s("Page.captureScreenshot",{format:"jpeg",quality:1});${code}await new Promise(r=>setTimeout(r,150));return "ok"}catch(e){return e.message}finally{await chrome.debugger.detach(target).catch(()=>{})}`)
      await sleep(400); await type("ab cd"); await key("Return")
      log(`${selector} by ${name}: ${r}; typed 5 and Enter; the user got ${users().length - before.length}; page ${await told(tab)}`)
      await a.ask({ do: "close", tab })
    }
  }
  return {}
}).catch((e) => log("failed", String(e.stack).slice(0, 700)))
site.close()
