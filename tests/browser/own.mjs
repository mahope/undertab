// An agent on another machine that comes in through the ssh and the account that are there already, and starts the installed
// program. Nothing on this computer is changed for it but the agent in Undertab. Everything in it is made up. Only for a
// machine that is thrown away afterwards, as administrator.
import { spawn, spawnSync } from "node:child_process"
import fs from "node:fs"
import http from "node:http"
import os from "node:os"
import path from "node:path"
import { report, sleep, until } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"
import { mcpClient } from "./program.mjs"

if (process.platform !== "win32" || !process.env.CI) throw new Error("this is for a Windows machine that is thrown away afterwards")
const [kind, ready, part] = process.argv.slice(2), { APPDATA, LOCALAPPDATA, ProgramData, SystemRoot } = process.env, AGENT = "helper"
const root = path.join(LOCALAPPDATA, "Undertab", "undertab-windows"), program = path.join(root, "undertab.exe"), profile = fs.mkdtempSync(path.join(os.tmpdir(), "remote-")), at = (name) => path.join(profile, name)
delete process.env.PSModulePath // From the newer PowerShell that started this. With it, Windows' own does not find its modules.
const cases = {}
let last = "the start"
setTimeout(() => { console.error(`too long, after: ${last}`); process.exit(1) }, 400_000).unref()
const same = (name, got, want) => { const pass = JSON.stringify(got) === JSON.stringify(want); cases[last = name] = { pass, got, ...(!pass && { want }) }; console.error(`${pass ? "ok    " : "WRONG "} ${name} (${Math.round(performance.now() / 1000)} s)${pass ? "" : `: ${String(JSON.stringify(got)).slice(0, 900)}`}`); if (!pass) process.exitCode = 1 }
const run = (command, args, input = "") => new Promise((ok) => {
  const child = spawn(command, args), end = setTimeout(() => child.kill(), 60_000)
  let out = "", err = ""
  child.stdout.setEncoding("utf8").on("data", (d) => { out += d }); child.stderr.setEncoding("utf8").on("data", (d) => { err += d })
  child.on("close", (code) => { clearTimeout(end); ok({ code, out, err }) })
  child.stdin.on("error", () => {}); child.stdin.end(input)
})
const must = (command, args) => { const r = spawnSync(command, args, { encoding: "utf8" }); if (r.status) throw new Error(`${command}: ${r.stdout} ${r.stderr}`); return r.stdout }
const powershell = (text) => must("powershell.exe", ["-NoProfile", "-Command", `$ErrorActionPreference='Stop'; ${text}`]).trim()
const hits = [], site = http.createServer(async (q, r) => { hits.push(`${q.headers.host.split(":")[0]}${q.url}`); if (q.url === "/slow") await sleep(4000); r.writeHead(200, { "content-type": "text/html" }).end(`<title>page</title><h1>Hello from a page that is made up</h1><button id="order" onclick="fetch('/deleted')">Delete order</button><a id="away" href="http://other.test:${site.address().port}/through">Next</a>`) })
await new Promise((ok) => site.listen(0, "127.0.0.1", ok))
const url = (host, p) => `http://${host}:${site.address().port}${p}`
const KEYGEN = path.join(SystemRoot, "System32", "OpenSSH", "ssh-keygen.exe"), SSH = path.join(SystemRoot, "System32", "OpenSSH", "ssh.exe")
const ssh = (more = [], who = os.userInfo().username, key = "own") => ["-F", "NUL", "-i", at(key), "-o", "IdentitiesOnly=yes", "-o", "BatchMode=yes", "-o", `UserKnownHostsFile=${at("known_hosts")}`, "-o", "StrictHostKeyChecking=accept-new", ...more, `${who}@127.0.0.1`]
const PING = '{"jsonrpc":"2.0","id":1,"method":"ping"}\n', PONG = '{"jsonrpc":"2.0","id":1,"result":{}}'
// The two scripts of the other machine, as they are, in the bash of Git. It has no flock: this one looks for whom it
// would wait for, so the lock itself is not tried here but on Linux.
const bash = "C:\\Program Files\\Git\\bin\\bash.exe", posix = (p) => p.replace(/^(\w):/, (_, d) => `/${d.toLowerCase()}`).replaceAll("\\", "/")
const far = at("far"), off = path.join(far, "STOP"), env = (more = {}) => ({ ...process.env, UNDERTAB_FAR: posix(far), UNDERTAB_NOEGLE: posix(at("own")), UNDERTAB_KENDTE: posix(at("known_hosts")), UNDERTAB_PC: `${os.userInfo().username}@127.0.0.1`, ...more })
const args = (name) => ["-c", `PATH="${posix(at("bin"))}:$PATH" exec bash far/${name}`]
const sh = (name, input = "", more) => new Promise((ok) => { const child = spawn(bash, args(name), { env: env(more) }); let out = "", err = ""; child.stdout.on("data", (d) => { out += d }); child.stderr.on("data", (d) => { err += d }); child.on("close", (code) => ok({ code, out, err })); child.stdin.on("error", () => {}); child.stdin.end(input) })
const connect = async () => {
  const child = spawn(bash, args("start.sh"), { env: env() }), ask = await mcpClient(child)
  return { names: async () => (await ask("tools/list", {})).result.tools.length, ended: new Promise((ok) => child.once("close", () => ok(true))), tool: async (name, args = {}) => { const { result } = await ask("tools/call", { name, arguments: args }), text = result.content.map((c) => c.text ?? "").join("\n"); return { ok: !result.isError, text, error: /^error: (\w+)/m.exec(text)?.[1] } }, end: () => child.stdin.end() }
}
const running = (agent = AGENT) => Number(powershell(`@(Get-CimInstance Win32_Process | Where-Object { $_.Name -eq "undertab.exe" -and $_.CommandLine -match "--agent ${agent} mcp" }).Count`.replaceAll('"', "'")))
const none = () => until(() => running() === 0 || undefined, "nothing running", 20_000).then(() => true, () => false)
// ssh is ended there without a word, as when that machine dies.
const cut = () => must(bash, ["-c", `kill -9 $(cat "${posix(far)}/pid")`])
const lab = { profile, origin: "chrome-extension://omomhmpchihfidiagcfhkfpokglammii/" }, portFile = path.join(LOCALAPPDATA, "undertab", "port")
const mine = path.join(APPDATA, "undertab", `${AGENT}.key`), admins = path.join(ProgramData, "ssh", "administrators_authorized_keys"), settings = path.join(ProgramData, "ssh", "sshd_config")
const read = (file) => (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null), sddl = () => powershell(`[IO.Directory]::GetAccessControl('${path.dirname(portFile)}').GetSecurityDescriptorSddlForm('Access')`)
// Who may do what. Windows writes an inherited right down once more when any right on the folder is set, which changes nothing.
const rights = () => [...new Set(sddl().match(/\([^)]*\)/g).map((r) => r.replace(/ID(?=;)/, "")))].sort().join("")
const accounts = () => powershell("(Get-LocalUser).Name -join ','").split(",").filter((n) => n.startsWith("undertab"))
const end = async () => {
  spawnSync("powershell.exe", ["-NoProfile", "-Command", `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*${path.basename(profile)}*' -and $_.ProcessId -ne $PID } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`])
  await sleep(1000)
}
try {
  fs.appendFileSync(path.join(SystemRoot, "System32", "drivers", "etc", "hosts"), "\r\n127.0.0.1 chosen.test\r\n127.0.0.1 under.chosen.test\r\n127.0.0.1 other.test\r\n")
  powershell("if (-not (Get-Service sshd -ErrorAction SilentlyContinue)) { Add-WindowsCapability -Online -Name OpenSSH.Server~~~~0.0.1.0 | Out-Null }; Start-Service sshd; (Get-Service sshd).Status")
  for (const name of ["own"]) must(KEYGEN, ["-q", "-t", "ed25519", "-N", "", "-C", "made@up", "-f", at(name)])
  fs.writeFileSync(admins, read(at("own.pub"))); must("icacls.exe", [admins, "/inheritance:r", "/grant", "*S-1-5-18:F", "/grant", "*S-1-5-32-544:F"])
  fs.cpSync(ready, root, { recursive: true })
  same("the program is installed", (await run(program, ["install", "--browser", kind])).code, 0)
  fs.rmSync(portFile, { force: true })
  const browser = () => spawn(process.env.BROWSER, [`--user-data-dir=${profile}`, `--load-extension=${path.join(root, "extension")}`, "--do-not-de-elevate", "--no-first-run", "--no-default-browser-check", "--disable-background-mode", "--window-size=1200,800", ...DEVTOOLS, url("other.test", "/user")], { stdio: "ignore" })
  browser()
  await until(() => fs.existsSync(portFile), "the host", 60_000)
  const us = await ours(lab), agents = async () => (await us.tell("status")).agents
  await until(async () => (await run(program, ["doctor"])).out.includes("ok       extension") || undefined, "the program and the extension to find each other", 30_000)

  const state = () => [read(admins), read(settings), accounts(), rights()], before = state()
  // The user adds the agent, on the page of the settings. Nobody can use it yet.
  const page = await us.page("settings.html#agents")
  await page.until("document.readyState==='complete'&&document.querySelector('#add-form button').textContent")
  await page.run(`const i=document.querySelector('#agent-id');i.value='${AGENT}';i.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#add-form button').click()`)
  await until(async () => (await agents()).length === 1 && fs.existsSync(mine), "the agent and its key")
  await page.until("document.querySelector('#agent-list li form')")
  await page.run("document.querySelector('#agent-list .agent input[value=OnItsOwn]').click()")
  await until(async () => (await agents())[0].finals === "OnItsOwn", "never ask")
  const [{ id, level, scope, finals, script: code }] = await agents()
  same("the user has added the agent with three presses: every site that is not closed, never ask, no code of its own", { id, level, scope, finals, code }, { id: AGENT, level: "ReadWrite", scope: "Everywhere", finals: "OnItsOwn", code: [] })
  same("real clicks are off everywhere", await us.tell("realClicks"), [])

  const key = read(mine).trim()
  same("the ordinary ssh of the user works", (await run(SSH, [...ssh(["-T"]), "echo in"])).out.trim(), "in")
  same("it does not start where it has not been set up", (await sh("start.sh", PING)).code, 4)
  fs.mkdirSync(far); fs.mkdirSync(at("bin")); fs.writeFileSync(path.join(at("bin"), "flock"), '#!/bin/bash\np=$(cat "$UNDERTAB_FAR/pid" 2>/dev/null) || exit 0\n! kill -0 "$p" 2>/dev/null\n')
  fs.writeFileSync(off, ""); const no = await sh("start.sh", PING); same("nor while it is turned off", [no.code, no.out], [3, ""]); fs.rmSync(off)
  fs.writeFileSync(at("no_hosts"), ""); const strange = await sh("start.sh", PING, { UNDERTAB_KENDTE: posix(at("no_hosts")) }); same("nor to a computer it does not know", [strange.code, strange.out, /verification failed/i.test(strange.err)], [255, "", true])
  const ping = await sh("start.sh", PING); if (ping.code) console.error(ping.err.slice(0, 1500))
  same("it starts the installed program, and ends with it", [ping.out.trim(), ping.code, await none()], [PONG, 0, true])

  const quiet = async () => { const s = await us.tell("status"); return [s.knocks.length, s.questions.length] }
  // The stop button, with a page of our own. Pressed here in the browser, for no notification comes to the screen on these machines.
  if (part) {
    fs.writeFileSync(off, ""); for (const name of ["start.sh", "stop.sh"]) fs.copyFileSync(`far/${name}`, path.join(far, name))
    const python = spawn("python", ["-I", "-X", "utf8", "far/stopbutton.py", far.replaceAll("\\", "/"), "127.0.0.1", bash], { env: { ...env(), PATH: `${at("bin")};${process.env.PATH}` } }); let said = ""
    for (const from of [python.stdout, python.stderr]) from.setEncoding("utf8").on("data", (d) => { said += d })
    const over = new Promise((ok) => python.once("close", ok)), pause = () => until(async () => (await us.tell("status")).pauses[0], "a pause", 60_000)
    if (part === "stopped") {
      const first = await pause(); await until(async () => !(await us.tell("status")).pauses.length || undefined, "the first to go by", 10_000)
      const second = await pause(), told = await until(async () => { const all = Object.keys(await us.inHidden("return await chrome.notifications.getAll()")); return all.some((id) => id.startsWith("soon:")) ? all : undefined }, "the notification", 2000).catch(() => [])
      same("what is asked about, and that it is told of", [first.text, second.text, told], ["Slet", "Slet", [`soon:${second.ask}`]])
      same("it was not too late", await us.tell("halt", { id: second.ask }), true)
    }
    const code = await over, lines = said.trim().split(/\r?\n/); console.error(lines.map((l) => `debug1 ${l}`).join("\n"))
    if (part === "stopped") same("one goes by, the next is stopped and never done, and all is turned off", [code, lines.at(-1), lines.filter((l) => l.startsWith("OK")).length], [0, "BEST\u00c5ET", 9])
    else same("when nobody stops any, six are done and it does not pass", [code, lines.at(-1), lines.filter((l) => l.startsWith("OK    tryk")).length], [1, "IKKE BEST\u00c5ET: 1 fejl", 6])
    same("nothing is left: no tab of it, nothing running, no question", [await us.inHidden("return (await chrome.tabs.query({})).filter((t) => (t.url || '').startsWith('http://127.0.0.1')).length"), fs.existsSync(off), running(), await quiet()], [0, true, 0, [0, 0]])
    report({ kind, version: read(path.join(root, "VERSION.txt")).trim(), cases }); await end(); process.exit()
  }
  // Beside it: another agent, also through ssh. It has to be left alone by all that follows.
  const beside = spawn(SSH, [...ssh(["-T"]), `"%LOCALAPPDATA%\\Undertab\\undertab-windows\\undertab.exe" --agent helper2 mcp`]); await until(() => running("helper2") === 1 || undefined, "the other agent")
  let server = await connect()
  same("the tools are there, and it is one program, the installed one", [await server.names(), running(), powershell(`(Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match '--agent ${AGENT} mcp' -and $_.Name -eq 'undertab.exe' }).ExecutablePath`).toLowerCase()], [17, 1, program.toLowerCase()])
  const opened = await server.tool("open", { url: url("chosen.test", "/page") }), tab = Number(/^tab: (\d+)/m.exec(opened.text)?.[1])
  same("it opens and reads a page, and nobody is asked", [opened.ok, (await server.tool("read", { tab })).text.includes("Hello from a page"), await quiet()], [true, true, [0, 0]])
  same("in a tab of its own: the user's is not in its list", (await server.tool("list")).text.includes("other.test"), false)
  same("a second one at the same time is refused, and the first goes on", [(await sh("start.sh", PING)).code, (await server.tool("read", { tab })).ok], [5, true])
  same("the ordinary ssh of the user works beside it", (await run(SSH, [...ssh(["-T"]), "echo in"])).out.trim(), "in")

  // The other machine dies in the middle of a call.
  server.tool("open", { url: url("chosen.test", "/slow") }).catch(() => {}); await until(() => hits.includes("chosen.test/slow") || undefined, "the slow page")
  cut(); same("cut in the middle of a call: nothing is left running here", [await Promise.race([server.ended, sleep(10_000)]), await none(), await quiet()], [true, true, [0, 0]])
  server = await connect(); await sleep(4500)
  same("it comes back without a question, has its tab, and the page was fetched once", [(await server.tool("read", { tab })).ok, hits.filter((h) => h === "chosen.test/slow").length, await quiet()], [true, 1, [0, 0]])

  // Stopped from the other machine, while it is connected, and when one was left behind that has no connection.
  const halt = await sh("stop.sh"); console.error(halt.out.trim(), halt.err.trim())
  same("stop: the connection ends, nothing runs here, and it says so", [halt.code, halt.out.startsWith("STOPPET: "), await Promise.race([server.ended, sleep(10_000)]), running()], [0, true, true, 0])
  same("it does not start again by itself", (await sh("start.sh", PING)).code, 3)
  const left = spawn(program, ["--agent", AGENT, "mcp"]); await until(() => running() === 1 || undefined, "the one left behind")
  same("one that was left behind is stopped too", [(await sh("stop.sh")).code, running()], [0, 0]); left.kill()
  const away = await sh("stop.sh", "", { UNDERTAB_KENDTE: posix(at("no_hosts")) })
  same("when this computer does not answer, nothing is said to be proven", [away.code, away.out.startsWith("IKKE BEVIST")], [1, true])
  same("the other agent, the browser's program and the ordinary ssh are as they were", [running("helper2"), beside.exitCode, (await agents()).length, (await run(SSH, [...ssh(["-T"]), "echo in"])).out.trim()], [1, null, 1, "in"])

  // The trial that is run against a real computer, as it is.
  fs.copyFileSync("far/start.sh", path.join(far, "start.sh")); fs.copyFileSync("far/stop.sh", path.join(far, "stop.sh"))
  const real = (which = "proev.py") => new Promise((ok) => { const python = spawn("python", ["-I", "-X", "utf8", `far/${which}`, far.replaceAll("\\", "/"), bash], { env: { ...env(), PATH: `${at("bin")};${process.env.PATH}` } }); let said = ""; for (const from of [python.stdout, python.stderr]) from.setEncoding("utf8").on("data", (d) => { said += d }); python.once("close", (code) => { console.error(said.trim().split(/\r?\n/).map((l) => `debug1 ${l}`).join("\n")); ok([code, said.trim().split(/\r?\n/).at(-1)]) }) })
  const trial = await real()
  same("the trial itself passes, with nothing left running and nobody asked", [trial, fs.existsSync(off), running(), await quiet()], [[0, "BEST\u00c5ET"], true, 0, [0, 0]])

  same("so does the one of the limit of calls", [await real("loft.py"), fs.existsSync(off), running(), await quiet()], [[0, "BEST\u00c5ET"], true, 0, [0, 0]])

  // On again, and then taken back for good.
  fs.rmSync(off); server = await connect()
  same("on again: it closes its tab, and nobody is asked", [(await server.tool("close", { tab })).ok, await quiet()], [true, [0, 0]])
  await us.tell("stop"); const halted = await server.tool("open", { url: url("chosen.test", "/halted") }); await us.tell("resume")
  same("the stop button in the browser stops it at once", [halted.error, hits.includes("chosen.test/halted")], ["stopped", false])
  await us.tell("removeAgent", { id: AGENT }); const refused = await server.tool("open", { url: url("chosen.test", "/after") })
  same("removed in Undertab: its next call is refused", [refused.error, hits.includes("chosen.test/after")], ["not_signed_in", false])
  const failed = await (server.end(), await server.ended, fs.writeFileSync(off, ""), real())
  same("and then the trial does not pass, and turns it off all the same", [failed[0], failed[1].startsWith("IKKE BEST"), fs.existsSync(off), running()], [1, true, true, 0])
  same("real clicks are still off everywhere", await us.tell("realClicks"), [])
  console.error(`debug1 the file with the key is there after the agent is gone: ${fs.existsSync(mine)}`)
  same("then stop, and nothing on this computer is changed but for a key that opens nothing", [(await sh("stop.sh")).code, JSON.stringify(state()) === JSON.stringify(before), (await agents()).length], [0, true, 0])
  same("the key was in no answer", [opened.text, ping.out, ping.err, halt.out, halt.err, refused.text].some((t) => t.includes(key)), false)
  beside.kill()
  report({ kind, version: read(path.join(root, "VERSION.txt")).trim(), sshd: must(SSH, ["-V"]), cases })
} catch (e) { console.error(`after: ${last}`); console.error(e); process.exitCode = 1 } finally { await end(); site.close(); site.closeAllConnections() }
process.exit()
