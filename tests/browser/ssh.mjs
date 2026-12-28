// An agent that comes over ssh to a Windows computer: Windows' own ssh server, the list of keys as scripts/windows-ssh.ps1
// writes it, and the program and the extension in a browser with a profile of its own. What the key opens, what it does
// not, and that both ways of taking it back work. Everything in it is made up. Only for a machine that is thrown away
// afterwards, as administrator.
//   BROWSER=program node ssh.mjs <vivaldi|chrome> <folder from windows-ready.ps1>
import { spawn, spawnSync } from "node:child_process"
import fs from "node:fs"
import http from "node:http"
import os from "node:os"
import path from "node:path"
import { report, sleep, until } from "./lab.mjs"
import { DEVTOOLS, ours } from "./ours.mjs"
import { mcpClient } from "./program.mjs"

if (process.platform !== "win32" || !process.env.CI) throw new Error("this is for a Windows machine that is thrown away afterwards")
const [kind, ready] = process.argv.slice(2), { LOCALAPPDATA, ProgramData, USERPROFILE } = process.env, AGENT = "build-server"
const root = path.join(LOCALAPPDATA, "Undertab", "undertab-windows"), program = path.join(root, "undertab.exe"), profile = fs.mkdtempSync(path.join(os.tmpdir(), "ssh-")), at = (name) => path.join(profile, name)
setTimeout(() => { console.error(`too long, after: ${last}`); process.exit(1) }, 540_000).unref()
const cases = {}
let last = "the start"
const same = (name, got, want) => { const pass = JSON.stringify(got) === JSON.stringify(want); cases[last = name] = { pass, got, ...(!pass && { want }) }; console.error(`${pass ? "ok    " : "WRONG "} ${name}${pass ? "" : `: ${String(JSON.stringify(got)).slice(0, 900)}`}`) }
const run = (command, args, input = "") => new Promise((ok) => {
  const child = spawn(command, args), end = setTimeout(() => child.kill(), 45_000)
  let out = "", err = ""
  child.stdout.setEncoding("utf8").on("data", (d) => { out += d }); child.stderr.setEncoding("utf8").on("data", (d) => { err += d })
  child.on("close", (code) => { clearTimeout(end); ok({ code, out, err }) })
  child.stdin.on("error", () => {}); child.stdin.end(input)
})
const must = (command, args) => { const r = spawnSync(command, args, { encoding: "utf8" }); if (r.status) throw new Error(`${command}: ${r.stdout} ${r.stderr}`); return r.stdout }
const powershell = (text) => must("powershell.exe", ["-NoProfile", "-Command", `$ErrorActionPreference='Stop'; ${text}`])
const keys = (...args) => run("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "scripts/windows-ssh.ps1", "-Agent", AGENT, ...args])

const hits = [], site = http.createServer((q, r) => { hits.push(q.url); r.writeHead(200, { "content-type": "text/html" }).end(`<title>page</title><h1>Hello from a page that is made up</h1><button id="order" onclick="fetch('/deleted')">Delete order</button>`) })
await new Promise((ok) => site.listen(0, "127.0.0.1", ok))
const url = (p) => `http://127.0.0.1:${site.address().port}${p}`

const SSH = path.join(process.env.SystemRoot, "System32", "wsl.exe"), FAR = ["-d", process.env.FAR, "-u", "root", "--exec"], far = (...args) => must(SSH, [...FAR, ...args]).trim()
const HERE = /via (\S+)/.exec(far("ip", "route", "show", "default"))[1], THERE = /inet ([\d.]+)/.exec(far("ip", "-4", "addr", "show", "eth0"))[1]
const who = `${os.userInfo().username}@${HERE}`
const ssh = (more = [], key = "agent") => [...FAR, "ssh", "-F", "/dev/null", "-i", `/root/lab/${key}`, "-o", "IdentitiesOnly=yes", "-o", "BatchMode=yes", "-o", "UserKnownHostsFile=/root/lab/known_hosts", "-o", "ConnectTimeout=10", "-o", "StrictHostKeyChecking=accept-new", ...more, who]
const PING = '{"jsonrpc":"2.0","id":1,"method":"ping"}\n', PONG = '{"jsonrpc":"2.0","id":1,"result":{}}'
const isShut = (r) => r.code === 255 && /Permission denied/.test(r.err) && r.out === ""
const connect = async () => {
  const child = spawn(SSH, ssh(["-T"])), ask = await mcpClient(child)
  return {
    names: async () => (await ask("tools/list", {})).result.tools.length,
    tool: async (name, args = {}) => { const { result } = await ask("tools/call", { name, arguments: args }), text = result.content.map((c) => c.text ?? "").join("\n"); return { ok: !result.isError, text, error: /^error: (\w+)/m.exec(text)?.[1] } },
    stop: () => new Promise((ok) => { child.once("close", ok); child.stdin.end() }),
    /** As when the other machine goes away: its program is ended, and nothing is said. */
    cut: () => child.kill(),
  }
}

const lab = { profile, origin: "chrome-extension://omomhmpchihfidiagcfhkfpokglammii/" }, portFile = path.join(LOCALAPPDATA, "undertab", "port")
const end = async () => {
  spawnSync("powershell.exe", ["-NoProfile", "-Command", `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*${path.basename(profile)}*' -and $_.ProcessId -ne $PID } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`])
  await sleep(1000)
}
try {
  powershell("if (-not (Get-Service sshd -ErrorAction SilentlyContinue)) { Add-WindowsCapability -Online -Name OpenSSH.Server~~~~0.0.1.0 | Out-Null }; Start-Service sshd; (Get-Service sshd).Status")
  far("mkdir", "-m", "700", "/root/lab"); for (const name of ["agent", "own"]) { far("ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-C", "made@up", "-f", `/root/lab/${name}`); fs.writeFileSync(at(`${name}.pub`), far("cat", `/root/lab/${name}.pub`)) }
  const publicKey = fs.readFileSync(at("agent.pub"), "utf8").trim(), ownKey = fs.readFileSync(at("own.pub"), "utf8").trim()
  fs.cpSync(ready, root, { recursive: true })
  same("the program is installed", (await run(program, ["install", "--browser", kind])).code, 0)
  fs.rmSync(portFile, { force: true })
  spawn(process.env.BROWSER, [`--user-data-dir=${profile}`, `--load-extension=${path.join(root, "extension")}`, "--do-not-de-elevate", "--no-first-run", "--no-default-browser-check", "--disable-background-mode", "--window-size=1200,800", ...DEVTOOLS, url("/user")], { stdio: "ignore" })
  await until(() => fs.existsSync(portFile), "the host", 60_000)
  const us = await ours(lab)
  await us.tell("setNewAgents", { finals: "AskFirst" })
  await until(async () => (await run(program, ["doctor"])).out.includes("ok       extension") || undefined, "the program and the extension to find each other", 30_000)

  same("without the line, the key opens nothing", isShut(await run(SSH, ssh(), PING)), true)
  for (const [name, args] of Object.entries({ "no key": [], "a key with options": ["-Key", `command="cmd" ${publicKey}`], "two lines": ["-Key", `${publicKey}\n${publicKey}`], "another program": ["-Key", publicKey, "-Program", "C:\\none.exe"] })) {
    const r = await keys(...args)
    same(`refused by the script: ${name}`, [r.code, /^Nothing was changed/.test(r.out)], [2, true])
  }
  // The line is written for cmd.exe, and in the place that the settings of sshd say from the start.
  const SHELL = "HKLM:\\SOFTWARE\\OpenSSH"
  powershell(`if (-not (Test-Path ${SHELL})) { New-Item ${SHELL} | Out-Null }; Set-ItemProperty ${SHELL} DefaultShell "$env:SystemRoot\\System32\\WindowsPowerShell\\v1.0\\powershell.exe"`)
  const shells = [await keys("-Key", publicKey)]
  powershell(`Set-ItemProperty ${SHELL} DefaultShell "$env:SystemRoot\\SysWOW64\\cmd.exe"`); shells.push(await keys("-Key", publicKey))
  powershell(`Remove-ItemProperty ${SHELL} DefaultShell; Set-ItemProperty ${SHELL} DefaultShellCommandOption "-c"`); shells.push(await keys("-Key", publicKey))
  powershell(`Remove-ItemProperty ${SHELL} DefaultShellCommandOption`)
  same("refused by the script: PowerShell, another cmd.exe, and cmd.exe without /c", shells.map((r) => [r.code, r.out.includes("only knows how to write the line for the cmd.exe of Windows")]), Array(3).fill([2, true]))

  // Both places where Windows keeps the list: for administrators, as it is from the start, and in the user's own folder.
  const settings = path.join(ProgramData, "ssh", "sshd_config"), asWas = fs.readFileSync(settings, "utf8")
  const changed = []
  for (const text of [`${asWas}\nMatch User somebody\n  AuthorizedKeysFile elsewhere\n`, `ForceCommand cmd.exe\n${asWas}`, asWas.replace(/^AuthorizedKeysFile/m, "#$&")]) { fs.writeFileSync(settings, text); changed.push(await keys("-Key", publicKey)) }
  fs.writeFileSync(settings, asWas)
  same("refused by the script: settings that keep keys elsewhere, start something else, or do not say", changed.map((r) => [r.code, r.out.includes("add the line yourself")]), Array(3).fill([2, true]))
  for (const place of ["for administrators", "in the user's folder"]) {
    const list = place === "for administrators" ? path.join(ProgramData, "ssh", "administrators_authorized_keys") : path.join(USERPROFILE, ".ssh", "authorized_keys")
    if (place !== "for administrators") { fs.writeFileSync(settings, asWas.replace(/^(Match Group administrators|[ \t]+AuthorizedKeysFile __PROGRAMDATA__.*)$/gm, "#$1")); powershell("Restart-Service sshd") }
    const added = await keys("-Key", publicKey)
    if (added.code) throw new Error(added.out)
    same(`${place}: one line is added`, [added.code, fs.readFileSync(list, "utf8").split("\n").length, fs.readFileSync(list, "utf8").includes(`--agent ${AGENT} mcp" ssh-ed25519 `)], [0, 2, true])
    const ping = await run(SSH, ssh(["-T"]), PING)
    same(`${place}: the key starts the MCP server`, [ping.out.trim(), ping.code], [PONG, 0])

    // What else one could ask for with it.
    const made = at("made.txt"), other = await run(SSH, [...ssh(["-T"]), `cmd /c echo here > ${made}`], PING)
    same(`${place}: another command is not run`, [other.out.trim(), fs.existsSync(made)], [PONG, false])
    same(`${place}: nor is one for files`, (await run(SSH, [...ssh(["-T", "-s"]), "sftp"], PING)).out.trim(), PONG)
    const terminal = await run(SSH, ssh(["-tt"]), PING), through = await run(SSH, ssh(["-W", "127.0.0.1:22"]))
    same(`${place}: there is no terminal, and no way through to the net`, [/PTY allocation request failed/.test(terminal.err), through.code !== 0 && !through.out.includes("SSH-2.0")], [true, true])

    if (place === "for administrators") {
      // The first call asks the user in the browser, as for an agent on this computer.
      const server = await connect(), first = server.tool("open", { url: url("/page") })
      same("the tools are there", await server.names(), 17)
      const knock = await until(async () => (await us.tell("status")).knocks.find((k) => k.agent === AGENT), "the question")
      same("nothing happens before the user has let it in", hits.includes("/page"), false)
      const panel = await us.page("panel.html#test"); await panel.send("Page.bringToFront")
      await panel.until("document.querySelector('.knock .allow:not(:disabled)')"); await sleep(300); await panel.tap(".knock .allow")
      const opened = await first, tab = Number(/^tab: (\d+)/m.exec(opened.text)?.[1])
      same("one press, and the agent opens and reads a page in a tab of its own", [knock.known, opened.ok, opened.text.includes("Hello from a page"), (await server.tool("read", { tab })).text.includes("Hello from a page")], [false, true, true, true])
      same("it asks first, as the user chose for new agents", (await us.tell("status")).agents.map((a) => [a.id, a.finals]), [[AGENT, "AskFirst"]])
      same("the key of the agent has not left the computer", [opened.text, ping.out, other.out].some((t) => t.includes(fs.readFileSync(path.join(process.env.APPDATA, "undertab", `${AGENT}.key`), "utf8").trim())), false)

      // What cannot be undone: the question comes here, on this computer, and only an answer given here counts.
      const deleted = () => hits.filter((h) => h === "/deleted").length, questions = async () => (await us.tell("status")).questions
      const order = { tab, selector: "#order" }, question = () => until(async () => (await questions())[0], "the question"), none = () => until(async () => !(await questions()).length, "no question")
      const answered = async (button) => {
        const call = server.tool("click", order), q = await question()
        await panel.until("document.querySelector('.asks .yes:not(:disabled)')"); await sleep(300)
        const before = deleted(); await panel.tap(`.asks ${button}`)
        const r = await call; await sleep(500)
        return [q.agent, q.text, before, r.ok, r.error ?? "", deleted()]
      }
      same("a no in the browser: it is not done", await answered(".no"), [AGENT, "Delete order", 0, false, "denied", 0])
      same("a yes in the browser: it is done, once", await answered(".yes"), [AGENT, "Delete order", 0, true, "", 1])
      // Others who can end the question. A yes that comes too late is worth nothing.
      for (const [name, how, undo, want] of [
        ["pauses the agent", () => us.tell("pauseAgent", { id: AGENT }), () => us.tell("resumeAgent", { id: AGENT }), "agent_paused"],
        ["stops all agents", () => us.tell("stop"), () => us.tell("resume"), "stopped"],
      ]) {
        const call = server.tool("click", order), q = await question()
        await how()
        const r = await call, late = await us.tell("answer", { ask: q.ask, yes: true })
        await undo(); await sleep(500)
        same(`a question, and the user ${name}: it is not done`, [r.ok, r.error, late, deleted()], [false, want, false, 1])
      }
      // The connection is cut in the middle of a question, and the agent comes back.
      const lost = await connect()
      lost.tool("click", order).catch(() => {})
      const left = await question()
      lost.cut(); await none()
      same("a question, and the connection is cut: the question goes away, and a yes is worth nothing", [await us.tell("answer", { ask: left.ask, yes: true }), deleted()], [false, 1])
      const back = await connect()
      same("the agent comes back over a new connection, and nothing is waiting", [(await back.tool("read", { tab })).ok, (await questions()).length], [true, 0])
      const retry = back.tool("click", order), fresh = await question()
      await us.tell("answer", { ask: fresh.ask, yes: false })
      same("and has to ask again", [fresh.ask !== left.ask, (await retry).error, deleted()], [true, "denied", 1])
      await back.stop()
      // The other machine is gone, and nobody says so: every packet to and from it is dropped. Only measured, not judged.
      const quiet = await connect(), silentCall = quiet.tool("click", order).catch(() => ({})), kept = await question()
      powershell(`New-NetFirewallRule -Name lab-in -DisplayName lab-in -Direction Inbound -RemoteAddress ${THERE} -Action Block -Profile Any | Out-Null; New-NetFirewallRule -Name lab-out -DisplayName lab-out -Direction Outbound -RemoteAddress ${THERE} -Action Block -Profile Any | Out-Null`)
      const reached = (await run(SSH, [...FAR, "timeout", "5", "bash", "-c", `</dev/tcp/${HERE}/22`])).code
      const seenFor = []
      for (let i = 0; i < 9; i++) { seenFor.push((await questions()).some((q) => q.ask === kept.ask)); await sleep(5000) }
      console.error(`MEASURED silent line: reached=${reached}, the question is there each 5 s: ${seenFor.map(Number).join("")}`)
      const lateYes = await us.tell("answer", { ask: kept.ask, yes: false })
      powershell("Remove-NetFirewallRule -Name lab-in, lab-out")
      const heard = await Promise.race([silentCall, sleep(40_000).then(() => ({ error: "nothing" }))])
      console.error(`MEASURED after the line is back: a no was taken=${lateYes}, the agent hears ${heard.error}, done=${deleted()}`)
      quiet.cut()

      // Taken back in the browser: the next call is refused, also over a connection that is open.
      await us.tell("removeAgent", { id: AGENT })
      const before = hits.length, next = await server.tool("open", { url: url("/after") }), read = await server.tool("read", { tab })
      same("when the user has removed the agent, its next call is refused over the same connection", [next.ok, next.error, read.ok, read.error, hits.length - before], [false, "not_signed_in", false, "not_signed_in", 0])
      await server.stop()
      const running = () => Number(powershell(`@(Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'undertab.exe' -and $_.CommandLine -like '*--agent ${AGENT} mcp*' }).Count`))
      same("nothing is left running when the connection is closed", await until(async () => running() === 0 || undefined, "the program to end", 20_000).catch(() => running()), true)
      const cut = spawn(SSH, ssh(["-T"])), gone = new Promise((ok) => cut.once("close", ok))
      cut.stdin.on("error", () => {}); cut.stdin.write(PING); await new Promise((ok) => cut.stdout.once("data", ok))
      const during = running(); must(SSH, ["--terminate", process.env.FAR]); await gone
      same("nor when the other machine stops in the middle", [during, await until(async () => running() === 0 || undefined, "the program to end", 60_000).catch(() => running())], [1, true])
      const again = await connect(), anew = await again.tool("list")
      same("and over a new one", [anew.ok, anew.error, (await us.tell("status")).agents.length], [false, "not_signed_in", 0])
      await again.stop()
    }

    // Taken back in the list of keys.
    // An editor has put its mark first and a space last. It is still the agent's line.
    fs.writeFileSync(list, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(fs.readFileSync(list, "latin1").replace(/\n$/, " \r\n"), "latin1")]))
    // Another agent comes and goes beside it. No copy is kept with the line of the first.
    const second = ["-Agent", "second", "-Key", ownKey], other2 = (...args) => run("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "scripts/windows-ssh.ps1", ...args])
    same(`${place}: two agents do not touch each other's line`, [(await other2(...second)).code, (await other2("-Agent", "second", "-Remove")).code, (await run(SSH, ssh(["-T"]), PING)).out.trim()], [0, 0, PONG])
    same(`${place}: the line is taken away`, [(await keys("-Remove")).code, fs.readFileSync(list, "utf8")], [0, ""])
    same(`${place}: and no copy has it`, [fs.existsSync(`${list}.before-undertab`), fs.existsSync(`${list}.last-undertab`)], [false, false])
    same(`${place}: then the key opens nothing`, isShut(await run(SSH, ssh(), PING)), true)
    same(`${place}: there is nothing to remove twice`, (await keys("-Remove")).code, 2)

    // Windows stopped halfway, and only the copy is there. It is not touched, whatever is asked for.
    fs.rmSync(list)
    const halfway = []
    for (const copy of [`${list}.last-undertab`, `${list}.before-undertab`]) {
      fs.writeFileSync(copy, `${ownKey}\n`)
      for (const args of [["-Remove"], ["-Key", publicKey]]) { const r = await keys(...args); halfway.push([r.code, r.out.includes("Change its name back"), fs.readFileSync(copy, "utf8") === `${ownKey}\n`, fs.existsSync(list)]) }
      fs.rmSync(copy)
    }
    same(`${place}: a copy that is all there is of the list is not deleted`, halfway, Array(4).fill([2, true, true, false]))
    // Two agents, and the line of the first is taken out by hand.
    await keys("-Key", publicKey); await other2(...second)
    fs.writeFileSync(list, fs.readFileSync(list, "latin1").split("\n").filter((l) => !l.includes(`--agent ${AGENT} `)).join("\n"), "latin1")
    const byHand = [fs.existsSync(`${list}.last-undertab`), (await keys("-Remove")).code, fs.existsSync(`${list}.last-undertab`), fs.existsSync(`${list}.before-undertab`)]
    same(`${place}: a line taken out by hand is not left in a copy either`, [byHand, (await other2("-Agent", "second", "-Remove")).code], [[true, 2, false, false], 0])

    // A list that the user has already, with a key of their own as the last line, without a line end.
    for (const name of [list, `${list}.before-undertab`, `${list}.last-undertab`]) fs.rmSync(name, { force: true })
    const before = Buffer.from(`# a line of the user's own, æ\r\n${ownKey}`), rights = () => powershell(`[IO.File]::GetAccessControl('${list}').GetSecurityDescriptorSddlForm('Access')`).trim()
    const mine = async () => (await run(SSH, [...ssh(["-T"], "own"), "echo still here"])).out.trim()
    fs.writeFileSync(list, before)
    // With rights of its own, as sshd wants them, and owned by the user.
    powershell(`icacls.exe '${list}' /inheritance:r /grant '*S-1-5-18:F' /grant '${place === "for administrators" ? "*S-1-5-32-544" : os.userInfo().username}:F' | Out-Null; icacls.exe '${list}' /setowner '${os.userInfo().username}' | Out-Null`)
    const had = rights()
    same(`${place}: the user's own key opens the computer`, await mine(), "still here")
    same(`${place}: the server sees another machine`, (await run(SSH, [...ssh(["-T"], "own"), "echo %SSH_CLIENT%"])).out.trim().split(" ")[0], THERE)
    // In a folder with signs that cmd.exe would take apart.
    const folder = at("Tom&Eve,^æ"), there = path.join(folder, "undertab.exe")
    fs.mkdirSync(folder, { recursive: true }); fs.copyFileSync(program, there)
    same(`${place}: a line is added to a list that is there`, [(await keys("-Key", publicKey, "-Program", there)).code, fs.readFileSync(list).subarray(0, before.length).equals(before), rights()], [0, true, had])
    same(`${place}: both keys work, each for its own`, [(await run(SSH, ssh(["-T"]), PING)).out.trim(), await mine()], [PONG, "still here"])
    same(`${place}: the list as it was is kept beside it`, fs.readFileSync(`${list}.before-undertab`).equals(before), true)
    // A program that has the list open keeps it from being changed over.
    const holder = spawn("powershell.exe", ["-NoProfile", "-Command", `$f=[IO.File]::Open('${list}','Open','Read','Read');'held';[void][Console]::In.ReadLine();$f.Dispose()`])
    await new Promise((ok) => holder.stdout.once("data", ok))
    const full = fs.readFileSync(list), stuck = await keys("-Remove")
    holder.stdin.end("\n"); await new Promise((ok) => holder.once("close", ok))
    same(`${place}: a list that cannot be changed is as it was, and the script says so`, [stuck.code, /^Nothing was changed/.test(stuck.out), fs.readFileSync(list).equals(full), fs.existsSync(`${list}.undertab`)], [2, true, true, false])
    // PowerShell writes UTF-16. sshd does not read that, and it is in nobody's way.
    const unread = path.join(USERPROFILE, ".ssh", "authorized_keys")
    if (place === "for administrators") { fs.mkdirSync(path.dirname(unread), { recursive: true }); fs.writeFileSync(unread, `\ufeff${publicKey}\r\n`, "utf16le") }
    same(`${place}: only the agent's line is taken away`, [(await keys("-Remove")).code, fs.readFileSync(list).equals(Buffer.concat([before, Buffer.from("\n")])), rights()], [0, true, had])
    if (place === "for administrators") fs.rmSync(unread)
    same(`${place}: no copy is kept that would let the agent in`, fs.existsSync(`${list}.last-undertab`), false)
    same(`${place}: the agent's key is shut out, the user's own is not`, [isShut(await run(SSH, ssh(), PING)), await mine()], [true, "still here"])

    // The same key on a line that somebody wrote by hand would open more than Undertab.
    fs.appendFileSync(list, `${publicKey}\n`)
    const twice = await keys("-Key", publicKey)
    same(`${place}: a key that is there already is refused`, [twice.code, twice.out.includes("could open more than Undertab")], [2, true])
    fs.appendFileSync(list, `restrict,command="${program} --agent ${AGENT} mcp" ${publicKey.split(" ").slice(0, 2).join(" ")} undertab-${AGENT}\n`)
    const half = await keys("-Remove")
    same(`${place}: it does not say that a key is shut out when another line still lets it in`, [half.code, half.out.includes("can still open this computer"), fs.readFileSync(list, "utf8").includes("restrict,")], [1, true, false])
    for (const name of [list, `${list}.before-undertab`, `${list}.last-undertab`]) fs.rmSync(name, { force: true })
  }
  report({ kind, version: fs.readFileSync(path.join(root, "VERSION.txt"), "utf8").trim(), sshd: far("ssh", "-V"), cases })
} catch (e) { console.error(`after: ${last}`); console.error(e); process.exitCode = 1 } finally { await end(); site.close(); site.closeAllConnections() }
process.exit()
