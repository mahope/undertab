// Real clicks are turned off for every site before Undertab is updated, as the guide says, and have to stay off after it:
// the browser stays open meanwhile, the user presses reload, and the browser and the agent's program start again. Only for a machine that is thrown away afterwards: it
// installs for the user it runs as.
//   BROWSER=program node self-clicks.mjs <vivaldi|chrome> <folder with the version before, linked> <folder from windows-ready.ps1>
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
const [kind, before, zip, plain] = process.argv.slice(2), { APPDATA, LOCALAPPDATA } = process.env, ID = "omomhmpchihfidiagcfhkfpokglammii", AGENT = "proeve"
const root = path.join(LOCALAPPDATA, "Undertab", "undertab-windows"), program = path.join(root, "undertab.exe"), previous = path.join(root, "previous"), keyFile = path.join(APPDATA, "undertab", `${AGENT}.key`), profile = fs.mkdtempSync(path.join(os.tmpdir(), "clicks-"))
// Whatever hangs, the machine is given back.
setTimeout(() => { console.error(`too long, after: ${last}`); process.exit(1) }, 540_000).unref()
const cases = {}, printed = [], secrets = []
let last = "the start"
const same = (name, got, want) => { const pass = JSON.stringify(got) === JSON.stringify(want); cases[last = name] = { pass, got, ...(!pass && { want }) }; console.error(`${pass ? "ok    " : "WRONG "} ${name}${pass ? "" : `: ${String(JSON.stringify(got)).slice(0, 600)}`}`) }
const version = (folder) => fs.readFileSync(path.join(folder, "VERSION.txt"), "utf8").trim(), OLD = version(before), NEW = "undertab 0.0.5, eb2fa97", WAS = /\d+\.\d+\.\d+/.exec(OLD)[0]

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

/** Made-up shops. Each says how its button was pressed: by the browser's own input, or by a script. */
const presses = [], site = http.createServer((q, r) => { if (q.url.startsWith("/pressed")) presses.push(`${q.headers.host.split(":")[0]} ${q.url.split("?")[1]}`); r.writeHead(200, { "content-type": "text/html" }).end(`<title>shop</title><h1>Hello</h1><button id=b style="width:200px;height:60px" onclick="fetch('/pressed?'+(event.isTrusted?'real':'script'))">Put in the basket</button>`) })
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
/** What a click with the browser's own input gives on a shop, and what the page itself saw of it. */
const click = async (host, real = true) => {
  const o = await json("open", url("/", host)), tab = String(o.value?.tab), before = presses.length
  const c = await json("click", tab, "--selector", "#b", ...(real ? ["--real"] : [])); await sleep(400)
  await json("close", tab)
  return [c.ok ? "ok" : c.error?.code, presses.slice(before)]
}
const byServer = async (host) => {
  const o = await json("open", url("/", host)), before = presses.length
  const c = await mcp.tool("click", { tab: o.value?.tab, selector: "#b", real: true }); await sleep(400)
  await json("close", String(o.value?.tab))
  return [c.ok ? "ok" : /real_click_off/.exec(c.text)?.[0] ?? c.text.slice(0, 200), presses.slice(before)]
}
const REAL = (host) => ["ok", [`${host} real`]], OFF = ["real_click_off", []]
const each = async (does) => { const all = []; for (const s of SHOPS) all.push(await does(s)); return all }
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
const turnOn = async (page, host) => {
  await page.run(`const i=document.querySelector("#clicks-site");i.value=${JSON.stringify(host)};i.focus()`)
  await page.tap("#clicks-form button"); await page.until(`[...document.querySelectorAll("#clicks-list strong")].some(s=>s.textContent===${JSON.stringify(host)})`)
}
/** Presses "Slå fra" at the first site until there are none left. */
const turnOff = async (page) => {
  const count = () => page.run("return document.querySelectorAll('#clicks-list li').length")
  let times = 0
  for (let left; times < 9 && (left = await count()); times++) { await page.tap("#clicks-list li button"); await page.until(`document.querySelectorAll("#clicks-list li").length<${left}`) }
  return times
}
const looks = async (name) => { const page = await openSettings(), said = await now(page); if (name) await picture(page, name); await page.close(); return said }
const NONE = ["Rigtige klik Slået fra alle steder", []]

const downloads = path.join(os.homedir(), "Downloads"), there = path.join(downloads, "undertab-windows-ready.zip"), oldFile = `${keyFile}.old`, kept = path.join(profile, "old-key")
/** As the browser leaves a file from the net. */
const download = () => { fs.mkdirSync(downloads, { recursive: true }); fs.copyFileSync(zip, there); fs.writeFileSync(`${there}:Zone.Identifier`, "[ZoneTransfer]\r\nZoneId=3\r\n") }

let mcp
try {
  fs.cpSync(before, root, { recursive: true })
  same("an administrator put the version before in", (await run(program, ["install", "--browser", kind])).code, 0)
  await start(); us = await ours(lab)
  same("developer mode is on", await developerMode(), true)
  await us.tell("setLanguage", { language: "da" }); await us.tell("setNewAgents", { finals: "OnItsOwn" })
  const first = await us.tell("newAgent", { id: AGENT }); secrets.push(first)
  same("and its key", (await run(program, ["key", AGENT], { input: first })).code, 0)
  await connected(); mcp = await server()
  same("off from the start", [await running(), await looks(), await each(click)], [WAS, NONE, [OFF, OFF]])

  let page = await openSettings()
  same("the way there", page.link, true)
  for (const s of SHOPS) await turnOn(page, s)
  same("one list with every site", await now(page), [`Rigtige klik Slået til for ${SHOPS.join(" og ")}`, SHOPS.map((s) => `${s} Slå fra`)])
  await picture(page, "before-on")
  same("on: both ways click for real", [await each(click), await each(byServer)], [SHOPS.map(REAL), SHOPS.map(REAL)])
  // What the guide says, before the update.
  same("every one turned off", [await turnOff(page), await now(page)], [2, NONE])
  await picture(page, "before-off"); await page.close()
  same("off in the version before", [await each(click), await each(byServer)], [[OFF, OFF], [OFF, OFF]])

  download()
  const put = await paste(1)
  same("the new version is put in", [/RDIG: Undertab 0\.0\.5/.test(put.out), version(root)], [true, NEW])
  await pressReload(); await connected()
  await mcp.stop(); mcp = await server()
  same("still off after the update", [await running(), await looks("after"), await each(click), await each(byServer)], ["0.0.5", NONE, [OFF, OFF], [OFF, OFF]])
  await mcp.stop(); await end(); await start(); await us.again(); await connected(); mcp = await server()
  same("still off after the browser and the agent have started again", [await running(), await looks(), await each(click), await each(byServer)], ["0.0.5", NONE, [OFF, OFF], [OFF, OFF]])
  same("ordinary clicks work as before", await each((s) => click(s, false)), SHOPS.map((s) => ["ok", [`${s} script`]]))

  // What the agent can try by itself.
  const own = await json("open", `${lab.origin}settings.html`), names = await mcp.names(), help = (await undertab("--help")).out
  console.error(`the agent at the settings: ${JSON.stringify(own.error ?? own.value)}; tools: ${names.join(" ")}`)
  same("the agent cannot open the settings", own.ok, false)
  same("nor through its server", (await mcp.tool("open", { url: `${lab.origin}settings.html` })).ok, false)
  same("and has nothing that changes them", [names.filter((n) => /setting|real|allow|turn/i.test(n)), /setting/i.test(help)], [[], false])
  same("still off after that", [await looks(), await each(click)], [NONE, [OFF, OFF]])

  // The refusals come from the setting: with one turned on in the new version, that one clicks and the other does not.
  page = await openSettings(); await turnOn(page, SHOPS[0]); await page.close()
  same("one on in 0.0.5", await each(click), [REAL(SHOPS[0]), OFF])
  page = await openSettings(); same("and off again in 0.0.5", [await turnOff(page), await now(page)], [1, NONE]); await page.close()
  await mcp.stop(); await end(); await start(); await us.again(); await connected(); mcp = await server()
  same("off after one more start", [await looks(), await each(click), await each(byServer)], [NONE, [OFF, OFF], [OFF, OFF]])
  same("no key was printed", secrets.filter((s) => !s || printed.some((p) => p.includes(s))).length, 0)
  report({ kind, from: OLD, cases })
} catch (e) { console.error(`after: ${last}`); console.error(e); for (const p of printed.slice(-4)) console.error(secrets.reduce((t, s) => t.replaceAll(s, "[key]"), p)); process.exitCode = 1 } finally { await Promise.race([mcp?.stop(), sleep(3000)]).catch(() => {}); await end(); site.close(); site.closeAllConnections() }
process.exit()
