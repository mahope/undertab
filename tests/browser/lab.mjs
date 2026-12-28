// One throwaway browser on its own virtual display: test site, host registration, agents, typing user.
// On a computer that somebody uses (`PLAIN`) it is a window on their screen instead, and nobody types.
import { execFileSync, spawn } from "node:child_process"
import { createHash } from "node:crypto"
import fs from "node:fs"
import http from "node:http"
import os from "node:os"
import path from "node:path"
import { Agent } from "../client.mjs"
import { connect, HOST, ORIGIN } from "../host.mjs"
import { falseHost } from "./false-host.mjs"
import { pages } from "./pages.mjs"

const root = path.resolve(import.meta.dirname, "../.."), windows = process.platform === "win32"
/** No display of our own, so no key is pressed and no pointer moved: they would be the user's. */
export const PLAIN = windows || !!process.env.LAB_PLAIN
/** How many times longer than usual a test may take before it is given up, on a busy machine. */
export const SLOWER = Number(process.env.SLOWER ?? 1)
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
export async function until(check, what, ms = 20_000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) { const v = await check(); if (v) return v }
  throw new Error(`timed out waiting for ${what}`)
}

const BROWSERS = {
  vivaldi: { program: process.env.VIVALDI ?? "vivaldi", display: 71 },
  chrome: { program: process.env.CHROME_FOR_TESTING ?? "chrome", display: 72 },
}

/**
 * `where` is "profile" for a profile folder named on the command line, or "home" for the browser's
 * default one inside a temporary home folder. The host is registered in the same folder. `args` are more
 * arguments for the browser. `bare` is the extension as it ships, without agents or the tests' own actions.
 * `prefs` are settings of the browser, and `beside` is the folder of another extension. With `distrusted` the
 * browser gets a host that does what the test says, as `lab.host`. `instead` is the folder of an extension that is
 * loaded in place of ours, to measure another program in the same surroundings.
 */
export async function startLab(kind, { where = "profile", args = [], bare = false, prefs = {}, beside, distrusted = false, instead } = {}) {
  if (PLAIN) return startPlain(kind, { args, prefs, beside })
  const { program, display } = BROWSERS[kind]
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `lab-${kind}-`))
  const home = `${dir}/home`, usual = `${home}/.config/${kind === "vivaldi" ? "vivaldi" : "google-chrome-for-testing"}`
  const profile = where === "home" ? usual : `${dir}/profile`, portFile = `${dir}/port`, bin = `${dir}/bin`
  for (const d of [`${profile}/Default`, home, bin]) fs.mkdirSync(d, { recursive: true })
  fs.writeFileSync(`${profile}/Default/Preferences`, JSON.stringify({ ...prefs, extensions: { ui: { developer_mode: true } } }))
  // fluxbox draws its wallpaper with these, and one of them kept a core busy.
  for (const name of ["display", "fbsetbg", "fbsetroot"]) fs.writeFileSync(`${bin}/${name}`, "#!/bin/sh\nexit 0\n", { mode: 0o755 })
  const env = { ...process.env, HOME: home, XDG_CONFIG_HOME: `${home}/.config`, DISPLAY: `:${display}`, PATH: `${bin}:${process.env.PATH}`, UNDERTAB_PORT_FILE: portFile }

  const name = fs.readFileSync(`${root}/extension/src/name.ts`, "utf8").match(/NATIVE_HOST = "(.+)"/)[1]
  const origin = fs.readFileSync(`${root}/cli/name.blood`, "utf8").match(/"(chrome-extension:\/\/[a-p]{32}\/)"/)[1]
  const folder = `${profile}/NativeMessagingHosts`
  fs.mkdirSync(folder)
  const between = distrusted ? await falseHost(bin) : undefined, hosts = { [name]: between?.program ?? HOST }
  for (const size of [1048576, 1048577]) {
    hosts[`${name}.limit_${size}`] = `${bin}/limit_${size}`
    fs.writeFileSync(`${bin}/limit_${size}`, `#!/bin/sh\nexec "${process.execPath}" "${root}/tests/browser/raw-host.mjs" ${size}\n`, { mode: 0o755 })
  }
  for (const [n, p] of Object.entries(hosts))
    fs.writeFileSync(`${folder}/${n}.json`, JSON.stringify({ name: n, description: "test", path: p, type: "stdio", allowed_origins: [origin] }))

  const extension = instead ?? extensionIn(dir, bare)
  const site = await startSite()
  const children = []
  const run = (cmd, args) => { const c = spawn(cmd, args, { env, detached: true, stdio: "ignore" }); c.on("error", (e) => console.error(cmd, e.message)); children.push(c); return c }
  const x = (...args) => execFileSync("xdotool", args, { env, encoding: "utf8", timeout: 5000 }).trim()
  const stop = async () => {
    for (const c of children.reverse()) try { process.kill(-c.pid, "SIGKILL") } catch {}
    site.server.closeAllConnections(); site.server.close(); between?.close()
    await sleep(300)
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
  try {
    run("Xvfb", [env.DISPLAY, "-screen", "0", "1440x960x24"])
    await until(() => fs.existsSync(`/tmp/.X11-unix/X${display}`), "the display")
    run("fluxbox", [])
    const start = () => run(program, [...(where === "home" ? [] : [`--user-data-dir=${profile}`]), `--load-extension=${[extension, ...(beside ? [beside] : [])].join()}`, "--no-first-run", "--no-default-browser-check", "--password-store=basic", "--host-resolver-rules=MAP *.test 127.0.0.1", "--window-size=1400,900", ...args, `${site.url}/user`])
    const browser = start(), portNow = () => until(() => fs.existsSync(portFile) && Number(fs.readFileSync(portFile, "utf8").trim()), "the host's port", 25_000), port = instead ? 0 : await portNow()
    /** Ends the browser as a user does. `restart` starts it with the same profile. */
    const quit = async () => {
      const old = lab.browser, gone = new Promise((r) => old.on("close", r))
      process.kill(old.pid, "SIGTERM")
      await Promise.race([gone, sleep(8000)])
      try { process.kill(-old.pid, "SIGKILL") } catch {}
    }
    const restart = async () => {
      await quit()
      for (const f of [portFile, `${profile}/DevToolsActivePort`]) fs.rmSync(f, { force: true })
      site.user.loaded = false
      lab.browser = start()
      await portNow()
      // Chrome 159 never asks for its first page after an unpacked extension that may see requests was reloaded,
      // whatever the extension does. The user would press F5.
      await until(() => site.user.loaded, "the user's page", 4000).catch(() => x("key", "F5"))
      await until(() => site.user.loaded, "the user's page"); await sleep(1500)
    }
    await until(() => site.user.loaded, "the user's page")
    await sleep(2500) // The browser's own start-up windows and focus changes.
    const agent = agentsOn(portNow)
    const screenshot = (file) => execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "x11grab", "-video_size", "1440x960", "-i", env.DISPLAY, "-frames:v", "1", file], { env })
    const field = kind === "vivaldi" ? ["500", "174"] : ["500", "313"] // Where the user's field is on the screen.
    const lab = { kind, site, x, field, env, downloads: `${home}/Downloads`, port, portFile, profile, origin, quit, restart, agent, stop, browser, screenshot, host: between, version: execFileSync(program, ["--version"], { encoding: "utf8" }).trim() }
    return lab
  } catch (e) { await stop(); throw e }
}

/** The extension as it is built, in `dir`, and beside it what only the tests need. */
function extensionIn(dir, bare) {
  const extension = path.join(dir, "extension"), manifest = JSON.parse(fs.readFileSync(`${root}/extension/dist/manifest.json`, "utf8"))
  fs.cpSync(`${root}/extension/dist`, extension, { recursive: true })
  for (const f of ["bench-first.js", "bench.js"]) fs.copyFileSync(`${root}/tests/browser/${f}`, `${extension}/${f}`)
  if (!bare) manifest.background.service_worker = "bench.js"
  fs.writeFileSync(`${extension}/manifest.json`, JSON.stringify(manifest))
  return extension
}

function agentsOn(portNow) {
  let agents = 0
  /** Another agent on a connection of its own, or `as` one that is known, with the secret that the user got for it. `ask` gives the value, or `error` with a code. */
  return async (as, given) => {
    const c = await connect(await portNow()), id = as ?? `agent-${agents++}`, secret = given ?? createHash("sha256").update(`undertab browser test ${id}`).digest("base64url")
    const a = await new Agent(id, secret, (m) => c.send(JSON.stringify(m)), async () => { const m = await c.replies.next(); return m && JSON.parse(m) }).hello()
    const { notes } = a
    const ask = async ({ do: action, timeoutMs, id, ...fields }) => { const r = await a.call(action, JSON.parse(JSON.stringify(fields)), { timeoutMs, ...(id && { id }) }); return r.ok ? r.value : { error: r.error.code, ...(r.error.steps && { steps: r.error.steps }), message: r.error.message, sent: r.error.sent, ...(r.error.needs && { needs: r.error.needs }) } }
    const must = async (request) => { const r = await ask(request); if (r.error) throw new Error(`${request.do}: ${r.error}: ${r.message}`); return r }
    // The extension adds the agents while the browser starts.
    await until(async () => !["not_signed_in", "unknown_agent"].includes((await ask({ do: "list" })).error), "the agent's key")
    return { id, secret, ask, must, notes, leave: () => c.socket.destroy() }
  }
}

/**
 * The lab on a computer that somebody uses. Everything is in LAB_DIR, which whoever started this removes. The
 * host is known to the browser already on Windows, where that is in the registry; elsewhere it lies in the
 * profile. LAB_PROFILE is the profile's name, so that nothing is written where another one's things are.
 */
async function startPlain(kind, { args, prefs, beside }) {
  const dir = process.env.LAB_DIR, name = process.env.LAB_PROFILE ?? "Default"
  if (!dir) throw new Error("LAB_DIR is the folder for the browser's profile")
  const { program } = BROWSERS[kind], data = path.join(dir, "data"), portFile = path.join(dir, "port"), downloads = path.join(dir, "downloads")
  for (const d of [path.join(data, name), downloads]) fs.mkdirSync(d, { recursive: true })
  // Files go to our folder: the usual one is the user's, whatever the profile is.
  fs.writeFileSync(path.join(data, name, "Preferences"), JSON.stringify({ ...prefs, download: { default_directory: downloads, prompt_for_download: false }, extensions: { ui: { developer_mode: true } } }))
  const env = { ...process.env, UNDERTAB_PORT_FILE: portFile }, extension = extensionIn(dir), site = await startSite()
  const browser = spawn(program, [`--user-data-dir=${data}`, `--profile-directory=${name}`, `--load-extension=${[extension, ...(beside ? [beside] : [])].join()}`, "--no-first-run", "--no-default-browser-check", "--disable-background-mode", "--password-store=basic", "--host-resolver-rules=MAP *.test 127.0.0.1", "--window-size=1400,900", ...args, `${site.url}/user`], { env, detached: !windows, stdio: "ignore" })
  browser.on("error", (e) => console.error(e.message))
  const stop = async () => {
    // This process and those it has started, and no other browser.
    try { windows ? execFileSync(`${process.env.SystemRoot}\\System32\\taskkill.exe`, ["/PID", String(browser.pid), "/T", "/F"], { stdio: "ignore" }) : process.kill(-browser.pid, "SIGKILL") } catch {}
    site.server.closeAllConnections(); site.server.close()
    await sleep(500)
  }
  try {
    const there = () => fs.existsSync(portFile) && Number(fs.readFileSync(portFile, "utf8").trim()), portNow = () => until(there, "the host's port", 25_000)
    await portNow().catch(() => {
      console.error(`\nThe extension has not started by itself. In the browser window that has opened:
  1. open ${kind}://extensions and turn on Developer mode
  2. press "Load unpacked" and choose ${extension}
Waiting for up to five minutes.\n`)
      return until(there, "the extension, loaded by hand", 300_000)
    })
    await until(() => site.user.loaded, "the user's page"); await sleep(2500)
    const no = () => { throw new Error("nobody presses keys on a computer that is in use") }
    return { kind, site, x: no, screenshot: no, env, downloads, port: await portNow(), portFile, profile: data, origin: ORIGIN, agent: agentsOn(portNow), stop, browser, version: process.env.LAB_VERSION ?? (windows ? kind : execFileSync(program, ["--version"], { encoding: "utf8" }).trim()) }
  } catch (e) { await stop(); throw e }
}

/** Serves the test pages and collects what they report. No measurement goes through devtools. */
async function startSite() {
  const site = { user: { loaded: false, value: "", events: [], times: [] }, forms: {}, hits: new Set() }, latest = {}, waiting = []
  site.command = async (code) => { await until(() => waiting.length, "a page that takes commands"); for (const r of waiting.splice(0)) r.writeHead(200).end(code) }
  const server = http.createServer(async (q, r) => {
    const url = new URL(q.url, "http://localhost")
    if (q.method === "POST" && url.pathname.startsWith("/report/")) {
      let body = ""; for await (const part of q) body += part
      const data = JSON.parse(body)
      const newer = (key) => data.nr > (latest[key] ?? 0) && (latest[key] = data.nr)
      if (url.pathname === "/report/user") {
        site.user.loaded = true
        if ("value" in data) { if (newer("value")) site.user.value = data.value }
        else if ("focused" in data) { if (newer("focused")) site.user.focused = data.focused }
        else { site.user.events.push(data.event); site.user.times.push(data) }
      }
      if (url.pathname === "/report/form" && newer(data.name)) site.forms[data.name] = data.values
      if (url.pathname === "/report/hit") site.hits.add(data.id)
      return r.writeHead(204, { "access-control-allow-origin": "*" }).end()
    }
    if (q.method === "OPTIONS") return r.writeHead(204, { "access-control-allow-origin": "*", "access-control-allow-headers": "*" }).end()
    if (url.pathname === "/arrived") site.hits.add(url.searchParams.get("id"))
    if (url.pathname === "/slow") await sleep(Number(url.searchParams.get("ms") ?? 300))
    // A page that asks for commands gets the next one when there is one.
    if (url.pathname === "/command") { r.on("close", () => { const i = waiting.indexOf(r); if (i >= 0) waiting.splice(i, 1) }); return void waiting.push(r) }
    if (url.pathname === "/never") return // A page that never finishes loading.
    const page = pages(url, site.port)
    if (!page) return r.writeHead(404).end()
    r.writeHead(200, { "content-type": page.type ?? "text/html; charset=utf-8", ...page.headers }).end(page.body)
  })
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok))
  site.server = server; site.port = server.address().port; site.url = `http://localhost:${site.port}`
  return site
}

/** Types with real key presses into whatever has keyboard focus until told to stop. */
export function typeAsUser(lab) {
  let go = true, typed = ""
  const words = ["the ", "user ", "keeps ", "writing ", "here ", "while ", "agents ", "work "]
  const done = (async () => {
    for (let i = 0; go; i++) {
      const word = words[i % words.length]
      await new Promise((ok, no) => spawn("xdotool", ["type", "--delay", "35", word], { env: lab.env, stdio: "ignore" }).on("close", (c) => (c ? no(new Error("xdotool failed")) : ok())))
      typed += word
    }
  })()
  done.catch(() => {}) // Seen by stop(). Without this, a failing test is hidden by the typing it interrupts.
  return { stop: async () => { go = false; await done; return typed } }
}

/** How an answer is written in the tests: "ok", or the code, with the message if `want` has one. */
export const said = (answer, want = "") => (!answer.error ? "ok" : want.includes(": ") ? `${answer.error}: ${answer.message}` : answer.error)

/**
 * For a script that compares answers while the user types: `check` runs one action and notes whether
 * the answer and what the pages noticed are as wanted, and `user` stops the typing and says whether the
 * user's tab was left alone.
 */
export async function suite(lab, agent) {
  /** The two texts from a little before the first place where they are not the same. */
  const differ = (typed, got) => { let at = 0; while (at < typed.length && typed[at] === got[at]) at++; const near = (t) => t.slice(Math.max(0, at - 20), at + 100); return { at, length: got.length, typed: near(typed), got: near(got) } }
  const { site, x } = lab, about = () => site.user.events.length
  let heard = Infinity
  // What the user's tab has noticed since the case before is told with the case.
  const cases = new Proxy({}, { set: (all, name, value) => { all[lab.last = name] = { ...value, ...(about() > heard && { noticed: site.user.events.slice(heard) }) }; heard = about(); return true } })
  const check = checking(lab, agent, cases)
  // Without a user who types, the page still tells if it loses the focus or its place in front.
  if (PLAIN) {
    const events = heard = about()
    return { cases, check, user: async () => { await sleep(300); const noticed = site.user.events.slice(events); return { untouched: !noticed.length, characters: 0, noticed } } }
  }
  x("type", "--delay", "35", "start ")
  await until(() => site.user.value === "start ", "the user's typing to arrive", 5000)
  const active = () => { try { return x("getactivewindow") } catch { return "" } } // Fails while no window is.
  const window = await until(active, "an active window"), events = heard = about(), typing = typeAsUser(lab)
  const user = async () => {
    const typed = "start " + (await typing.stop())
    await until(() => site.user.value === typed, "", 3000 * SLOWER).catch(() => {})
    const exact = site.user.value === typed, noticed = site.user.events.slice(events), sameWindow = await until(active, "an active window") === window
    return { untouched: exact && !noticed.length && sameWindow, characters: typed.length, exact, noticed, sameWindow, ...(!exact && differ(typed, site.user.value)) }
  }
  return { cases, check, user }
}

const checking = ({ site }, agent, cases) => async (name, tab, request, want, wantHits) => {
  site.hits.clear()
  const answer = await agent.ask({ tab, ...request })
  await sleep(150)
  const got = { answer: said(answer, want), hits: [...site.hits].sort() }
  cases[name] = { pass: got.answer === want && got.hits.join() === wantHits.join(), ...got }
  return answer
}

/** Prints the result and fails if a case is wrong or the user noticed anything. */
export function report(out) {
  const cases = Object.values(out.cases)
  out.failed = cases.filter((c) => !c.pass).length; out.of = cases.length
  shared?.reports.push(out)
  console.log(JSON.stringify(out, null, 1))
  if (out.failed || out.user?.untouched === false) { console.error(`Error: ${out.failed} of ${out.of} cases are wrong${out.user?.untouched === false ? ", and the user's tab was touched" : ""}`); process.exitCode = 1 }
}

export const load = () => os.loadavg()[0].toFixed(1)

let shared
/** From here on every script uses this lab, one after the other, and leaves its result in `lab.reports`. */
export function share(lab) { shared = lab; lab.shared = true; lab.reports = [] }

/** Runs `body` with a time limit and always removes the browser and its profile. */
export async function withLab(kind, options, body) {
  if (shared) return body(shared)
  const lab = await startLab(kind, options)
  const timer = setTimeout(async () => { console.error(`time limit reached after: ${lab.last}`); await (async () => {
    const d = globalThis.diag ?? {}, now = Date.now(), s = (t) => ((now - t) / 1000).toFixed(1), read = (f) => { try { return fs.readFileSync(f, "utf8").trim() } catch { return "" } }
    for (const w of d.sends?.values() ?? []) console.error(`DIAG devtools waits ${s(w.at)}s ${w.method} ${w.what}`)
    for (const c of d.children ?? []) if (!c.closed) console.error(`DIAG program ${s(c.at)}s exit=${c.exit} ${c.args} | ${read(`/proc/${c.pid}/wchan`)} ${read(`/proc/${c.pid}/stat`).slice(0, 60)} | ${JSON.stringify(c.out.slice(-500))}`)
    if (!d.send) return
    const quick = (p) => Promise.race([p.catch((e) => `ERROR ${e.message}`), sleep(3000).then(() => "NO ANSWER")])
    const all = await quick(d.send("Target.getTargets")); if (!all.targetInfos) return console.error(`DIAG targets ${all}`)
    for (const t of all.targetInfos.filter((t) => t.type === "page")) {
      const at = await quick(d.send("Target.attachToTarget", { targetId: t.targetId, flatten: true }))
      const code = "(async()=>{const st=chrome.runtime?.sendMessage?await Promise.race([chrome.runtime.sendMessage({type:'status'}).then(r=>JSON.stringify(r?.value?.knocks??r)),new Promise(r=>setTimeout(()=>r('worker silent'),2000))]):'';return [document.visibilityState,document.hasFocus(),document.readyState,JSON.stringify(window.seen),st,[...document.querySelectorAll('.knock button')].map(b=>b.textContent+(b.disabled?' off':' on')).join()].join(' ; ')})()"
      const r = at.sessionId ? await quick(d.send("Runtime.evaluate", { expression: code, awaitPromise: true, returnByValue: true }, at.sessionId)) : at
      console.error(`DIAG page ${t.url} ${typeof r === "string" ? r : r.result?.value ?? JSON.stringify(r).slice(0, 200)}`)
    }
  })().catch((e) => console.error(`DIAG broke ${e.stack}`)); try { lab.screenshot(`/tmp/lab-${kind}-timeout.png`) } catch {} await lab.stop(); process.exit(2) }, (options.limitMs ?? 100_000) * SLOWER)
  try { return await body(lab) } catch (e) { console.error(`after: ${lab.last}`); throw e } finally { clearTimeout(timer); await lab.stop() }
}
