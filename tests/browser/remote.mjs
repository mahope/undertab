// An agent on another machine that never asks, on the sites chosen for it and nowhere else, through a Windows account of
// its own that scripts/windows-remote.ps1 makes. With Windows' own ssh server and a browser with a profile of its own.
// Everything in it is made up. Only for a machine that is thrown away afterwards, as administrator.
//   BROWSER=program node remote.mjs <vivaldi|chrome> <the folder with the program>
import { spawn, spawnSync } from "node:child_process"
import crypto from "node:crypto"
import fs from "node:fs"
import http from "node:http"
import os from "node:os"
import path from "node:path"
import { report, sleep, until } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"
import { mcpClient } from "./program.mjs"

if (process.platform !== "win32" || !process.env.CI) throw new Error("this is for a Windows machine that is thrown away afterwards")
const [kind, ready] = process.argv.slice(2), { APPDATA, LOCALAPPDATA, ProgramData, ProgramFiles, SystemRoot } = process.env, AGENT = "helper", ACCOUNT = `undertab-${AGENT}`
const root = path.join(LOCALAPPDATA, "Undertab", "undertab-windows"), program = path.join(root, "undertab.exe"), profile = fs.mkdtempSync(path.join(os.tmpdir(), "remote-")), at = (name) => path.join(profile, name)
delete process.env.PSModulePath // From the newer PowerShell that started this. With it, Windows' own does not find its modules.
const cases = {}
let last = "the start"
setTimeout(() => { console.error(`too long, after: ${last}`); process.exit(1) }, 640_000).unref()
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
const script = (...args) => run("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "scripts/windows-remote.ps1", "-Agent", AGENT, ...args])
const check = async () => { const { code, out } = await run("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "scripts/windows-remote-check.ps1", "-Agent", AGENT]); console.error(`debug1 the check says ${code} ${out.trim()}`); return [code, out.trim()] }
const SHUT = (there) => [0, `Shut: the account is ${there}, no key is there, and nothing runs`]

const hits = [], site = http.createServer((q, r) => { hits.push(`${q.headers.host.split(":")[0]}${q.url}`); r.writeHead(200, { "content-type": "text/html" }).end(`<title>page</title><h1>Hello from a page that is made up</h1><button id="order" onclick="fetch('/deleted')">Delete order</button><a id="away" href="http://other.test:${site.address().port}/through">Next</a>`) })
await new Promise((ok) => site.listen(0, "127.0.0.1", ok))
const url = (host, p) => `http://${host}:${site.address().port}${p}`
const KEYGEN = path.join(SystemRoot, "System32", "OpenSSH", "ssh-keygen.exe"), SSH = path.join(SystemRoot, "System32", "OpenSSH", "ssh.exe")
const ssh = (more = [], who = ACCOUNT, key = "agent") => ["-F", "NUL", "-i", at(key), "-o", "IdentitiesOnly=yes", "-o", "BatchMode=yes", "-o", `UserKnownHostsFile=${at("known_hosts")}`, "-o", "StrictHostKeyChecking=accept-new", ...more, `${who}@127.0.0.1`]
const PING = '{"jsonrpc":"2.0","id":1,"method":"ping"}\n', PONG = '{"jsonrpc":"2.0","id":1,"result":{}}'
const isShut = (r) => r.code === 255 && /Permission denied/.test(r.err) && r.out === ""
const connect = async (args = ssh(["-T"])) => {
  const child = spawn(SSH, args), ask = await mcpClient(child)
  return { ended: new Promise((ok) => child.once("close", () => ok(true))), tool: async (name, args = {}) => { const { result } = await ask("tools/call", { name, arguments: args }), text = result.content.map((c) => c.text ?? "").join("\n"); return { ok: !result.isError, text, error: /^error: (\w+)/m.exec(text)?.[1] } } }
}
const lab = { profile, origin: "chrome-extension://omomhmpchihfidiagcfhkfpokglammii/" }, portFile = path.join(LOCALAPPDATA, "undertab", "port")
const folder = path.join(ProgramFiles, ACCOUNT), home = path.join("C:\\Users", ACCOUNT), mine = path.join(APPDATA, "undertab", `${AGENT}.key`), admins = path.join(ProgramData, "ssh", "administrators_authorized_keys"), settings = path.join(ProgramData, "ssh", "sshd_config")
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
  for (const name of ["agent", "own"]) must(KEYGEN, ["-q", "-t", "ed25519", "-N", "", "-C", "made@up", "-f", at(name)])
  const publicKey = read(at("agent.pub")).trim()
  fs.writeFileSync(admins, read(at("own.pub"))); must("icacls.exe", [admins, "/inheritance:r", "/grant", "*S-1-5-18:F", "/grant", "*S-1-5-32-544:F"])
  fs.cpSync(ready, root, { recursive: true })
  const sum = crypto.createHash("sha256").update(fs.readFileSync(program)).digest("hex"), good = ["-Key", publicKey, "-From", "127.0.0.1", "-Sum", sum]
  same("the program is installed", (await run(program, ["install", "--browser", kind])).code, 0)
  fs.rmSync(portFile, { force: true })
  const browser = () => spawn(process.env.BROWSER, [`--user-data-dir=${profile}`, `--load-extension=${path.join(root, "extension")}`, "--do-not-de-elevate", "--no-first-run", "--no-default-browser-check", "--disable-background-mode", "--window-size=1200,800", ...DEVTOOLS, url("other.test", "/user")], { stdio: "ignore" })
  browser()
  await until(() => fs.existsSync(portFile), "the host", 60_000)
  const us = await ours(lab), agents = async () => (await us.tell("status")).agents
  await until(async () => (await run(program, ["doctor"])).out.includes("ok       extension") || undefined, "the program and the extension to find each other", 30_000)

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

  const before = { admins: read(admins), settings: read(settings), rights: rights(), sddl: sddl(), key: read(mine) }
  for (const [name, why, args] of [["no key", "the key has to be", good.slice(2)], ["no address", "-From has to be", good.filter((a) => a !== "-From" && a !== "127.0.0.1")], ["a list of addresses", "-From has to be", good.map((a) => (a === "127.0.0.1" ? "*" : a))], ["another program than the one that was tried", "is not the version", good.map((a) => (a === sum ? "0".repeat(64) : a))]]) {
    const r = await script(...args)
    same(`refused by the script: ${name}`, [r.code, r.out.startsWith("Nothing was changed: ") && r.out.includes(why) || r.out, accounts(), fs.existsSync(folder), read(mine) === before.key, rights() === before.rights], [2, true, [], false, true, true])
  }
  const members = () => powershell("@(Get-LocalGroupMember -Name 'OpenSSH Users' -ErrorAction SilentlyContinue).Count")
  same("before the script has been run, the key opens nothing", isShut(await run(SSH, ssh(), PING)), true)

  // Before it has been used, everything can be taken away again.
  same("before anything is made, the check says shut", await check(), SHUT("not there"))
  await script(...good)
  same("once it is made, the check says what is open", await check(), [1, "Not shut: the account is open, an ssh key is there, a key to Undertab is there, the program is there"])
  const holder = spawn("powershell.exe", ["-NoProfile", "-Command", `$f=[IO.File]::Open('${path.join(home, "held.txt")}','OpenOrCreate','ReadWrite','None'); 'held'; [void][Console]::ReadLine()`])
  await new Promise((ok) => holder.stdout.once("data", ok))
  const half = await script("-Remove"); same("while something holds a file of the account, it does not say that all is gone, and the account is shut", [half.code, half.out.startsWith("Shut: "), powershell(`(Get-LocalUser ${ACCOUNT}).Enabled`), fs.existsSync(path.join(home, ".ssh", "authorized_keys"))], [0, true, "False", false])
  same("the check says so too", await check(), SHUT("there, and shut"))
  await new Promise((ok) => { holder.once("close", ok); holder.stdin.end("\n") })
  const whole = await script("-Remove"); if (whole.code) console.error(whole.out, whole.err)
  same("once it lets go, the same command takes the rest, and nothing is left", [whole.code, whole.out.startsWith("Removed: "), accounts(), fs.existsSync(folder), fs.existsSync(home), rights() === before.rights, members(), (await script("-Remove")).code], [0, true, [], false, false, true, "0", 2])
  await us.tell("connectAgent", { id: AGENT, known: true }); before.key = read(mine)

  // The connection to the adding is lost, and it goes on here. Whenever that is, taking it away wins, and nothing comes after.
  const kept = path.join(ProgramFiles, "undertab-scripts"), names = ["windows-remote.ps1", "windows-remote-check.ps1", "windows-remote-undo.ps1"], laid = () => { fs.rmSync(kept, { recursive: true, force: true }); fs.mkdirSync(kept); for (const n of names) fs.copyFileSync(path.join("scripts", n), path.join(kept, n)) }
  // As it is done from the other machine: over ssh, with the shell that Windows gives, and the code of the script.
  const far = (name, ...args) => run(SSH, ssh(["-T"], os.userInfo().username, "own").concat(`powershell -NoProfile -ExecutionPolicy Bypass -File "%ProgramFiles%\\undertab-scripts\\${name}" ${args.join(" ")}`))
  const add = ["-Agent", AGENT, "-Key", `"${publicKey}"`, "-From", "127.0.0.1", "-Sum", sum], reached = []
  for (const wait of [0, 700, 1500, 2500, 4000, 7000]) {
    laid(); if (!fs.existsSync(mine)) fs.writeFileSync(mine, before.key)
    // ssh is killed, as when the time is up. Windows may let the script go on.
    const lost = spawn(SSH, ssh(["-T"], os.userInfo().username, "own").concat(`powershell -NoProfile -ExecutionPolicy Bypass -File "%ProgramFiles%\\undertab-scripts\\windows-remote.ps1" ${add.join(" ")}`), { stdio: "ignore" })
    await sleep(wait); if (wait !== 1500) lost.kill(); reached.push([wait, accounts().length])
    const undone = await far("windows-remote-undo.ps1", "-Agent", AGENT); if (undone.code) console.error(undone.out, undone.err)
    const right = undone.code === 0 && undone.out.includes("No adding is running, and none can start.") && undone.out.trim().endsWith(`Nothing is open for ${AGENT}`)
    await sleep(6000); lost.kill()
    // Windows may keep the folder, and the account with it, for a while. What counts is that it is shut and stays so.
    const open = accounts().filter((name) => powershell(`(Get-LocalUser ${name}).Enabled`) !== "False"); reached.at(-1).push(accounts().length)
    same(`an adding that was lost after ${wait} ms does not come back`, [right, open, fs.existsSync(folder), rights() === before.rights, (await check())[0]], [true, [], false, true, 0])
  }
  laid(); await far("windows-remote-undo.ps1", "-Agent", AGENT); same("and in the end the account is gone too", accounts(), [])
  console.error(`debug1 after how long, accounts then, accounts after it was taken away: ${JSON.stringify(reached)}`)
  same("after that it cannot be added from there, and taking it away once more does no harm", [(await far("windows-remote.ps1", ...add)).code !== 0, accounts(), (await far("windows-remote-undo.ps1", "-Agent", AGENT)).code], [true, [], 0])
  laid(); const blind = spawn("powershell.exe", ["-NoProfile", "-Command", "Start-Sleep 60 # windows-remote.ps1 -Agent helper2 -Key x"]); const beside = await far("windows-remote-undo.ps1", "-Agent", AGENT)
  same("what is done for another agent goes on", [beside.code, blind.exitCode], [0, null]); blind.kill()
  laid(); fs.rmSync(path.join(kept, "windows-remote-check.ps1")); const unproven = await far("windows-remote-undo.ps1", "-Agent", AGENT)
  same("without the check nothing is proven", [unproven.code, unproven.out.includes("Not proven: "), unproven.out.includes("Nothing is open")], [1, true, false])
  laid(); const overSsh = await far("windows-remote.ps1", "-Agent", AGENT, "-Key", `"${publicKey}"`, "-From", "127.0.0.1", "-Sum", "0".repeat(64)); same("its answer and its code come over ssh", [overSsh.code, overSsh.out.startsWith("Nothing was changed: ")], [2, true])
  fs.writeFileSync(mine, before.key)

  const added = await far("windows-remote.ps1", ...add)
  console.error(added.out.trim(), added.err.trim().split("\n").at(-1))
  same("the script makes the account", [added.code, accounts()], [0, [ACCOUNT]])
  same("it is not an administrator", powershell(`@(Get-LocalGroupMember -SID S-1-5-32-544 | Where-Object { $_.Name -like '*\\${ACCOUNT}' }).Count`), "0")
  same("the list for administrators and the settings of sshd are as they were", [read(admins) === before.admins, read(settings) === before.settings], [true, true])
  same("the key to Undertab is only with the account now", fs.existsSync(mine), false)
  const ping = await run(SSH, ssh(["-T"]), PING)
  if (ping.out.trim() !== PONG) console.error(ping.err.slice(0, 1500))
  same("the ssh key starts the MCP server", [ping.out.trim(), ping.code], [PONG, 0])
  same("it does not open the account of the administrator", isShut(await run(SSH, ssh(["-T"], os.userInfo().username), PING)), true)
  same("the administrator's own key does not open this account", isShut(await run(SSH, ssh(["-T"], ACCOUNT, "own"), PING)), true)
  const made = at("made.txt")
  same("another command is not run", [(await run(SSH, [...ssh(["-T"]), `cmd /c echo here > ${made}`], PING)).out.trim(), fs.existsSync(made)], [PONG, false])
  same("nor is one for files", (await run(SSH, [...ssh(["-T", "-s"]), "sftp"], PING)).out.trim(), PONG)
  same("there is no terminal", /PTY allocation request failed/.test((await run(SSH, ssh(["-tt"]), PING)).err), true)
  same("and no way through to the net", (await run(SSH, ssh(["-W", "127.0.0.1:22"]))).out.includes("SSH-2.0"), false)

  const server = await connect(), quiet = async () => { const s = await us.tell("status"); return [s.knocks.length, s.questions.length] }
  const who = powershell(`(Get-CimInstance Win32_Process -Filter "Name='undertab.exe'" | Where-Object { $_.ExecutablePath -eq '${path.join(folder, "undertab.exe")}' } | ForEach-Object { (Invoke-CimMethod -InputObject $_ -MethodName GetOwner).User }) -join ','`)
  same("what runs is the copy that only an administrator can change, as the account", who, ACCOUNT)
  same("the check sees what runs", (await check())[1].endsWith(", something runs as the account"), true)
  const opened = await server.tool("open", { url: url("chosen.test", "/page") }), tab = Number(/^tab: (\d+)/m.exec(opened.text)?.[1])
  same("it opens and reads the chosen site, and nobody is asked", [opened.ok, (await server.tool("read", { tab })).text.includes("Hello from a page"), await quiet()], [true, true, [0, 0]])
  const click = await server.tool("click", { tab, selector: "#order" }); await sleep(500)
  same("what cannot be undone is done there without a question", [click.ok, hits.filter((h) => h === "chosen.test/deleted").length, await quiet()], [true, 1, [0, 0]])
  same("nor on any other site", [(await server.tool("open", { url: url("other.test", "/wide") })).ok, hits.includes("other.test/wide"), await quiet()], [true, true, [0, 0]])
  const shut = []
  for (const u of ["https://www.jyskebank.dk/", "https://vault.bitwarden.com/", "https://www.mitid.dk/", "https://chromewebstore.google.com/", "chrome://settings"]) shut.push((await server.tool("open", { url: u })).error)
  console.error(`debug1 closed sites say ${JSON.stringify(shut)}`)
  same("what Undertab keeps closed is closed to it all the same: bank, passwords, MitID, extensions and the browser's own pages", shut.every(Boolean), true)
  // The user narrows it to one site, while it is connected.
  await page.run("const f=document.querySelector('#agent-list li form'),s=f.querySelector('[name=scope]'),t=f.querySelector('[name=sites]');f.closest('details').open=true;const only=[...f.querySelectorAll('[name=scope]')].find(e=>e.value==='Only');if(s.tagName==='SELECT')s.value='Only';else only.checked=true;(s.tagName==='SELECT'?s:only).dispatchEvent(new Event('change',{bubbles:true}));t.value='chosen.test';t.dispatchEvent(new Event('input',{bubbles:true}));f.querySelector('button.main').click()")
  await until(async () => (await agents())[0].scope !== "Everywhere", "the sites")
  same("a site under the chosen one counts too", (await server.tool("open", { url: url("under.chosen.test", "/below") })).ok, true)
  const other = [], seen = hits.length
  for (const u of [url("other.test", "/x"), url("127.0.0.1", "/x"), url("localhost", "/x"), url("notchosen.test", "/x"), "https://www.jyskebank.dk/", "chrome://settings"]) other.push((await server.tool("open", { url: u })).ok)
  same("every other site is refused, and nothing is sent there", [other, hits.slice(seen).filter((h) => !h.endsWith("/favicon.ico"))], [Array(6).fill(false), []])
  console.error(`debug1 meanwhile the site was asked for ${JSON.stringify(hits.slice(seen))}`)
  const away = await server.tool("click", { tab, selector: "#away" }); await sleep(1500)
  const after = await server.tool("read", { tab })
  same("nor does a link on the chosen site let it read another one", [after.text.includes("Hello from a page") && !/chosen\.test/.test(after.text), hits.includes("other.test/through") && after.ok], [false, false])
  console.error(`a link to another site: ${JSON.stringify([away.ok, away.error, after.ok, after.error, hits.includes("other.test/through")])}`)
  same("the user's own tab is not in the agent's list", (await server.tool("list")).text.includes("other.test"), false)
  const all = [opened.text, ping.out, added.out, added.err, after.text]
  same("the key to Undertab is in no answer", all.some((t) => t.includes(before.key.trim())), false)

  // Undertab is updated: the program there is another file, and the account gets it without anything else being changed.
  const old = read(path.join(home, ".ssh", "authorized_keys")), inUse = path.join(folder, "undertab.exe"), digest = (f) => crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex")
  const no = await script("-Update", "-Sum", "0".repeat(64)); same("an update to another program than the one that was tried is refused, and the old one stays", [no.code, no.out.startsWith("Not updated: "), digest(inUse), fs.readdirSync(folder), (await server.tool("list")).ok], [1, true, sum, ["undertab.exe"], true])
  const allowed = () => powershell(`[IO.File]::GetAccessControl('${inUse}').GetSecurityDescriptorSddlForm('Access')`), allowedBefore = allowed()
  fs.writeFileSync(at("newer.exe"), Buffer.concat([fs.readFileSync(program), Buffer.alloc(16)])); fs.renameSync(program, at("older.exe")); fs.copyFileSync(at("newer.exe"), program)
  const newer = digest(program), up = await script("-Update", "-Sum", newer); console.error(up.out.trim(), up.err.trim())
  same("an update puts the new program there, ends the connection, and changes neither the key nor the rights", [up.code, digest(inUse), newer !== sum, await Promise.race([server.ended, sleep(10_000)]), read(path.join(home, ".ssh", "authorized_keys")) === old, fs.readdirSync(folder), allowed() === allowedBefore || [allowedBefore, allowed()]], [0, newer, true, true, true, ["undertab.exe"], true])
  same("and the next connection uses it", (await (await connect()).tool("open", { url: url("chosen.test", "/updated") })).ok, true)

  // The browser starts again, and with it its program, on another port.
  await end(); fs.rmSync(portFile, { force: true }); browser()
  await until(() => fs.existsSync(portFile), "the host again", 60_000); await us.again()
  const later = await connect()
  const tries = [], since = Date.now()
  const again = await until(async () => { const r = await later.tool("open", { url: url("chosen.test", "/again") }); tries.push([Date.now() - since, r.ok, r.ok ? "" : r.text.slice(0, 200)]); return r.ok ? r : (await sleep(500), undefined) }, "the browser over ssh again", 100_000).catch((e) => e)
  console.error(`debug1 after the start: ${JSON.stringify(tries.slice(0, 3))} ... ${JSON.stringify(tries.at(-1))}`)
  if (again instanceof Error) {
    const fresh = await connect(), r = await fresh.tool("open", { url: url("chosen.test", "/fresh") }), s = await us.tell("status")
    console.error(`debug1 a new connection: ${r.ok} ${r.text.slice(0, 200)}; port ${read(portFile)}; hit ${hits.includes("chosen.test/again")}; status ${JSON.stringify(s).slice(0, 900)}`)
    throw again
  }
  same("after the browser has been started again, the agent is there without a question", [again.ok, await quiet()], [true, [0, 0]])

  // The way back in the browser: the user stops everybody, lets them go on, and then removes the agent, while it is connected.
  await us.tell("stop"); const halted = await later.tool("open", { url: url("chosen.test", "/halted") })
  await us.tell("resume"); const on = await until(async () => (await later.tool("open", { url: url("chosen.test", "/on") })).ok || undefined, "going on")
  same("the stop button stops it at once, and only the user lets it go on", [halted.ok, halted.error, hits.includes("chosen.test/halted"), on], [false, "stopped", false, true])
  await us.tell("removeAgent", { id: AGENT })
  const refused = await later.tool("open", { url: url("chosen.test", "/after") })
  same("the user removes the agent in Undertab: its next call is refused at once", [refused.ok, refused.error, hits.includes("chosen.test/after")], [false, "not_signed_in", false])

  // One step back on the computer, while the connection is open. Windows keeps the folder until the machine is started again.
  const removed = await script("-Remove")
  console.error(removed.out.trim(), removed.err.trim())
  same("one command shuts it, also the connection that is open", [removed.code, removed.out.startsWith("Shut: "), await Promise.race([later.ended, sleep(10_000)])], [0, true, true])
  same("the check says that all is shut, also what was in use", await check(), SHUT("there, and shut"))
  powershell(`Enable-LocalUser ${ACCOUNT}`); const opened2 = await check(); powershell(`Disable-LocalUser ${ACCOUNT}`)
  same("and that it is not when somebody opens the account again", opened2, [1, "Not shut: the account is open"])
  must("icacls.exe", [home, "/deny", "*S-1-5-32-544:(RD)", "/q"]); const unread = await check(); must("icacls.exe", [home, "/remove:d", "*S-1-5-32-544", "/q"])
  same("nor when the folder cannot be read", unread, [1, "Not shut: the folder of the account could not be read"])
  const gone = await run(SSH, ssh(), PING); console.error(`debug1 the key now: ${gone.code} ${gone.err.trim().slice(-200)}`)
  same("then the key opens nothing, and the administrator still comes in", [gone.code, gone.out, (await run(SSH, [...ssh(["-T"], os.userInfo().username, "own"), "echo in"])).out.trim()], [255, "", "in"])
  same("no key is left, no program and no right, and the account is shut", [fs.existsSync(path.join(home, ".ssh", "authorized_keys")), fs.existsSync(path.join(home, "AppData", "Roaming", "undertab", `${AGENT}.key`)), fs.existsSync(folder), rights() === before.rights, powershell(`(Get-LocalUser ${ACCOUNT}).Enabled`), powershell(`@(Get-Process -IncludeUserName | Where-Object { $_.UserName -like '*\\${ACCOUNT}' }).Count`)], [false, false, false, true, "False", "0"])
  same("the list for administrators and the settings of sshd are still as they were", [read(admins) === before.admins, read(settings) === before.settings], [true, true])
  fs.writeFileSync(mine, "made up"); const early = await script(...good)
  same("it is not added over what is left, and taking it away twice does no harm", [early.code, early.out.includes("Restart the computer"), (await script("-Remove")).code], [2, true, 0])
  report({ kind, version: read(path.join(root, "VERSION.txt")).trim(), sshd: must(SSH, ["-V"]), cases })
} catch (e) { console.error(`after: ${last}`); console.error(e); process.exitCode = 1 } finally { await end(); site.close(); site.closeAllConnections() }
process.exit()
