// Can a page be kept from reaching others with headers that the extension puts on it? A tab is loaded once as it is,
// once with a sandbox and once with COOP, and says what is still open to code in it.
// In tests/browser/sandbox/run.sh: node prototype/script-sandbox.mjs <vivaldi|chrome>
import { sleep, withLab } from "../tests/browser/lab.mjs"
import { DEVTOOLS, ours } from "../tests/browser/ours.mjs"
import { serve } from "../tests/browser/own-site.mjs"

const [kind] = process.argv.slice(2), json = (body) => ({ headers: { "content-type": "application/json" }, body })
const site = await serve({
  "/page": () => `<title>page</title><p id=t>waiting</p><script>fetch("/data").then((r)=>r.json()).then((d)=>{t.textContent=d.text},(e)=>{t.textContent="no data"})</script>`,
  "/data": () => json('{"text":"from the server"}'), "/login": () => "<title>login</title><input id=p>",
})
const HEADERS = { "as it is": undefined, sandbox: ["content-security-policy", "append", "sandbox allow-scripts"], COOP: ["cross-origin-opener-policy", "set", "same-origin"] }
const out = await withLab(kind, { args: [...DEVTOOLS, `--unsafely-treat-insecure-origin-as-secure=http://shop.test:${site.port}`, "--test-type", "--disable-popup-blocking"] }, async (lab) => {
  const us = await ours(lab), found = {}
  for (const [name, header] of Object.entries(HEADERS)) {
    const tab = await us.inHidden(`return (await chrome.tabs.create({url:"about:blank",active:false})).id`)
    if (header) await us.inHidden(`await chrome.declarativeNetRequest.updateSessionRules({removeRuleIds:[900],addRules:[{id:900,priority:9,condition:{tabIds:[${tab}],resourceTypes:["main_frame"]},action:{type:"modifyHeaders",responseHeaders:[{header:"${header[0]}",operation:"${header[1]}",value:"${header[2]}"}]}}]})`)
    await us.inHidden(`await chrome.tabs.update(${tab},{url:${JSON.stringify(site.at("shop.test", "/page"))}})`)
    await sleep(1500)
    found[name] = await us.inHidden(`const [{result}]=await chrome.scripting.executeScript({target:{tabId:${tab}},world:"MAIN",func:async()=>{
      const can=async(f)=>{try{return await f()}catch(e){return e.name}}
      return {
        "the page's own data":document.querySelector("#t").textContent,
        "opens and reaches a login":await can(async()=>{const w=window.open("/login","login");if(!w)return "no window";await new Promise((r)=>setTimeout(r,1500));const n=w.closed?"cut off":w.document.title;w.close();return n}),
        localStorage:await can(()=>{localStorage.x="1";return "open"}),
        BroadcastChannel:await can(()=>{new BroadcastChannel("x");return "open, "+origin}),
        "cache of the service worker":await can(async()=>{await caches.open("x");return "open"}),
        cookies:await can(()=>{document.cookie="a=1";return "open"}),
      }}});return result`)
  }
  return { kind, version: lab.version, found }
})
console.log(JSON.stringify(out, null, 1))
site.close()
