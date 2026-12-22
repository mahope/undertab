// Throwaway probe: one browse version against one empty Vivaldi profile on its own X display.
// node probe.mjs <version> <func|perf>     Prints one JSON line per test.
import { spawn, spawnSync, execSync } from "node:child_process"
import http from "node:http"
import fs from "node:fs"
import path from "node:path"

const [version, mode] = process.argv.slice(2)
const P = `${process.env.HOME}/p`
const CHROME = process.argv[4] === "chrome"
const slot = { "0.1.5a": 0, "0.1.5b": 1, "0.5.1a": 2, "0.5.1b": 3, "0.1.5perf": 0, "0.5.1perf": 1, "0.1.5boot": 0, "0.5.1boot": 1, "0.5.1gate": 2 }[version + mode] + (CHROME ? 4 : 0)
const cfg = { port: [19988, 19990, 19991, 19992, 19993, 19994, 19995, 19996][slot], dbg: 9401 + slot, disp: 91 + slot, site: 4601 + slot }
const HOME = `${P}/home-${version}${mode}${slot}`
const PROFILE = `${P}/profile-${version}${mode}${slot}`
const BIN = `${P}/b${version}/node_modules/@opencode/browse-linux-x64/bin/browse`
const EXT = `${P}/x${version}${mode}${slot}`
const ENV = { PATH: `${P}/stub:${process.env.PATH}`, HOME, DISPLAY: `:${cfg.disp}`, OPENCODE_BROWSER_PORT: String(cfg.port), OPENCODE_BROWSER_AUTO_UPDATE: "off" }
let step = "start"
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const out = (test, data) => console.log(JSON.stringify({ version, browser: CHROME ? "chrome" : "vivaldi", test, ...data }))
const deadline = setTimeout(() => { out("ABORT", { why: "probe deadline", at: step }); cleanup(); process.exit(2) }, mode === "boot" ? 30_000 : 75_000)

// --- fixture site -------------------------------------------------------------------------------------------------
const lib = (f) => fs.readFileSync(`${P}/lib/node_modules/${f}`)
const reactPage = `<!doctype html><title>react</title><div id=root></div><script src=/react.js></script><script src=/react-dom.js></script>
<script>const e=React.createElement;function App(){const[v,s]=React.useState("");const[t,u]=React.useState("");
return e("form",{onSubmit:x=>{x.preventDefault();u(v)}},e("input",{id:"f","aria-label":"Name",value:v,onChange:x=>s(x.target.value)}),e("button",{id:"b"},"Send"),e("p",{id:"state"},v),e("p",{id:"sent"},t))}
ReactDOM.createRoot(document.getElementById("root")).render(e(App));</script>`
const ngPage = `<!doctype html><title>ng</title><body ng-app ng-init="v=''"><script src=/angular.js></script><input id=f aria-label=Name ng-model=v><p id=state>{{v}}</p>`
const userPage = `<!doctype html><title>USER TAB</title><input id=u autofocus><script>window.log=[];
for(const n of ["blur","focus"])addEventListener(n,()=>log.push(n));document.addEventListener("visibilitychange",()=>log.push(document.visibilityState));</script>`
const popupPage = `<!doctype html><title>popup</title><p>blood-popup-fixture</p><input id=f type=text aria-label=Name><p id=state></p><button id=b onclick="document.getElementById('hit').textContent='hit'">Go</button><p id=hit></p><script>f.oninput=()=>state.textContent=f.value</script>`
const big = `<!doctype html><title>big</title><h1>Orders</h1><input id=f aria-label=Search><button id=b onclick="this.dataset.n=(+this.dataset.n||0)+1">Go</button><table>${Array.from({ length: 300 }, (_, i) => `<tr><td>Order ${i}<td><a href="#${i}">Open ${i}</a><td><button>Edit ${i}</button>`).join("")}</table>`
const site = http.createServer((q, r) => {
  const u = q.url.split("?")[0]
  const send = (t, b) => r.writeHead(200, { "content-type": t, "access-control-allow-origin": "*" }).end(b)
  if (u === "/react.js") return send("text/javascript", lib("react/umd/react.production.min.js"))
  if (u === "/react-dom.js") return send("text/javascript", lib("react-dom/umd/react-dom.production.min.js"))
  if (u === "/angular.js") return send("text/javascript", lib("angular/angular.min.js"))
  if (u === "/secret") return send("text/plain", "account-balance-42")
  send("text/html; charset=utf-8", { "/react": reactPage, "/ng": ngPage, "/user": userPage, "/popup": popupPage, "/big": big }[u] ?? "<title>x</title>ok")
}).listen(cfg.site)
const S = `http://localhost:${cfg.site}`

// --- processes ----------------------------------------------------------------------------------------------------
let xvfb, wm, chrome
const cleanup = () => { for (const c of [chrome, wm, xvfb]) try { process.kill(-c.pid, "SIGKILL") } catch {} ; spawnSync(BIN, ["stop"], { env: ENV, timeout: 5000 }) }
const start = (cmd, args) => spawn(cmd, args, { env: ENV, detached: true, stdio: "ignore" })
function launch(url, ext = true) {
  for (const l of ["SingletonLock", "SingletonSocket", "SingletonCookie"]) fs.rmSync(path.join(PROFILE, l), { force: true })
  const exts = [EXT, `${P}/popup-ext${slot}`]
  chrome = start(CHROME ? `${P}/chrome-linux64/chrome` : "vivaldi", [...(CHROME ? ["--no-sandbox"] : []), `--user-data-dir=${PROFILE}`, ...(ext ? [`--load-extension=${exts.join(",")}`] : []), "--no-first-run", "--no-default-browser-check",
    "--password-store=basic", `--remote-debugging-port=${cfg.dbg}`, "--window-size=1400,900", url])
}
const J = async (u, o) => (await fetch(u, { signal: AbortSignal.timeout(3000), ...o })).json()
const targets = () => J(`http://127.0.0.1:${cfg.dbg}/json/list`)
async function until(f, ms = 20000, step = 100) { const t = Date.now(); while (Date.now() - t < ms) { try { const v = await f(); if (v) return v } catch {} await sleep(step) } throw new Error("timeout: " + f.toString().slice(0, 90)) }
async function cdp(target, expression) {
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((r, x) => { ws.onopen = r; ws.onerror = x })
  const p = new Promise((r) => { ws.onmessage = (m) => r(JSON.parse(m.data)) })
  ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true } }))
  const a = await Promise.race([p, sleep(2500).then(() => { throw new Error("cdp timeout") })]); ws.close(); return a.result?.result?.value
}
const token = () => fs.readFileSync(`${HOME}/.local/share/browse/relay-token`, "utf8").trim()
async function call(name, args, { pid, timeout = 30000 } = {}) {
  const t = performance.now()
  const h = { authorization: `Bearer ${token()}`, "content-type": "application/json", ...(pid ? { "opencode-browser-client-pid": String(pid) } : {}) }
  let ok = false, text = ""
  try {
    const r = await fetch(`http://127.0.0.1:${cfg.port}/tools/call`, { method: "POST", headers: h, body: JSON.stringify({ name, arguments: args }), signal: AbortSignal.timeout(timeout) })
    const b = await r.json(); ok = r.ok && !b.isError; text = b.error ?? (b.content ?? []).map((c) => c.text ?? `[${c.type}]`).join("\n")
  } catch (e) { text = "CLIENT " + (e.cause?.code ?? e.name) }
  return { ok, text, ms: Math.round((performance.now() - t) * 10) / 10 }
}
const open = async (u) => { const r = await call("navigate", { url: u }); if (!r.ok) throw new Error("open: " + r.text.slice(0, 200)); return JSON.parse(r.text.split("\nWarning")[0]).tab }
const ev = async (tab, expression) => { const r = await call("eval", { tab, expression, world: "main" }); try { const v = JSON.parse(r.text.split("\nWarning")[0]); return v && typeof v === "object" && "value" in v ? v.value : typeof v === "object" ? "RAW " + r.text.slice(0, 160) : v } catch { return r.ok ? r.text : "ERR " + r.text.slice(0, 160) } }
const state = (tab) => ev(tab, "document.querySelector('#state').textContent")
const short = (r) => ({ ok: r.ok, ms: r.ms, text: r.text.slice(0, 230) })
const connected = () => spawnSync(BIN, ["status"], { env: ENV, encoding: "utf8", timeout: 8000 }).stdout?.includes("Extension: connected")

function extension() {
  fs.rmSync(EXT, { recursive: true, force: true }); fs.cpSync(`${P}/e${version}`, EXT, { recursive: true })
  const m = JSON.parse(fs.readFileSync(`${EXT}/manifest.json`)); m.key = JSON.parse(fs.readFileSync(`${P}/manifest-key.json`)).key
  fs.writeFileSync(`${EXT}/manifest.json`, JSON.stringify(m))
  const pe = `${P}/popup-ext-src`; const pd = `${P}/popup-ext${slot}`
  fs.mkdirSync(pd, { recursive: true }); for (const f of fs.readdirSync(pe)) fs.copyFileSync(`${pe}/${f}`, `${pd}/${f}`)
}
async function boot() {
  for (const d of [HOME, PROFILE]) fs.rmSync(d, { recursive: true, force: true })
  fs.mkdirSync(HOME, { recursive: true }); fs.mkdirSync(`${PROFILE}/Default`, { recursive: true })
  fs.writeFileSync(`${PROFILE}/Default/Preferences`, JSON.stringify({ extensions: { ui: { developer_mode: true } } }))
  extension()
  xvfb = start("Xvfb", [`:${cfg.disp}`, "-screen", "0", "1440x960x24"]); await sleep(500); wm = start("fluxbox", [])
  step = "launch"; launch(`${S}/user`)
  await until(async () => (await targets()).find((t) => t.title === "USER TAB"))
  step = "extension id"; const id = await until(async () => (await targets()).map((t) => /chrome-extension:\/\/(afeafocngkodbmaipcngoamamfmekgfo)/.exec(t.url)?.[1]).find(Boolean), 15000)
  step = "pair code"; const pair = spawn(BIN, ["pair", "--wait-seconds", "25"], { env: ENV }); let text = ""; pair.stdout.on("data", (d) => (text += d)); pair.stderr.on("data", (d) => (text += d))
  const code = await until(() => /([0-9A-Z]{4}-[0-9A-Z]{4})/.exec(text)?.[1])
  step = "settings page"; await sleep(2500); await fetch(`http://127.0.0.1:${cfg.dbg}/json/new?${encodeURIComponent(`chrome-extension://${id}/settings.html`)}`, { method: "PUT", signal: AbortSignal.timeout(5000) })
  const page = await until(async () => (await targets()).find((t) => t.type === "page" && t.url.includes("settings.html")))
  step = "form"; await sleep(2000)
  await until(() => cdp(page, `(()=>{if(document.querySelector("form.relay-form"))return true;document.querySelector("button.advanced-toggle[aria-expanded=false]")?.click();return false})()`), 15000, 300)
  const submitted = await cdp(page, `(()=>{const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set,fill=(i,v)=>{set.call(i,v);i.dispatchEvent(new Event("input",{bubbles:true}))};
    const f=document.querySelector("form.relay-form"),i=[...f.querySelectorAll("input")],c=i.find(x=>x.placeholder==="XXXX-XXXX"),a=i.find(x=>x!==c);fill(a,"localhost:${cfg.port}");fill(c,"${code}");f.requestSubmit();return "ok"})()`)
  step = "connect " + submitted; await until(connected, 20000, 300)
  await fetch(`http://127.0.0.1:${cfg.dbg}/json/close/${page.id}`, { signal: AbortSignal.timeout(5000) })
  for (const t of (await targets()).filter((t) => t.url.includes("onboarding.html"))) await fetch(`http://127.0.0.1:${cfg.dbg}/json/close/${t.id}`, { signal: AbortSignal.timeout(5000) })
  const mine = (await targets()).find((t) => t.title === "USER TAB")
  await fetch(`http://127.0.0.1:${cfg.dbg}/json/activate/${mine.id}`, { signal: AbortSignal.timeout(5000) }); await sleep(500)
  execSync("xdotool mousemove 700 500 click 1", { env: ENV }); await cdp(mine, "document.querySelector('#u').focus();log.length=0"); execSync("xdotool type --delay 5 before-", { env: ENV })
  out("boot", { submitted })
}
const user = async () => cdp((await targets()).find((t) => t.title === "USER TAB"), "JSON.stringify({log,vis:document.visibilityState,focus:document.hasFocus(),typed:document.querySelector('#u').value})")
const activeWin = () => { try { return execSync("xdotool getactivewindow getwindowname", { env: ENV, encoding: "utf8" }).trim() } catch { return "?" } }

// --- functional tests ----------------------------------------------------------------------------------------------
async function func() {
  if (mode === "b") return partB()
  const before = { user: await user(), win: activeWin() }
  const tabs = await Promise.all([0, 1, 2, 3].map(() => open(`${S}/react`)))
  let bad = [], errors = []
  for (let round = 0; round < 4; round++) {
    const want = tabs.map((_, i) => `agent${i}-round${round}-abcdefghij`)
    const human = spawn("xdotool", ["type", "--delay", "40", `user${round}-`], { env: ENV })
    const rs = await Promise.all(tabs.map(async (tab, i) => { await call("fill", { tab, selector: "#f", value: "" }); return call("type", { tab, selector: "#f", text: want[i] }) }))
    rs.forEach((r) => r.ok || errors.push(r.text.slice(0, 160)))
    if (round === 0) out("raw eval", { text: (await call("eval", { tab: tabs[0], expression: "document.querySelector('#state').textContent", world: "main" })).text.slice(0, 200) })
    const got = await Promise.all(tabs.map(state)); got.forEach((g, i) => g === want[i] || bad.push({ want: want[i], got: g }))
  }
  execSync("xdotool type --delay 5 after", { env: ENV })
  out("T1 four agents type at once", { rounds: 16, wrong: bad.length, sample: bad.slice(0, 3), errors: errors.slice(0, 2) })
  // press without a target goes to whatever is focused: must stay in its own tab
  await Promise.all(tabs.map((tab, i) => call("press", { tab, key: String(i) })))
  const tails = await Promise.all(tabs.map(state)); out("T1b untargeted key press", { wrong: tails.filter((t, i) => !String(t).endsWith(String(i))).length, tails })

  const f = await call("fill", { tab: tabs[0], selector: "#f", value: "Åse Ærø", submit: true }); const sent = await ev(tabs[0], "document.querySelector('#sent').textContent")
  const ng = await open(`${S}/ng`); await call("fill", { tab: ng, selector: "#f", value: "Åse Ærø" })
  out("T2 fill updates framework state", { fill: f.ok, react: await state(tabs[0]), submitted: sent, angularjs: await state(ng) })

  step = "a2"
  const dead = spawnSync("true").pid
  const [withPid, noPid, livePid] = await Promise.all([call("wait_for", { tab: tabs[1], ms: 6000 }, { pid: dead }), call("wait_for", { tab: tabs[2], ms: 6000 }), call("wait_for", { tab: tabs[3], ms: 6000 }, { pid: process.pid })])
  out("T3 6 s call, relay cannot see client pid", { invisiblePid: short(withPid), noPidHeader: short(noPid), livePid: short(livePid) })

  const shots = []; for (let i = 0; i < 3; i++) shots.push(await call("screenshot", { tab: tabs[i] }))
  out("T4 background screenshots", { shots: shots.map((s) => ({ ok: s.ok, ms: s.ms, text: s.ok ? "" : s.text.slice(0, 160) })) })

  // Another extension opens its own frame over the page when the field gets focus (password manager behaviour).
  const pop = await open(`${S}/popup`)
  const pf = await call("fill", { tab: pop, selector: "#f", value: "hello" }); const ps = await state(pop)
  const pc = await call("click", { tab: pop, selector: "#b" }); const esc = await call("press", { tab: pop, key: "Escape" }); const pc2 = await call("click", { tab: pop, selector: "#b" }); const psn = await call("snapshot", { tab: pop })
  out("T5 other extension's popup", { fill: short(pf), state: ps, click: short(pc), escape: short(esc), clickAfterEscape: short(pc2), snapshot: { ok: psn.ok, text: psn.text.slice(0, 90) } })

  // Policy: is there anything between an agent and a site it should not touch, and is it recorded?
  const bounded = JSON.parse((await call("navigate", { url: `${S}/x`, allowedOrigins: [`http://localhost:${cfg.site}`] })).text.split("\nWarning")[0]).tab
  const nav = await call("navigate", { tab: bounded, url: `http://127.0.0.1:${cfg.site}/secret` })
  const leak = await ev(bounded, `fetch("http://127.0.0.1:${cfg.site}/secret").then(r=>r.text())`)
  const other = await call("eval", { tab: tabs[0], expression: "document.title" }, {})
  const logFile = `${HOME}/.local/state/browse/logs/relay.log`; const log = fs.existsSync(logFile) ? fs.readFileSync(logFile, "utf8") : ""
  out("T6 policy and audit", { navigateOutside: short(nav), fetchOutside: leak, anyClientDrivesAnyTab: other.ok, navigateLogged: log.includes("/react"), logEvents: [...new Set([...log.matchAll(/"event":"([^"]+)"/g)].map((m) => m[1]))].slice(0, 25) })

  const all = [...tabs, ng, pop, bounded]; const pagesBefore = (await targets()).filter((t) => t.type === "page" && t.url.startsWith(S)).length
  for (const tab of all) await call("tabs", { action: "close", tab }); await sleep(500)
  const left = (await targets()).filter((t) => t.type === "page").map((t) => t.url.slice(0, 70))
  out("T7 closing every agent tab", { pagesBefore, left })
  out("T8 user's tab and window", { before, after: { user: await user(), win: activeWin() } })

}

async function partB() {
  // Browser killed in the middle of a call, then started again on the same profile.
  const k = await open(`${S}/react`); const pend = call("wait_for", { tab: k, ms: 8000 }); await sleep(700); const t0 = Date.now()
  process.kill(-chrome.pid, "SIGKILL"); spawnSync("pkill", ["-9", "-f", `user-data-dir=${PROFILE}`]); const cut = await pend; const cutMs = Date.now() - t0
  const down = await call("navigate", { url: `${S}/react` }, { timeout: 12000 })
  const t1 = Date.now(); launch(`${S}/user`); let back = "never"; let r2
  try { await until(async () => (r2 = await call("navigate", { url: `${S}/react` }, { timeout: 8000 })).ok, 25000, 250); back = Date.now() - t1 } catch {}
  const old = await call("eval", { tab: k, expression: "1" })
  out("T9 browser killed mid-call", { cut: short(cut), noticedAfterMs: cutMs, whileDown: short(down), usableAfterRestartMs: back, oldTab: short(old) })

  // Computer sleep: browser and relay stop for 12 s in the middle of a call.
  const z = await open(`${S}/react`); const zp = call("wait_for", { tab: z, ms: 4000 }); await sleep(500)
  const relay = spawnSync("pgrep", ["-f", BIN], { encoding: "utf8" }).stdout.trim().split("\n").filter(Boolean); const br = spawnSync("pgrep", ["-f", `user-data-dir=${PROFILE}|vivaldi.*${PROFILE}`], { encoding: "utf8" }).stdout.trim().split("\n").filter(Boolean)
  const sig = (s) => { for (const p of [...relay, ...br]) try { process.kill(+p, s) } catch {} }
  sig("SIGSTOP"); await sleep(12000); sig("SIGCONT"); const t2 = Date.now(); const zr = await zp; const zn = await call("fill", { tab: z, selector: "#f", value: "awake" })
  out("T10 12 s sleep mid-call", { call: short(zr), nextCall: short(zn), state: await state(z), usableAfterWakeMs: Date.now() - t2 })
}

async function gate() {
  const audit = `${P}/audit.jsonl`; fs.rmSync(audit, { force: true })
  const g = spawn("python3", [`${process.env.HOME}/gate.py`, String(cfg.port), `${HOME}/.local/share/browse/relay-token`, "4990", audit], { stdio: "inherit" })
  await until(() => fetch("http://127.0.0.1:4990/", { method: "POST", body: "{}" }).then((r) => r.status === 401), 5000)
  const via = async (key, name, args) => { const t = performance.now(); const r = await (await fetch("http://127.0.0.1:4990/call", { method: "POST", headers: { "x-agent-key": key }, body: JSON.stringify({ name, arguments: args }) })).json(); return { ...r, total: Math.round((performance.now() - t) * 10) / 10 } }
  const user_ = (o) => fetch("http://127.0.0.1:4990/user", { method: "POST", body: JSON.stringify(o) })
  const W = "key-writer", R = "key-reader", tabOf = (r) => { if (!r.ok) throw new Error(r.text); return JSON.parse(r.text.split("\nWarning")[0]).tab }
  const tabs = []; for (let i = 0; i < 4; i++) tabs.push(tabOf(await via(W, "navigate", { url: `${S}/react` })))
  let wrong = 0; const n0 = JSON.parse(await user()).typed
  for (let round = 0; round < 4; round++) {
    spawn("xdotool", ["type", "--delay", "40", `user${round}-`], { env: ENV })
    const want = tabs.map((_, i) => `Åse ${i}-${round} 😀 langtekst`); await Promise.all(tabs.map((tab, i) => via(W, "fill", { tab, selector: "#f", value: want[i] })))
    ;(await Promise.all(tabs.map(state))).forEach((g, i) => g === want[i] || wrong++); await sleep(400)
  }
  out("G1 in-page text entry, four agents plus the user", { fills: 16, wrong, user: { before: n0, after: JSON.parse(await user()) } })
  const long = await via(W, "wait_for", { tab: tabs[0], ms: 8000 }); out("G2 8 s call without a pid", { ok: long.ok, ms: long.total })
  const send = await via(W, "click", { tab: tabs[0], selector: "#b" }); await user_({ do: "approve", agent: "writer", label: "Send" }); const send2 = await via(W, "click", { tab: tabs[0], selector: "#b" })
  const readerTab = tabOf(await via(R, "navigate", { url: `${S}/react` }))
  const drift = tabOf(await via(W, "navigate", { url: `${S}/x` })); await call("eval", { tab: drift, expression: `location.href="http://bank.localhost:${cfg.site}/secret"`, world: "main" }); await sleep(800)
  out("G3 decisions", { bank: (await via(W, "navigate", { url: `http://bank.localhost:${cfg.site}/secret` })).text, unlisted: (await via(W, "navigate", { url: "https://example.com" })).text, redirectedToBank: (await via(W, "snapshot", { tab: drift })).text,
    readerWrites: (await via(R, "fill", { tab: readerTab, selector: "#f", value: "x" })).text, othersTab: (await via(R, "snapshot", { tab: tabs[0] })).text, evalOffered: (await via(W, "eval", { tab: tabs[0], expression: "document.cookie" })).text, sendBefore: send.text, sendAfterApproval: send2.ok, sent: await ev(tabs[0], "document.querySelector('#sent').textContent") })
  const med = async (f) => { const a = []; for (let i = 0; i < 30; i++) a.push(await f(i)); return a.sort((x, y) => x - y)[15] }
  out("G4 cost per call, ms p50", { snapshotDirect: await med(async () => (await call("snapshot", { tab: tabs[1] })).ms), snapshotGate: await med(async () => (await via(W, "snapshot", { tab: tabs[1] })).total),
    fillDebuggerDirect: await med(async (i) => (await call("fill", { tab: tabs[1], selector: "#f", value: "abcdefghijklmnopqr" + (10 + i) })).ms), fillInPageGate: await med(async (i) => (await via(W, "fill", { tab: tabs[1], selector: "#f", value: "abcdefghijklmnopqr" + (10 + i) })).total) })
  const direct = await call("navigate", { url: `http://bank.localhost:${cfg.site}/secret` })
  await user_({ do: "stop" }); const stopped = await via(W, "snapshot", { tab: tabs[0] }); const log = fs.readFileSync(audit, "utf8")
  out("G5 stop, audit, way around", { stopped: stopped.text, auditLines: log.trim().split("\n").length, auditHasTypedText: log.includes("langtekst"), example: JSON.parse(log.trim().split("\n").find((l) => l.includes('"fill"'))), withRelayTokenBankOpens: direct.ok })
  g.kill()
}

// --- cost ------------------------------------------------------------------------------------------------------------
const pss = (pids) => Math.round(pids.reduce((s, p) => { try { return s + +/^Pss:\s+(\d+)/m.exec(execSync(`sudo cat /proc/${p}/smaps_rollup`, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }))[1] } catch { return s } }, 0) / 1024)
const tree = () => execSync("ps -eo pid,pgid", { encoding: "utf8" }).split("\n").map((l) => l.trim().split(/\s+/)).filter((x) => x[1] === String(chrome.pid)).map((x) => x[0])
async function perf() {
  const relayPids = () => spawnSync("pgrep", ["-f", BIN], { encoding: "utf8" }).stdout.trim().split("\n").filter(Boolean)
  await sleep(4000); const idle = { browserMb: pss(tree()), relayMb: pss(relayPids()) }
  const tab = await open(`${S}/big`); const m = {}
  const run = async (name, f, n = 10) => { const a = []; let bad = 0; for (let i = 0; i < n; i++) { const r = await f(i); r.ok || bad++; a.push(r.ms) } a.sort((x, y) => x - y); m[name] = { p50: a[n >> 1], max: a[n - 1], bad }; out("op " + name, m[name]) }
  await run("eval", () => call("eval", { tab, expression: "1" })); await run("snapshot", () => call("snapshot", { tab })); await run("click", () => call("click", { tab, selector: "#b" }))
  await run("fill 20 chars", (i) => call("fill", { tab, selector: "#f", value: "abcdefghijklmnopqr" + (10 + i) })); await run("screenshot", () => call("screenshot", { tab }), 10)
  await run("navigate", () => call("navigate", { tab, url: `${S}/react` }), 10)
  for (let i = 0; i < 9; i++) await open(`${S}/big`); await sleep(3000); const ten = { browserMb: pss(tree()), relayMb: pss(relayPids()) }
  execSync(`import -window root ${P}/shot-${version}.png`, { env: ENV })
  out("perf", { ms: m, idle, tenAgentTabs: ten })
  // Same browser without the extension, for the extension's own cost.
  process.kill(-chrome.pid, "SIGKILL"); await sleep(1500); fs.rmSync(PROFILE, { recursive: true, force: true }); launch(`${S}/user`, false)
  await until(async () => (await targets()).find((t) => t.title === "USER TAB")); await sleep(5000); out("ram without extension", { browserMb: pss(tree()) })
}
try { await boot(); if (mode !== "boot") await (mode === "perf" ? perf() : mode === "gate" ? gate() : func()) } catch (e) { out("CRASH", { error: String(e.stack ?? e).slice(0, 700), targets: await targets().then((t) => t.map((x) => x.type + " " + x.url.slice(0, 80)), () => "none") }) }
clearTimeout(deadline); cleanup(); process.exit(0)
