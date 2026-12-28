// Another version of Undertab in place of the one in use, and back again, as it is done on somebody's Windows computer:
// the browser stays open meanwhile, and the user presses reload. Only for a machine that is thrown away afterwards: it
// installs for the user it runs as.
//   BROWSER=program node update.mjs <vivaldi|chrome> <folder with the version before, linked> <folder from windows-ready.ps1>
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
const [kind, before, ready] = process.argv.slice(2), { APPDATA, LOCALAPPDATA } = process.env, ID = "omomhmpchihfidiagcfhkfpokglammii", AGENT = "helper"
const root = path.join(LOCALAPPDATA, "Undertab", "undertab-windows"), program = path.join(root, "undertab.exe"), previous = path.join(root, "previous"), keyFile = path.join(APPDATA, "undertab", `${AGENT}.key`), profile = fs.mkdtempSync(path.join(os.tmpdir(), "update-"))
// Whatever hangs, the machine is given back.
setTimeout(() => { console.error(`too long, after: ${last}`); process.exit(1) }, 300_000).unref()
const cases = {}, printed = [], secrets = []
let last = "the start"
const same = (name, got, want) => { const pass = JSON.stringify(got) === JSON.stringify(want); cases[last = name] = { pass, got, ...(!pass && { want }) }; console.error(`${pass ? "ok    " : "WRONG "} ${name}${pass ? "" : `: ${String(JSON.stringify(got)).slice(0, 600)}`}`) }
const version = (folder) => fs.readFileSync(path.join(folder, "VERSION.txt"), "utf8").trim(), OLD = version(before), NEW = version(ready)
const number = (text) => /\d+\.\d+\.\d+/.exec(text)[0], WAS = number(OLD), NOW = number(NEW)
// Or nobody could tell which of them runs.
if (WAS === NOW) throw new Error(`both are ${NOW}`)
// 0.0.1 speaks another protocol. Those after 0.0.3 speak the same, so until the reload an old half and a new one work together.
const SAME = !["0.0.1", "0.0.2", "0.0.3"].includes(WAS)

/** Starts something and gives what it said, all of which is searched for keys in the end. Nothing here may take long. */
const run = (command, args, { input, env } = {}) => new Promise((ok) => {
  const from = performance.now(), child = spawn(command, args, { env: { ...process.env, ...env } }), end = setTimeout(() => child.kill(), 60_000)
  let out = "", answer = ""
  for (const s of [child.stdout, child.stderr]) s.setEncoding("utf8").on("data", (d) => { out += d; if (s === child.stdout) answer += d })
  child.on("close", (code) => { clearTimeout(end); printed.push(out); ok({ code, out, answer, ms: Math.round(performance.now() - from) }) })
  child.stdin.on("error", () => {}); child.stdin.end(input ?? "")
})
const undertab = (...args) => run(program, args)
const json = async (...args) => { const r = await undertab("--json", "--agent", AGENT, ...args); try { return { ...r, ...JSON.parse(r.answer) } } catch { return r } }
const update = (from, ...args) => run("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(from, "update.ps1"), ...args])
/** Every file in a folder, with its size and time. */
const listed = (folder, skip = []) => Object.fromEntries(fs.readdirSync(folder, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => path.join(f.parentPath, f.name)).filter((f) => !skip.some((s) => f.startsWith(s))).map((f) => { const s = fs.statSync(f); return [path.relative(folder, f), `${s.size} ${s.mtimeMs}`] }).sort())

/** The same as one short word, for comparing. */
const inside = (folder) => createHash("sha256").update(JSON.stringify(listed(folder))).digest("hex").slice(0, 16)
const mine = () => Object.fromEntries(Object.entries(listed(root, [previous])).filter(([f]) => f.startsWith("program") || f.startsWith("trial")))

const COOKIES = `<div style="position:fixed;bottom:0"><p>We use cookies.</p><button onclick="fetch('/all')">Accept all</button><button onclick="fetch('/necessary');this.parentNode.remove()">Only necessary</button></div>`
const hits = [], site = http.createServer((q, r) => { hits.push(q.url); r.writeHead(200, { "content-type": "text/html" }).end(q.url === "/cookies" ? `<title>cookies</title><h1>Shop</h1>${COOKIES}` : `<title>page</title><h1>Hello</h1><input id=n>`) })
await new Promise((ok) => site.listen(0, "127.0.0.1", ok))
const url = (p) => `http://127.0.0.1:${site.address().port}${p}`

let browser, us, reloaded = []
const lab = { profile, origin: `chrome-extension://${ID}/` }, portFile = path.join(LOCALAPPDATA, "undertab", "port")
const connected = () => until(async () => (await undertab("doctor")).out.includes("ok       extension") || undefined, "the program and the extension to find each other", 30_000)
const start = async () => {
  for (const f of [path.join(profile, "DevToolsActivePort"), portFile]) fs.rmSync(f, { force: true })
  browser = spawn(process.env.BROWSER, [`--user-data-dir=${profile}`, `--load-extension=${path.join(root, "extension")}`, "--do-not-de-elevate", "--no-first-run", "--no-default-browser-check", "--disable-background-mode", "--window-size=1200,800", ...DEVTOOLS, url("/user")], { stdio: "ignore" })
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
/** An agent that has the program running as its MCP server the whole time. Gives what the model reads. */
const server = async () => {
  const child = spawn(program, ["--agent", AGENT, "mcp"], { stdio: ["pipe", "pipe", "pipe"] }), ask = await mcpClient(child)
  return {
    list: async () => { const { result } = await ask("tools/call", { name: "list", arguments: {} }), text = result.content.map((c) => c.text ?? "").join("\n"); printed.push(text); return { ok: !result.isError, text } },
    stop: () => new Promise((ok) => { child.once("close", ok); child.stdin.end() }),
  }
}
/** What an agent gets when the two are not from the same version: soon, and with what to do. */
const apart = async () => { hits.length = 0; const r = await json("open", url("/apart")); if (r.ok) await json("close", String(r.value?.tab)); return { ok: r.ok, code: r.error?.code, soon: r.ms < 10_000, exit: r.code, says: `${r.error?.message} ${r.next ?? r.error?.next ?? ""}`, ms: r.ms } }

try {
  // As it is on the computer: the version before, a key put there by hand, and an agent that never asks.
  fs.cpSync(before, root, { recursive: true })
  same("the version before is installed", (await undertab("install", "--browser", kind === "vivaldi" ? "vivaldi" : "chrome")).code, 0)
  await start(); us = await ours(lab)
  same("developer mode is on", await developerMode(), true)
  await us.tell("setNewAgents", { finals: "OnItsOwn" })
  const first = await us.tell("newAgent", { id: AGENT }); secrets.push(first)
  same("its agent has a key", (await run(program, ["key", AGENT], { input: first })).code, 0)
  await connected()
  same("the version before works", [await running(), ...(await works())], [WAS, true, true, true, true])
  const oldServer = await server()
  same("so does its MCP server", (await oldServer.list()).ok, true)
  const had = await rights(), registry = () => spawnSync("reg.exe", ["query", "HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\undertab.host", "/ve"], { encoding: "utf8" }).stdout, beforeRegistry = registry(), files = inside(root), beside = JSON.stringify(mine())

  const refused = async () => { const r = await update(broken); return [r.code, /is not as it was made|does not belong there/.test(r.out)] }
  // Looking changes nothing, and neither does a package that is not whole.
  same("-Check changes nothing", [(await update(ready, "-Check")).code, inside(root)], [0, files])
  const broken = path.join(profile, "broken"); fs.cpSync(ready, broken, { recursive: true }); fs.appendFileSync(path.join(broken, "extension", "worker.js"), "\n")
  same("a package with a changed file is refused", [await refused(), inside(root)], [[2, true], files])
  fs.cpSync(ready, broken, { recursive: true }); fs.writeFileSync(path.join(broken, "extension", "more.js"), "")
  same("and one with a file too many", [await refused(), inside(root)], [[2, true], files])
  // Whole by its own list, but a program that cannot start.
  fs.rmSync(broken, { recursive: true }); fs.cpSync(ready, broken, { recursive: true }); fs.writeFileSync(path.join(broken, "undertab.exe"), "no program")
  const sums = path.join(broken, "FILES.txt"); fs.writeFileSync(sums, fs.readFileSync(sums, "utf8").replace(/^\w{64}(?=  \.\/undertab\.exe$)/m, createHash("sha256").update("no program").digest("hex")))
  const dead = await update(broken)
  same("a program that cannot start here does not go in", [dead.code, /does not start on this computer/.test(dead.out), inside(root)], [1, true, files])
  same("there is nothing to go back to yet", [(await update(ready, "-Back")).code, inside(root)], [2, files])
  // Something holds a file in the extension: half an update would be worse than none.
  const hold = spawn("powershell.exe", ["-NoProfile", "-Command", `$f=[IO.File]::Open('${path.join(root, "extension", "worker.js")}','Open','Read','Read');'held';[Console]::In.ReadLine()`])
  await new Promise((ok) => hold.stdout.once("data", ok))
  const stuck = await update(ready); hold.stdin.end("\n"); await new Promise((ok) => hold.once("close", ok))
  same("an update that cannot be finished is undone", [stuck.code, /FAILED, and all is as it was: (?!the new program)/.test(stuck.out), inside(root)], [1, true, files])

  // One more version, whole by its own list.
  const third = path.join(profile, "third"), about = `${NEW} third\n`; fs.cpSync(ready, third, { recursive: true }); fs.writeFileSync(path.join(third, "VERSION.txt"), about)
  const names = path.join(third, "FILES.txt"); fs.writeFileSync(names, fs.readFileSync(names, "utf8").replace(/^\w{64}(?=  \.\/VERSION\.txt$)/m, createHash("sha256").update(about).digest("hex")))

  // The update, with the browser open.
  const put = await update(ready)
  same("the update goes in while the browser is open", [put.code, version(root), version(previous)], [0, NEW, OLD])
  same("the registry is as it was", registry(), beforeRegistry)
  same("everything else in the folder is as it was", JSON.stringify(mine()) === beside, true)
  const mixed = await apart()
  if (SAME) same("the old extension works with the new program until the reload", [mixed.ok, mixed.soon, hits.includes("/apart"), await running()], [true, true, true, WAS])
  else same("the old extension with the new program: told at once, with what to do", [mixed.ok, mixed.code, mixed.soon, mixed.exit, /Press the arrow for reload/.test(mixed.says), hits.includes("/apart")], [false, "unsupported_version", true, 4, true, false])
  if (!SAME) same("`doctor` says it too", /MISSING {2}extension: .*Press the arrow for reload/.test((await undertab("doctor")).out), true)
  const early = await update(third)
  same("a second update has to wait for the reload", [early.code, /still runs/.test(early.out), version(root), version(previous)], [2, true, NEW, OLD])
  await pressReload(); await connected()
  same("after the reload the new version works with the same key", [await running(), ...(await works())], [NOW, true, true, true, true])
  same("the agent may do what it could", await rights(), had)
  const stale = await oldServer.list()
  if (SAME) same("an MCP server that still runs works on", stale.ok, true)
  else same("an MCP server that still runs says that it is not from the same version", [stale.ok, /unsupported_version/.test(stale.text)], [false, true])
  const waits = await update(third)
  same("and the next update waits for it", [waits.code, /still runs.*MCP server/.test(waits.out)], [2, true])
  await oldServer.stop()
  const newServer = await server()
  same("started again it works", (await newServer.list()).ok, true)
  const c = await json("open", url("/cookies")); await json("close", String(c.value?.tab))
  same("a box about cookies is answered", [c.value?.cookies, hits.includes("/necessary"), hits.includes("/all")], ["necessary", true, false])

  // Another key: the old file is put away, the agent calls, and the user presses once.
  fs.renameSync(keyFile, `${keyFile}.old`)
  const call = json("list"), knock = await until(async () => (await us.tell("status")).knocks.find((k) => k.agent === AGENT), "the question")
  const panel = await us.page("panel.html#test"); await panel.send("Page.bringToFront")
  await panel.until("document.querySelector('.knock .allow:not(:disabled)')")
  same("one question, which says that the name is known", [knock.known, await panel.run("return document.querySelectorAll('.knock .allow').length")], [true, 1])
  await sleep(300); await panel.tap(".knock .allow")
  same("one press, and the call goes on", (await call).ok, true)
  const second = fs.readFileSync(keyFile, "utf8").trim(); secrets.push(second)
  same("the key is another one", second !== first && second.length === 43, true)
  same("the old key opens nothing", (await run(program, ["--json", "--agent", AGENT, "--key-file", `${keyFile}.old`, "list"])).out.includes("not_signed_in"), true)
  same("the agent still may do what it could", [await rights(), ...(await works())], [had, true, true, true, true])
  fs.rmSync(`${keyFile}.old`)

  // Back, and forward again.
  const back = await update(root, "-Back")
  same("back to the version before, with the browser open", [back.code, version(root), version(previous)], [0, OLD, NEW])
  const other = await apart()
  if (SAME) same("the new extension works with the old program until the reload", [other.ok, other.soon, hits.includes("/apart"), await running()], [true, true, true, NOW])
  else same("the new extension with the old program: told at once", [other.ok, other.code, other.soon, hits.includes("/apart")], [false, "unsupported_version", true, false])
  await pressReload(); await connected()
  same("the version before works again, with the new key", [await running(), await rights(), ...(await works())], [WAS, had, true, true, true, true])
  const late = await newServer.list()
  if (SAME) same("the newer MCP server works on", late.ok, true)
  else same("the newer MCP server says what to do", [late.ok, /unsupported_version/.test(late.text), /MCP server, start the agent again/.test(late.text)], [false, true, true])
  await newServer.stop()
  const again = await update(previous, "-Back")
  same("and forward again", [again.code, version(root), version(previous)], [0, NEW, OLD])
  await end(); await start(); await us.again(); await connected()
  same("a browser that starts again needs no reload", [await running(), ...(await works())], [NOW, true, true, true, true])

  await end()
  same("the installation can be taken away", [(await undertab("uninstall")).code, registry()], [0, ""])
  same("no key was printed", secrets.filter((s) => !s || printed.some((p) => p.includes(s))).length, 0)
  report({ kind, before: OLD, now: NEW, reloaded, told: { newProgram: mixed, oldProgram: other }, output: { update: put.out.split(/\r?\n/), back: back.out.split(/\r?\n/) }, cases })
} catch (e) { console.error(`after: ${last}`); console.error(e); console.error(reloaded, await Promise.race([state().catch((x) => x.message), sleep(20_000)])); for (const p of printed.slice(-3)) console.error(secrets.reduce((t, s) => t.replaceAll(s, "[key]"), p)); process.exitCode = 1 } finally { await end(); site.close(); site.closeAllConnections() }
process.exit()

