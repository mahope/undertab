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
const [kind, before, zip, plain] = process.argv.slice(2), { APPDATA, LOCALAPPDATA } = process.env, ID = "omomhmpchihfidiagcfhkfpokglammii", AGENT = "proeve"
const root = path.join(LOCALAPPDATA, "Undertab", "undertab-windows"), program = path.join(root, "undertab.exe"), previous = path.join(root, "previous"), keyFile = path.join(APPDATA, "undertab", `${AGENT}.key`), profile = fs.mkdtempSync(path.join(os.tmpdir(), "update-"))
// Whatever hangs, the machine is given back.
setTimeout(() => { console.error(`too long, after: ${last}`); process.exit(1) }, 540_000).unref()
const cases = {}, printed = [], secrets = []
let last = "the start"
const same = (name, got, want) => { const pass = JSON.stringify(got) === JSON.stringify(want); cases[last = name] = { pass, got, ...(!pass && { want }) }; console.error(`${pass ? "ok    " : "WRONG "} ${name}${pass ? "" : `: ${String(JSON.stringify(got)).slice(0, 600)}`}`) }
const version = (folder) => fs.readFileSync(path.join(folder, "VERSION.txt"), "utf8").trim(), OLD = version(before), NEW = "undertab 0.0.6, e8fb8db", WAS = /\d+\.\d+\.\d+/.exec(OLD)[0]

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

const COOKIES = `<div style="position:fixed;bottom:0"><p>We use cookies.</p><button onclick="fetch('/all')">Accept all</button><button onclick="fetch('/necessary');this.parentNode.remove()">Only necessary</button></div>`
const hits = [], site = http.createServer((q, r) => { hits.push(q.url); r.writeHead(200, { "content-type": "text/html" }).end(q.url === "/cookies" ? `<title>cookies</title><h1>Shop</h1>${COOKIES}` : q.url === "/final" ? `<title>final</title><h1>Orders</h1><button id=del onclick="fetch('/deleted')">Delete order</button>` : `<title>page</title><h1>Hello</h1><input id=n>`) })
await new Promise((ok) => site.listen(0, "127.0.0.1", ok))
const url = (p) => `http://127.0.0.1:${site.address().port}${p}`

let browser, us, reloaded = []
const lab = { profile, origin: `chrome-extension://${ID}/` }, portFile = path.join(LOCALAPPDATA, "undertab", "port")
const connected = () => until(async () => (await undertab("doctor")).out.includes("ok       extension") || undefined, "the program and the extension to find each other", 30_000)
const start = async () => {
  for (const f of [path.join(profile, "DevToolsActivePort"), portFile]) fs.rmSync(f, { force: true })
  browser = spawn(plain, [process.env.BROWSER, `--user-data-dir=${profile}`, `--load-extension=${path.join(root, "extension")}`, "--do-not-de-elevate", "--no-first-run", "--no-default-browser-check", "--disable-background-mode", "--window-size=1200,800", ...DEVTOOLS, url("/user")], { stdio: "ignore" })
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
const apart = async () => { const r = await json("open", url("/apart")); return { ok: r.ok, code: r.error?.code, soon: r.ms < 10_000, exit: r.code, says: `${r.error?.message} ${r.next ?? r.error?.next ?? ""}`, ms: r.ms } }

const downloads = path.join(os.homedir(), "Downloads"), there = path.join(downloads, "undertab-windows-ready.zip"), oldFile = `${keyFile}.old`, kept = path.join(profile, "old-key")
/** As the browser leaves a file from the net. */
const download = () => { fs.mkdirSync(downloads, { recursive: true }); fs.copyFileSync(zip, there); fs.writeFileSync(`${there}:Zone.Identifier`, "[ZoneTransfer]\r\nZoneId=3\r\n") }
const keys = () => [fs.existsSync(keyFile), fs.existsSync(oldFile)]
const oldKey = async () => (await undertab("--json", "--agent", AGENT, "--key-file", kept, "list")).out.includes("not_signed_in")
/** Answers the question as the user does. */
const answer = async (button) => {
  await until(async () => (await us.tell("status")).knocks.find((k) => k.agent === AGENT), "the question", 60_000)
  const panel = await us.page("panel.html#test"); await panel.send("Page.bringToFront")
  await panel.until("document.querySelector(\x27.knock .allow:not(:disabled)\x27)")
  const says = await panel.run("return [...document.querySelectorAll(\x27.knock button\x27)].map(b=>b.textContent)")
  await sleep(300); await panel.tap(button); await sleep(500); await panel.close()
  return says
}
const temp = () => fs.readdirSync(os.tmpdir()).filter((f) => /^undertab-[0-9a-f]{32}$/.test(f))
const goBack = (from) => run(plain, ["powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(from, "update.ps1"), "-Back"])

try {
  const who = (await run(plain, ["whoami.exe", "/groups"])).out, admin = who.split(/\r?\n/).find((l) => l.includes("S-1-5-32-544")) ?? ""
  same("the window has no rights of an administrator", [/deny only/i.test(admin), who.includes("S-1-16-8192"), (await run("whoami.exe", ["/groups"])).out.includes("S-1-16-12288")], [true, true, true])
  // The old installation, put in by an administrator: the files, the registry and the key.
  fs.cpSync(before, root, { recursive: true })
  same("an administrator put the version before in", (await run(program, ["install", "--browser", kind])).code, 0)
  await start(); us = await ours(lab)
  same("developer mode is on", await developerMode(), true)
  await us.tell("setNewAgents", { finals: "OnItsOwn" })
  const first = await us.tell("newAgent", { id: AGENT }); secrets.push(first); fs.writeFileSync(kept, first)
  same("and its key", (await run(program, ["key", AGENT], { input: first })).code, 0)
  await connected()
  same("the version before works", [await running(), ...(await works())], [WAS, true, true, true, true])
  const had = await rights(), files = inside(root)

  // What can go wrong with the first piece.
  const none = await paste(1)
  same("1 without the package", [/STOP: Pakken/.test(none.out), inside(root), temp()], [true, files, []])
  fs.writeFileSync(there, fs.readFileSync(zip).subarray(0, 900_000))
  const half = await paste(1)
  same("1 with half a package", [/STOP: Pakken kunne ikke bruges/.test(half.out) && !/module/.test(half.out), inside(root), temp()], [true, files, []])
  const other = path.join(profile, "other"); fs.mkdirSync(other)
  spawnSync("pwsh.exe", ["-NoProfile", "-Command", `Expand-Archive -LiteralPath \x27${zip}\x27 -DestinationPath \x27${other}\x27; Add-Content -LiteralPath \x27${other}\\FILES.txt\x27 x; Remove-Item -LiteralPath \x27${there}\x27; Compress-Archive -Path \x27${other}\\*\x27 -DestinationPath \x27${there}\x27`])
  const changed = await paste(1)
  same("1 with another package", [/STOP: FILES\.txt/.test(changed.out), inside(root), temp()], [true, files, []])
  const early = await paste(2)
  same("2 before 1", [/STOP: Version 0\.0\.6/.test(early.out), keys()], [true, [true, false]])

  download()
  const put = await paste(1)
  same("1 puts the new version in", [/RDIG: Undertab 0\.0\.6/.test(put.out), /STOP/.test(put.out), version(root), version(previous), temp()], [true, false, NEW, OLD, []])
  const soon = await paste(2)
  // 0.0.4 speaks the same protocol, so the old extension takes the call and asks. Nobody answers, and the key is put back.
  same("2 before the arrow", [(WAS !== "0.0.1" ? /STOP: N.{1,2}glen blev ikke skiftet/ : /STOP: Udvidelsen/).test(soon.out), keys()], [true, [true, false]])
  if (WAS !== "0.0.1") same("the old extension runs until the arrow is pressed", await running(), WAS)
  await pressReload(); await connected()
  const more = await paste(1)
  same("1 once more", [/0\.0\.6 er allerede/.test(more.out), version(previous)], [true, OLD])
  same("the new version works with the same rights", [await running(), await rights(), ...(await works())], ["0.0.6", had, true, true, true, true])

  // An agent that never asks waits three seconds before what cannot be undone, and the user can stop it.
  const order = String((await json("open", url("/final"))).value?.tab), deleted = () => hits.filter((h) => h === "/deleted").length, from = Date.now()
  let click = json("click", order, "--selector", "#del")
  const about = await until(async () => (await us.tell("status")).pauses[0], "the pause")
  const early2 = deleted(), went = await click, took = Date.now() - from
  same("a final click waits three seconds and goes on by itself", [about.agent, about.text, early2, went.ok, took >= 3000 && took < 15_000, await until(deleted, "the click")], [AGENT, "Delete order", 0, true, true, 1])
  click = json("click", order, "--selector", "#del")
  await until(async () => (await us.tell("status")).pauses[0], "the pause")
  const panel = await us.page("panel.html#test"); await panel.until("document.querySelector('.asks button.stop')")
  const label = await panel.run("return document.querySelector('.asks button.stop').textContent"), pressed = await panel.press(label, ".asks"), halted = await click
  await sleep(3500); await panel.close()
  same("the user stops it in the window", [/^(Stop this|Stop det her)$/.test(label), pressed, halted.ok, halted.error?.code, deleted()], [true, true, false, "denied", 1])
  await json("close", order)

  // Asking first is a choice of its own: it needs no new key, and can be taken back.
  const choose = async (finals) => {
    const at = `#agent-list input[value=${finals}]`, page = await us.page("settings.html"); await page.until(`document.querySelector("${at}")`)
    await page.run(`document.querySelector("${at}").click()`); await sleep(800); await page.close()
    return [await rights(), keys(), (await json("list")).ok]
  }
  const asks = [had[0], "AskFirst", had[2]]
  same("ask first, with the key as it was", await choose("AskFirst"), [asks, [true, false], true])
  same("and never ask again", await choose("OnItsOwn"), [had, [true, false], true])

  // The user says no: the old key is back in its place and works.
  let going = paste(2)
  const says = await answer(".knock .no"), no = await going
  same("2 with a no", [/STOP: N.*blev ikke skiftet/.test(no.out), keys(), (await json("list")).ok], [true, [true, false], true])
  // After a no the user has peace for ten minutes, and that is forgotten when the extension starts again.
  const quiet = await paste(2)
  same("2 right after a no", [/STOP: N.*blev ikke skiftet/.test(quiet.out), keys(), (await json("list")).ok], [true, [true, false], true])
  await pressReload(); await connected()
  // The window is closed while it waits. Then the piece is pasted once more.
  const cut = spawn(plain, ["powershell.exe", "-NoProfile", "-EncodedCommand", piece(2)], { stdio: "ignore" })
  await until(async () => (await us.tell("status")).knocks.length > 0, "the question", 60_000)
  spawnSync("powershell.exe", ["-NoProfile", "-Command", "Get-CimInstance Win32_Process | Where-Object { ($_.Name -eq \x27powershell.exe\x27 -and $_.CommandLine -like \x27*EncodedCommand*\x27) -or ($_.Name -eq \x27undertab.exe\x27 -and $_.CommandLine -like \x27*proeve*list*\x27) } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"])
  await new Promise((ok) => (cut.exitCode === null ? cut.once("close", ok) : ok()))
  same("the window was closed with the old key put away", keys(), [false, true])
  await until(async () => !(await us.tell("status")).knocks.length, "the question to go")
  going = paste(2)
  await answer(".knock .allow"); const yes = await going
  same("2 with a yes, after a window that was closed", [/RDIG: proeve/.test(yes.out), /STOP/.test(yes.out), keys(), fs.existsSync(there)], [true, false, [true, false], false])
  const second = fs.readFileSync(keyFile, "utf8").trim(); secrets.push(second)
  same("the button has the name in the guide", says.some((t) => t === "Giv den en ny nøgle" || t === "Give it a new key"), true)
  same("the new key works, with the same rights", [second !== first, await rights(), ...(await works())], [true, had, true, true, true, true])
  same("the old key is refused in 0.0.6", await oldKey(), true)
  await end(); await start(); await us.again(); await connected()
  same("and after the browser has started again", [await running(), await oldKey(), (await json("list")).ok], ["0.0.6", true, true])

  same("ask first after the new key", await choose("AskFirst"), [asks, [true, false], true])

  const back = await goBack(root)
  same("back to the version before", [back.code, version(root), version(previous)], [0, OLD, NEW])
  await pressReload(); await connected()
  same("the old key is refused in the version before too", [await running(), await oldKey(), await rights(), ...(await works())], [WAS, true, asks, true, true, true, true])
  await end(); await start(); await us.again(); await connected()
  same("and after the browser has started again there", [await running(), await oldKey(), (await json("list")).ok], [WAS, true, true])
  const again = await goBack(previous)
  await pressReload(); await connected()
  same("and forward again", [again.code, await running(), await oldKey(), await rights(), ...(await works())], [0, "0.0.6", true, asks, true, true, true, true])
  same("no key was printed", secrets.filter((s) => !s || printed.some((p) => p.includes(s))).length, 0)
  report({ kind, says, output: { put: put.out, yes: yes.out, no: no.out }, cases })
} catch (e) { console.error(`after: ${last}`); console.error(e); for (const p of printed.slice(-4)) console.error(secrets.reduce((t, s) => t.replaceAll(s, "[key]"), p)); process.exitCode = 1 } finally { await end(); site.close(); site.closeAllConnections() }
process.exit()

