// Where does each way of entering text land when the user is typing in another tab?
// node routes.mjs <vivaldi|chrome> <slot>
import { spawn, execSync } from "node:child_process"
import http from "node:http"
import fs from "node:fs"
const [kind, slot] = [process.argv[2], Number(process.argv[3])], layout = process.argv[4] ?? 'tab'
const P = `${process.env.HOME}/p`, port = 9500 + slot, disp = `:${70 + slot}`, site = 4700 + slot, S = `http://localhost:${site}`
const env = { ...process.env, DISPLAY: disp, HOME: `${P}/rh${slot}`, PATH: `${P}/stub:${process.env.PATH}` }
fs.rmSync(`${P}/rp${slot}`, { recursive: true, force: true }); fs.mkdirSync(env.HOME, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), o = { env, detached: true, stdio: "ignore" }
const kids = []; const run = (c, a) => { const k = spawn(c, a, o); kids.push(k); return k }
const stop = (c) => { for (const k of kids) try { process.kill(-k.pid, "SIGKILL") } catch {}; process.exit(c) }
setTimeout(() => { console.log(kind, "ABORT"); stop(2) }, 45000)
const lib = (f) => fs.readFileSync(`${P}/lib/node_modules/${f}`)
http.createServer((q, r) => {
  const js = { "/r.js": "react/umd/react.production.min.js", "/d.js": "react-dom/umd/react-dom.production.min.js" }[q.url]
  if (js) return r.writeHead(200, { "content-type": "text/javascript" }).end(lib(js))
  r.writeHead(200, { "content-type": "text/html" }).end(q.url === "/user" ? "<title>USER</title><input id=f autofocus>" : `<title>AGENT</title><div id=root></div><script src=/r.js></script><script src=/d.js></script><script>const e=React.createElement;function A(){const[v,s]=React.useState("");return e("div",null,e("input",{id:"f",value:v,onChange:x=>s(x.target.value)}),e("p",{id:"state"},v),e("button",{id:"b",onClick:()=>{window.hits=(window.hits||0)+1}},"Go"))}ReactDOM.createRoot(root).render(e(A))</script>`)
}).listen(site)
run("Xvfb", [disp, "-screen", "0", "1440x960x24"]); await sleep(400); run("fluxbox", [])
const bin = kind === "vivaldi" ? "vivaldi" : `${P}/chrome-linux64/chrome`
run(bin, [`--user-data-dir=${P}/rp${slot}`, "--no-first-run", "--no-default-browser-check", "--password-store=basic", ...(kind === "chrome" ? ["--no-sandbox"] : []), `--remote-debugging-port=${port}`, "--window-size=1400,900", `${S}/user`])
const J = async (p, m = "GET") => (await fetch(`http://127.0.0.1:${port}${p}`, { method: m, signal: AbortSignal.timeout(3000) })).json()
const find = async (t) => { for (let i = 0; i < 60; i++) { const x = await J("/json/list").then((l) => l.find((x) => x.title === t), () => 0); if (x) return x; await sleep(250) } throw new Error("no " + t) }
const user = await find("USER"); await sleep(2500)
const bg = await J("/json/version").then(async (v) => { const w = new WebSocket(v.webSocketDebuggerUrl); await new Promise((r) => (w.onopen = r)); w.send(JSON.stringify({ id: 1, method: "Target.createTarget", params: { url: `${S}/agent`, background: true, ...(layout === 'tab' ? {} : { newWindow: true }) } })); await new Promise((r) => (w.onmessage = r)); w.close(); return find("AGENT") })
const link = async (t) => { const w = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (w.onopen = r)); let n = 0; const wait = new Map(); w.onmessage = (m) => { const d = JSON.parse(m.data); wait.get(d.id)?.(d) }
  const send = (method, params = {}) => new Promise((r) => { const id = ++n; wait.set(id, r); w.send(JSON.stringify({ id, method, params })); setTimeout(() => r({ error: { message: "timeout" } }), 4000) })
  return { send, js: async (e) => (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result?.result?.value } }
const U = await link(user), A = await link(bg)
const front = () => { try { return execSync("xdotool getactivewindow getwindowname", { env, encoding: "utf8" }).trim() } catch { return "?" } }
if (layout !== "tab") console.log(JSON.stringify({ kind, layout, frontAfterAgentWindowOpened: front() }))
if (layout !== "tab") { try { execSync("xdotool search --name USER windowactivate --sync", { env, timeout: 3000 }) } catch {} }
if (layout === "two") { await A.send("Runtime.evaluate", { expression: "window.open('/second','_blank')", userGesture: true }); await sleep(1500) }
if (layout === "tab") execSync("xdotool mousemove 700 500 click 1", { env }); await U.js("f.focus()"); await sleep(1500)
const keys = async (c, t) => { for (const k of t) { await c.send("Input.dispatchKeyEvent", { type: "keyDown", text: k, key: k }); await c.send("Input.dispatchKeyEvent", { type: "keyUp", key: k }) } }
const setter = (t) => `(()=>{const i=document.querySelector('#f');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,${JSON.stringify(t)});i.dispatchEvent(new InputEvent('input',{bubbles:true,data:${JSON.stringify(t)},inputType:'insertText'}));i.dispatchEvent(new Event('change',{bubbles:true}))})()`
const ways = {
  "key events": () => keys(A, "key"),
  "Input.insertText": () => A.send("Input.insertText", { text: "ins" }),
  "key events + focus emulation": async () => { await A.send("Emulation.setFocusEmulationEnabled", { enabled: true }); await A.js("f.focus()"); await keys(A, "emu") },
  "insertText + focus emulation": async () => { await A.send("Emulation.setFocusEmulationEnabled", { enabled: true }); await A.js("f.focus()"); await A.send("Input.insertText", { text: "ien" }) },
  "native setter + events": () => A.js(setter("dom")),
  "execCommand insertText": () => A.js("f.focus();document.execCommand('insertText',false,'exe')"),
}
for (const [name, go] of Object.entries(ways)) {
  await U.js("f.value='';f.focus()"); await A.js(setter("")); await A.js("f.focus()"); await go(); await sleep(250)
  console.log(JSON.stringify({ kind, layout, way: name, agentState: await A.js("document.querySelector('#state').textContent"), userField: await U.js("f.value"), userFocus: await U.js("document.hasFocus()") }))
}
const b = JSON.parse(await A.js("JSON.stringify((r=>({x:r.x+5,y:r.y+5}))(document.querySelector('#b').getBoundingClientRect()))"))
for (const type of ["mousePressed", "mouseReleased"]) await A.send("Input.dispatchMouseEvent", { type, ...b, button: "left", clickCount: 1 })
await sleep(300); console.log(JSON.stringify({ kind, layout, way: "mouse click", agentHits: await A.js("window.hits||0"), userFocus: await U.js("document.hasFocus()"), userVisible: await U.js("document.visibilityState"), agentVisible: await A.js("document.visibilityState"), front: front() }))
stop(0)
