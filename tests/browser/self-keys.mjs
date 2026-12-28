// Whose the user's keys are after a real click on Windows, with 0.0.5 and then with the change that is to come, on a site
// where the user turned real clicks on before. The keys and the mouse are Windows' own. Only for a machine that is
// thrown away afterwards: it installs for the user it runs as.
//   BROWSER=program node self-keys.mjs <vivaldi|chrome> <folder with 0.0.5> <folder with the changed files> <plain.exe> <user.exe>
import { spawn, spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import fs from "node:fs"
import http from "node:http"
import os from "node:os"
import path from "node:path"
import { report, sleep, until } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"
import { mcpClient } from "./program.mjs"

if (process.platform !== "win32" || !process.env.CI) throw new Error("this is for a Windows machine that is thrown away afterwards")
const [kind, before, changed, plain, hand] = process.argv.slice(2), { APPDATA, LOCALAPPDATA } = process.env, ID = "omomhmpchihfidiagcfhkfpokglammii", AGENT = "proeve"
const root = path.join(LOCALAPPDATA, "Undertab", "undertab-windows"), program = path.join(root, "undertab.exe"), previous = path.join(root, "previous"), keyFile = path.join(APPDATA, "undertab", `${AGENT}.key`), profile = fs.mkdtempSync(path.join(os.tmpdir(), "clicks-"))
// Whatever hangs, the machine is given back.
setTimeout(() => { console.error(`too long, after: ${last}`); process.exit(1) }, 540_000).unref()
const cases = {}, printed = [], secrets = []
let last = "the start"
const same = (name, got, want) => { const pass = JSON.stringify(got) === JSON.stringify(want); cases[last = name] = { pass, got, ...(!pass && { want }) }; console.error(`${pass ? "ok    " : "WRONG "} ${name}${pass ? "" : `: ${String(JSON.stringify(got)).slice(0, 600)}`}`) }
const version = (folder) => fs.readFileSync(path.join(folder, "VERSION.txt"), "utf8").trim(), OLD = version(before), WAS = /\d+\.\d+\.\d+/.exec(OLD)[0]

/** Starts something and gives what it said, all of which is searched for keys in the end. Nothing here may take long. */
const run = (command, args, { input, env } = {}) => new Promise((ok) => {
  const from = performance.now(), child = spawn(command, args, { env: { ...process.env, ...env } }), end = setTimeout(() => child.kill(), 150_000)
  let out = "", answer = ""
  for (const s of [child.stdout, child.stderr]) s.setEncoding("utf8").on("data", (d) => { out += d; if (s === child.stdout) answer += d })
  child.on("close", (code) => { clearTimeout(end); printed.push(out); ok({ code, out, answer, ms: Math.round(performance.now() - from) }) })
  child.stdin.on("error", () => {}); child.stdin.end(input ?? "")
})
const undertab = (...args) => run(plain, [program, ...args])
const json = async (...args) => { const r = await undertab("--json", "--agent", AGENT, ...args); try { return { ...r, ...JSON.parse(r.answer) } } catch { return r } }
const piece = (n) => Buffer.from(fs.readFileSync(new URL(`../../self/${n}.ps1`, import.meta.url), "utf8"), "utf16le").toString("base64")
/** Pastes a piece in an ordinary window, with the rule for scripts that Windows has from the start. */
const paste = (n) => run(plain, ["powershell.exe", "-NoProfile", "-EncodedCommand", piece(n)], { env: { PSExecutionPolicyPreference: "Restricted", PSModulePath: undefined } })
/** Every file in a folder, with its size and time. */
const listed = (folder, skip = []) => Object.fromEntries(fs.readdirSync(folder, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => path.join(f.parentPath, f.name)).filter((f) => !skip.some((s) => f.startsWith(s))).map((f) => { const s = fs.statSync(f); return [path.relative(folder, f), `${s.size} ${s.mtimeMs}`] }).sort())

/** The same as one short word, for comparing. */
const inside = (folder) => createHash("sha256").update(JSON.stringify(listed(folder))).digest("hex").slice(0, 16)
const mine = () => Object.fromEntries(Object.entries(listed(root, [previous])).filter(([f]) => f.startsWith("program") || f.startsWith("trial")))

/** A made-up shop that says what it notices, and the page the user writes in. */
const heard = [], SHOP = `<title>shop</title><h1>Hello</h1><button id=b style="width:200px;height:60px" onclick="tell(!event.isTrusted?'script':event.detail?'real':'again')">Buy</button> <input id=p type=password style="width:200px;height:40px">
<script>const tell=(w)=>fetch('/heard?'+w);onkeydown=()=>tell('key');p.oninput=()=>tell('secret'+p.value.length)</script>`
let mine_ = ""
const site = http.createServer(async (q, r) => {
  if (q.url.startsWith("/heard")) heard.push(q.url.split("?")[1])
  if (q.url === "/mine") { let t = ""; for await (const d of q) t += d; mine_ = t }
  if (q.url === "/user") mine_ = ""
  r.writeHead(200, { "content-type": "text/html" }).end(q.url === "/user" ? `<title>mine</title><textarea id=t style="position:fixed;inset:0;width:100%;height:100%"></textarea><script>t.oninput=()=>fetch('/mine',{method:'POST',body:t.value})</script>` : SHOP)
})
await new Promise((ok) => site.listen(0, "127.0.0.1", ok))
const url = (p, host = "127.0.0.1") => `http://${host}:${site.address().port}${p}`, SHOPS = ["shop-one.test", "shop-two.test"]

let browser, us, reloaded = []
const lab = { profile, origin: `chrome-extension://${ID}/` }, portFile = path.join(LOCALAPPDATA, "undertab", "port")
const connected = () => until(async () => (await undertab("doctor")).out.includes("ok       extension") || undefined, "the program and the extension to find each other", 30_000)
const start = async () => {
  for (const f of [path.join(profile, "DevToolsActivePort"), portFile]) fs.rmSync(f, { force: true })
  browser = spawn(plain, [process.env.BROWSER, `--user-data-dir=${profile}`, `--load-extension=${path.join(root, "extension")}`, "--do-not-de-elevate", "--no-first-run", "--no-default-browser-check", "--host-resolver-rules=MAP *.test 127.0.0.1", "--disable-background-mode", "--window-size=1200,800", ...DEVTOOLS, url("/user")], { stdio: "ignore" })
  await until(() => fs.existsSync(portFile), "the host", 60_000)
}
const end = async () => {
  spawnSync("powershell.exe", ["-NoProfile", "-Command", `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*${path.basename(profile)}*' -and $_.ProcessId -ne $PID } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`])
  await sleep(2000)
}
/** Runs something on the browser's own page with extensions. */
const onExtensions = async (body) => {
  const port = fs.readFileSync(path.join(profile, "DevToolsActivePort"), "utf8").split("\n")[0], at = (what, method = "GET") => fetch(`http://127.0.0.1:${port}/json/${what}`, { method })
  // Vivaldi may lose a new tab, or put another in its place. Then it is opened again.
  for (let tries = 5; tries; tries--) {
    await at("new?chrome://extensions", "PUT"); await sleep(1500)
    for (const page of (await (await at("list")).json()).filter((t) => t.type === "page" && /^(chrome|vivaldi):\/\/extensions/.test(t.url))) {
      const socket = new WebSocket(page.webSocketDebuggerUrl), there = await new Promise((ok) => { socket.onopen = () => ok(true); socket.onerror = () => ok(false) })
      if (!there) continue
      let ids = 0
      const evaluate = (expression) => new Promise((ok) => { const id = ++ids; socket.addEventListener("message", ({ data }) => { const m = JSON.parse(data); if (m.id === id) ok(m.result?.exceptionDetails?.exception?.description ?? m.result?.result?.value) }); socket.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true } })); setTimeout(() => ok("no answer"), 8000) })
      try { if ((await evaluate("typeof chrome.developerPrivate?.reload")) === "function") return await evaluate(`(async()=>{${body}})()`) } finally { await at(`close/${page.id}`).catch(() => {}); socket.close() }
    }
  }
  throw new Error("the page with extensions cannot be reached")
}
/** As it is for a user who has loaded an extension from a folder. With this off, the browser switches it off at a reload. */
const developerMode = () => onExtensions(`await chrome.developerPrivate.updateProfileConfiguration({inDeveloperMode:true});return (await chrome.developerPrivate.getProfileConfiguration()).inDeveloperMode`)
const state = () => onExtensions(`const i=await chrome.developerPrivate.getExtensionInfo("${ID}");return JSON.stringify({state:i.state,version:i.version,path:i.path,why:i.disableReasons,manifest:i.manifestErrors,runtime:i.runtimeErrors.map(e=>e.message),views:i.views.map(v=>v.url)})`)
/** What the arrow at Undertab on the page with extensions does. */
const pressReload = async () => {
  reloaded.push(await onExtensions(`const e=await chrome.developerPrivate.reload("${ID}",{failQuietly:true});return e?JSON.stringify(e).slice(0,300):"reloaded"`))
  await sleep(2000)
  await us.again()
}
const running = () => us.inHidden("return chrome.runtime.getManifest().version")
const rights = async () => { const a = (await us.tell("status")).agents.find((a) => a.id === AGENT); return a && [a.level, a.finals, a.scope] }
/** One page opened, read and closed, by the agent and with its key. */
const works = async () => {
  const o = await json("open", url("/page")), tab = String(o.value?.tab)
  return [o.ok, (await json("read", tab)).out?.includes("Hello"), (await json("close", tab)).ok, (await json("list")).ok]
}
/** The agent with the program as its MCP server, as it is for the one the user has. */
const server = async () => {
  const child = spawn(program, ["--agent", AGENT, "mcp"], { stdio: ["pipe", "pipe", "pipe"] }), ask = await mcpClient(child)
  return {
    tool: async (name, args = {}) => { const { result, error } = await ask("tools/call", { name, arguments: args }), text = result ? result.content.map((c) => c.text ?? "").join("\n") : JSON.stringify(error); printed.push(text); return { ok: !!result && !result.isError, text } },
    names: async () => (await ask("tools/list", {})).result.tools.map((t) => t.name),
    stop: () => new Promise((ok) => { child.once("close", ok); child.stdin.end() }),
  }
}
const user = (...args) => run(hand, args)
/** The user clicks in their own page and is then the one who has the keyboard. */
const back = async () => {
  await us.inHidden(`const all=await chrome.tabs.query({}),mine=all.find(t=>(t.url||t.pendingUrl||"").endsWith("/user"));for(const t of all)if((t.url||"").includes("welcome.html"))await chrome.tabs.remove(t.id);if(mine)await chrome.tabs.update(mine.id,{active:true,...(mine.title!=="mine"&&{url:${JSON.stringify(url("/user"))}})});else await chrome.tabs.create({url:${JSON.stringify(url("/user"))},active:true})`)
  await until(async () => us.inHidden("const [t]=await chrome.tabs.query({active:true});return t.title==='mine'&&t.status==='complete'"), "the user's page", 10_000)
  await sleep(700); await user("click", "600", "450"); await sleep(400)
}
const WORDS = "secret word"
/** A real click by the agent, and then the user goes on typing. What did each of the two pages get? */
const after = async (selector) => {
  await back()
  const o = await json("open", url("/", SHOPS[0])), tab = String(o.value?.tab), was = mine_.length
  heard.length = 0
  const c = await json("click", tab, "--selector", selector, "--real"); await sleep(500)
  await user("type", WORDS); await user("enter"); await sleep(700)
  const got = { text: mine_.slice(was), answer: c.ok ? "ok" : c.error?.code, sent: c.error?.sent ?? c.sent, message: c.error?.message, user: mine_.length - was, keys: heard.filter((h) => h === "key").length, real: heard.filter((h) => h === "real").length, again: heard.filter((h) => h === "again").length, secret: Math.max(0, ...heard.filter((h) => h.startsWith("secret")).map((h) => Number(h.slice(6)))) }
  await json("close", tab)
  console.error(`SEEN ${kind} ${await running()} ${changed_} ${selector} ${JSON.stringify(got)}`)
  return got
}
let changed_ = "as it was"
/** The way in the guide: the icon, Indstillinger, Rigtige klik. Gives the page with settings, with that part open. */
const openSettings = async () => {
  const panel = await us.page("panel.html#test"); await panel.send("Page.bringToFront")
  await panel.until("document.querySelector('footer a')")
  const link = await panel.press("Indstillinger", "footer"); await sleep(1000)
  // Vivaldi gives the tab another id right after it is made, so it is found again until it answers.
  const page = await until(async () => { const p = await us.find("settings.html"); return p && (await Promise.race([p.run("return document.querySelector('#clicks-now')?.textContent").catch(() => ""), sleep(1500)])) ? p : undefined }, "the settings", 30_000)
  await page.send("Page.bringToFront"); await sleep(500)
  if (!(await page.run("return document.querySelector('#clicks').open"))) await page.tap("#clicks > summary")
  await page.until("document.querySelector('#clicks').open")
  await panel.close().catch(() => {})
  return { ...page, link }
}
const now = (page) => page.run("return [document.querySelector('#clicks > summary').innerText.replace(/\\s+/g,' ').trim(),[...document.querySelectorAll('#clicks-list li')].map(l=>l.innerText.replace(/\\s+/g,' ').trim())]")
const picture = async (page, name) => { await sleep(300); const { data } = await page.send("Page.captureScreenshot", { format: "png" }); fs.mkdirSync("pictures", { recursive: true }); fs.writeFileSync(`pictures/${kind}-${WAS}-${name}.png`, Buffer.from(data, "base64")) }
const looks = async (name) => { const page = await openSettings(), said = await now(page); if (name) await picture(page, name); await page.close(); return said }

let mcp
try {
  fs.cpSync(before, root, { recursive: true })
  same("0.0.5 is put in", (await run(program, ["install", "--browser", kind])).code, 0)
  await start(); us = await ours(lab)
  same("developer mode is on", await developerMode(), true)
  await us.tell("setLanguage", { language: "da" }); await us.tell("setNewAgents", { finals: "OnItsOwn" })
  const first = await us.tell("newAgent", { id: AGENT }); secrets.push(first)
  same("and its key", (await run(program, ["key", AGENT], { input: first })).code, 0)
  await connected(); await sleep(3000)
  await back(); await user("type", "abc"); await sleep(500)
  fs.mkdirSync("pictures", { recursive: true }); await user("picture", path.resolve(`pictures/${kind}-screen.png`))
  console.error(`tabs: ${await us.inHidden("return JSON.stringify((await chrome.tabs.query({})).map(t=>[t.title,t.url,t.active,t.status]))")}`)
  same("the user's keys come to the user's page", mine_, "abc")
  await us.tell("setRealClicks", { site: SHOPS[0], on: true })

  // 0.0.5. Measured in Vivaldi, and as it has to be in Chrome.
  const ALL = [WORDS.length + 1, 0, 0, 0], told = (g) => [g.user, g.keys, g.again, g.secret]
  const was = [await after("#b"), await after("#p")]
  same("0.0.5 clicks for real", was.map((g) => g.answer), ["ok", "ok"])
  if (kind === "chrome") same("in Chrome the keys stay the user's", was.map(told), [ALL, ALL])
  else same("in Vivaldi the keys go to the agent's page", was.map((g) => g.user < WORDS.length && g.keys > 0), [true, true])

  // The change, with what the user turned on still there.
  const put = await run("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(path.resolve(changed), "update.ps1")], { env: { PSModulePath: undefined } }); changed_ = "changed"
  same("the update goes in", [put.code, version(root)], [0, version(changed)])
  await back(); await pressReload(); await sleep(1000)
  // The host that the browser has started is the old one until the browser starts again.
  await end(); await start(); await us.again(); await connected(); await sleep(3000)
  await back(); await user("type", "abc"); await sleep(500)
  console.error(`SEEN the user's field after the first new start: ${JSON.stringify(mine_)}`)
  same("after the update the user's keys come to the user's page", mine_.endsWith("abc"), true)
  // The new program and the new extension, byte for byte what was built.
  const same_ = (f) => fs.readFileSync(path.join(root, f)).equals(fs.readFileSync(path.join(changed, f)))
  same("program and extension are what was built", ["undertab.exe", "extension/tabs.js", "extension/browser.js", "extension/worker.js"].map(same_), [true, true, true, true])
  mcp = await server()
  same("what the user turned on is still there", await us.tell("realClicks"), [SHOPS[0]])
  const settings = await openSettings(), said = await now(settings), form = await settings.run("return document.querySelector('#clicks-form').getClientRects().length>0")
  await settings.run("document.querySelector('#clicks').scrollIntoView()"); await picture(settings, "changed"); await settings.close(); await sleep(500)
  same("the settings say so", [said, form], kind === "vivaldi" ? [["Rigtige klik Bruges ikke i Vivaldi", [`${SHOPS[0]} Slå fra`]], false] : [[`Rigtige klik Slået til for ${SHOPS[0]}`, [`${SHOPS[0]} Slå fra`]], true])
  const refusals = async (name) => {
    const now_ = [await after("#b"), await after("#p")]
    same(`${name}: the keys stay the user's`, now_.map(told), [ALL, ALL])
    same(`${name}: ${kind === "vivaldi" ? "refused, and it says to use handoff" : "it clicks for real"}`, now_.map((g) => [g.answer, g.real, /handoff/.test(g.message ?? "")]), kind === "vivaldi" ? [["not_supported", 0, true], ["not_supported", 0, true]] : [["ok", 1, false], ["ok", 0, false]])
  }
  await refusals("changed")
  const o = await json("open", url("/", SHOPS[0])), tab = o.value?.tab
  heard.length = 0
  const m = await mcp.tool("click", { tab, selector: "#b", real: true }); await sleep(400)
  same("through the server", [m.ok, /^error: not_supported/m.test(m.text) && /handoff/.test(m.text), heard.includes("real")], kind === "vivaldi" ? [false, true, false] : [true, false, true])
  heard.length = 0
  same("an ordinary click works", [(await json("click", String(tab), "--selector", "#b")).ok, (await sleep(400), [...heard])], [true, ["script"]])
  // What it was told to do: the user gets the tab, and it goes on when they are done.
  const handed = mcp.tool("handoff", { tab, message: "Press Buy for me" })
  const at = await until(async () => (await us.tell("status")).handovers?.find((h) => h.tab === tab), "the user to be asked", 15_000).catch(() => null)
  same("the user can be given the tab", !!at, true)
  await us.tell("continue", { tab, since: at?.since })
  console.error(`handoff: ${(await Promise.race([handed, sleep(10_000).then(() => ({ text: "no answer" }))])).text.slice(0, 300)}`)
  await json("close", String(tab))
  await mcp.stop(); await end(); await start(); await us.again(); await connected(); await sleep(3000); mcp = await server()
  await back(); await user("type", "abc"); await sleep(500)
  await refusals("after a new start")
  same("no key was printed", secrets.filter((s) => !s || printed.some((p) => p.includes(s))).length, 0)
  report({ kind, from: OLD, cases })
} catch (e) { console.error(`after: ${last}`); console.error(e); await user("picture", path.resolve(`pictures/${kind}-failed.png`)).catch(() => {}); for (const p of printed.slice(-4)) console.error(secrets.reduce((t, s) => t.replaceAll(s, "[key]"), p)); process.exitCode = 1 } finally { await Promise.race([mcp?.stop(), sleep(3000)]).catch(() => {}); await end(); site.close(); site.closeAllConnections() }
process.exit()
