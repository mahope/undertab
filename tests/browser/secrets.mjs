// A day's work with secrets of every kind, and then a search for them wherever something is kept or said: every answer,
// the history and its export, chrome.storage, IndexedDB, the console, and the browser's own files on the disk.
// node secrets.mjs <vivaldi|chrome>
import fs from "node:fs"
import path from "node:path"
import { report, sleep, suite, until, withLab } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"
import { file, serve } from "./own-site.mjs"

const [kind] = process.argv.slice(2)
// All made up. `typed` are the user's, and the rest are the agent's own.
const SECRET = { password: "pw-Zebra-7731", code: "904417", shadow: "pw-Shadow-5520", saved: "pw-Saved-4418", fill: "fill-Mango-6402", hidden: "fill-Quartz-1187", script: "script-Falcon-3356", handoff: "note-Willow-2274", content: "file-Copper-8845" }
const site = await serve({
  // The fields come after the agent has seen the page: a look marks them too, and here the handover must.
  "/login": () => `<title>login</title><div id=f></div> <div id=h></div><button id=show>Show</button><p id=o></p>
<script>const s=h.attachShadow({mode:"open"});window.fields=()=>{f.innerHTML="<input id=pw type=password> <input id=otp autocomplete=one-time-code>";s.innerHTML="<input id=in type=password><input type=password value=${SECRET.saved}>"};show.onclick=()=>{for(const e of [pw,...s.querySelectorAll("input")])e.type="text";o.textContent="shown"}</script>`,
  "/advert": (u) => `<title>advert</title><input id=a1><button id=show onclick="a1.type='text'">Show</button><iframe id=ad src="http://other.test:${u.port}/ad"></iframe>`,
  "/ad": () => `<title>ad</title>ad<script>onmessage=(e)=>{const end=Date.now()+e.data;while(Date.now()<end);parent.postMessage("free","*")}</script>`,
  "/form": () => `<title>form</title><input id=f> <input id=p type=password> <input id=u type=file> <a id=d href=/file>File</a>`, "/file": () => file("a.txt"),
})

const out = await withLab(kind, { args: DEVTOOLS }, async (lab) => {
  const { x } = lab, a = await lab.agent(), us = await ours(lab), { cases, user } = await suite(lab, a), answers = {}
  const same = (name, got, want) => { cases[name] = { pass: JSON.stringify(got) === JSON.stringify(want), got, want } }
  const ask = async (name, request) => (answers[name] = await a.ask(request))
  await us.tell("setAgent", { agent: { id: a.id, level: "ReadWrite", finals: "OnItsOwn", scope: "Everywhere", script: [{ site: "shop.test", until: "Forever" }], until: "Forever" } })
  // What the worker and our windows write on their consoles, from here on.
  const said = await us.listen()

  const { tab } = await a.must({ do: "open", url: site.at("shop.test", "/form") })
  await ask("fill", { do: "fill", tab, selector: "#f", text: SECRET.fill })
  await ask("fill of a password", { do: "fill", tab, selector: "#p", text: SECRET.hidden })
  await ask("fill that fails", { do: "fill", tab, selector: "#none", text: SECRET.fill })
  await ask("fill with a field too many", { do: "fill", tab, selector: "#f", text: SECRET.fill, extra: SECRET.fill })
  await ask("upload", { do: "upload", tab, selector: "#u", files: [{ name: "a.txt", mime: "text/plain", data: Buffer.from(SECRET.content).toString("base64") }] })
  await ask("upload that fails", { do: "upload", tab, selector: "#f", files: [{ name: "a.txt", mime: "text/plain", data: Buffer.from(SECRET.content).toString("base64") }] })
  await ask("download", { do: "download", tab, selector: "#d" })
  await ask("script", { do: "script", tab, code: `/* ${SECRET.script} */ 1` })
  await ask("script without the right", { do: "script", tab: (await a.must({ do: "open", url: site.at("other.test", "/form") })).tab, code: `"${SECRET.script}"` })
  const held = await a.must({ do: "open", url: site.at("shop.test", "/form") })
  await a.must({ do: "fill", tab: held.tab, selector: "#p", text: SECRET.hidden })
  await ask("read", { do: "read", tab: held.tab })
  same("a password is never told", [answers.read.outline.includes("(hidden)"), answers.read.outline.includes(SECRET.hidden)], [true, false])

  // A frame from another site hangs while the user has the tab. The page's own password is known as one all the same.
  const { tab: beside } = await a.must({ do: "open", url: site.at("shop.test", "/advert") })
  const inBeside = (code) => us.inHidden(`return (await chrome.scripting.executeScript({target:{tabId:${beside}},world:"MAIN",func:()=>{${code}}}))[0].result`)
  await inBeside("addEventListener('message',(e)=>{if(e.data==='free')window.free=true});ad.contentWindow.postMessage(6000,'*');a1.type='password'")
  await sleep(300)
  const lent = a.ask({ do: "handoff", tab: beside, message: "Log in" }), { since: then } = await until(async () => (await us.tell("status")).handovers.find((h) => h.tab === beside), "the handover beside a frame that hangs")
  const hangs = await inBeside(`a1.value="${SECRET.password}";show.click();return a1.type==="text"&&!window.free`)
  await us.tell("continue", { tab: beside, since: then })
  await lent
  await until(() => inBeside("return !!window.free"), "the frame to let go")
  await ask("read beside a frame that hung", { do: "read", tab: beside })
  const seen = answers["read beside a frame that hung"].outline ?? ""
  same("a password is known also when a frame beside it hangs", [hangs, seen.includes("(hidden)"), seen.includes(SECRET.password)], [true, true, false])
  const untouched = await user() // From here the user goes to the page.

  for (const { tab: t } of (await a.must({ do: "list" })).tabs) await a.ask({ do: "close", tab: t })
  const { tab: login } = await a.must({ do: "open", url: site.at("shop.test", "/login") })
  await us.inHidden(`await chrome.scripting.executeScript({target:{tabId:${login}},world:"MAIN",func:()=>window.fields()})`)
  const back = a.ask({ do: "handoff", tab: login, message: `Please log in, ${SECRET.handoff}` })
  const { since } = await until(async () => (await us.tell("status")).handovers[0], "the handover")
  await us.tell("visit", { tab: login })
  await sleep(700)
  for (const text of [SECRET.password, SECRET.code, SECRET.shadow]) { x("key", "Tab"); x("type", "--delay", "20", text) }
  await sleep(500)
  const there = () => us.inHidden(`const [r]=await chrome.scripting.executeScript({target:{tabId:${login}},world:"MAIN",func:()=>[pw.value,otp.value,h.shadowRoot.querySelector("input").value]});return r.result`)
  same("the user has typed it", await there(), [SECRET.password, SECRET.code, SECRET.shadow])
  await ask("read while the user has it", { do: "read", tab: login })
  // The user has a look at what they typed, and gives the tab back like that. No look of the agent's comes in between.
  await us.inHidden(`await chrome.scripting.executeScript({target:{tabId:${login}},world:"MAIN",func:()=>show.click()})`)
  await us.tell("continue", { tab: login, since })
  answers.handoff = await back
  await ask("click", { do: "click", tab: login, selector: "#show" })
  await ask("read after Continue", { do: "read", tab: login })
  await ask("read of the field", { do: "read", tab: login, selector: "#pw" })
  same("the page shows it by then, or this proves nothing", answers["read after Continue"].outline.includes("shown"), true)

  // Where it could have been left. First that the search finds what is there.
  const kept = await us.inHidden(`const out={};for(const area of ["local","session","sync"])out["chrome.storage."+area]=JSON.stringify(await chrome.storage[area].get(null));
    for(const {name} of await indexedDB.databases()){const db=await new Promise((ok,no)=>{const r=indexedDB.open(name);r.onsuccess=()=>ok(r.result);r.onerror=no});for(const store of db.objectStoreNames){const s=db.transaction(store).objectStore(store),all=await Promise.all([s.getAll(),s.getAllKeys()].map(r=>new Promise(ok=>{r.onsuccess=()=>ok(r.result)})));out["IndexedDB "+name+"."+store]=JSON.stringify(all)}db.close()}return out`)
  const history = await us.tell("history", { limit: 10_000 }), settings = await us.page("settings.html")
  await settings.until("document.body.innerText.length>200")
  const plain = `textbox = "${SECRET.fill}"`, told = Object.values(answers).flatMap((v) => [v.now, v.outline]).filter((t) => t?.includes(plain)).length
  same("the text in a plain field is told as the value of that field", told > 0, true)
  const places = { answers: JSON.stringify([answers, a.notes]).replaceAll(JSON.stringify(plain).slice(1, -1), ""), history: JSON.stringify(history), "the settings page": await settings.run("return document.documentElement.outerHTML"), console: JSON.stringify(said()), ...kept }
  same("the search looks where things are", [places.history.includes('"fill"'), places.answers.includes("a.txt"), kept["chrome.storage.local"].length > 100, Object.keys(kept).filter((k) => k.startsWith("IndexedDB")).length >= 2, ["heard /bench.js", "heard /panel.html"].every((w) => places.console.includes(w))], [true, true, true, true, true])
  same("the history has the lengths", [["fill", SECRET.fill.length], ["script", `/* ${SECRET.script} */ 1`.length], ["handoff", `Please log in, ${SECRET.handoff}`.length]].map(([action, n]) => history.some((e) => e.action === action && e.length === n)), [true, true, true])
  // The agent's text comes back in what it is told of a plain field, and the user is shown its message. Nothing else may have any.
  const wanted = { ...SECRET, "the agent's key": a.secret, "a signature": undefined }
  for (const [where, text] of Object.entries(places)) same(`${where}: none of them`, Object.entries(wanted).filter(([, s]) => s && [s, Buffer.from(s).toString("base64").replace(/=+$/, "")].some((f) => text.includes(f))).map(([n]) => n), [])

  // On the disk as well: what the browser keeps for the extension, and the host's own folder. The message of a handover is
  // kept while the user has the tab, so that it is there after a restart, and the browser takes its time to clear the file.
  delete wanted.handoff
  await lab.quit()
  const found = [], look = (dir) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const at = path.join(dir, e.name); if (e.isDirectory()) look(at); else if (e.isFile()) { files++; const data = fs.readFileSync(at); for (const [n, s] of Object.entries(wanted)) if (s && [Buffer.from(s), Buffer.from(s, "utf16le")].some((f) => data.includes(f))) found.push(`${n} in ${path.relative(lab.profile, at)}`) } } }
  let files = 0
  const id = new URL(lab.origin).host
  for (const dir of fs.readdirSync(`${lab.profile}/Default`, { recursive: true, withFileTypes: true }).filter((e) => e.isDirectory() && e.name.includes(id)).map((e) => path.join(e.parentPath, e.name))) look(dir)
  for (const dir of [path.join(lab.env.HOME, ".local/state"), path.dirname(lab.portFile)]) if (fs.existsSync(dir)) for (const e of fs.readdirSync(dir, { withFileTypes: true })) if (e.isFile()) { files++; const text = fs.readFileSync(path.join(dir, e.name), "utf8"); for (const [n, s] of Object.entries(wanted)) if (s && text.includes(s)) found.push(`${n} in ${e.name}`) }
  same("nor is any in the files that the browser keeps for the extension", [files > 3, found], [true, []])
  return { browser: lab.version, searched: Object.fromEntries(Object.entries(places).map(([k, v]) => [k, v.length])), files, user: untouched, cases }
})
report(out)
site.close()
