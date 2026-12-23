// One throwaway browser on its own virtual display: test site, host registration, agents, typing user.
import { execFileSync, spawn } from "node:child_process"
import { createHash } from "node:crypto"
import fs from "node:fs"
import http from "node:http"
import os from "node:os"
import path from "node:path"
import { Agent } from "../client.mjs"
import { connect } from "../host.mjs"
import { pages } from "./pages.mjs"

const root = path.resolve(import.meta.dirname, "../..")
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
 * default one inside a temporary home folder. The host is registered in the same folder.
 */
export async function startLab(kind, { where = "profile" } = {}) {
  const { program, display } = BROWSERS[kind]
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `lab-${kind}-`))
  const home = `${dir}/home`, usual = `${home}/.config/${kind === "vivaldi" ? "vivaldi" : "google-chrome-for-testing"}`
  const profile = where === "home" ? usual : `${dir}/profile`, portFile = `${dir}/port`, bin = `${dir}/bin`
  for (const d of [`${profile}/Default`, home, bin]) fs.mkdirSync(d, { recursive: true })
  fs.writeFileSync(`${profile}/Default/Preferences`, JSON.stringify({ extensions: { ui: { developer_mode: true } } }))
  // fluxbox draws its wallpaper with these, and one of them kept a core busy.
  for (const name of ["display", "fbsetbg", "fbsetroot"]) fs.writeFileSync(`${bin}/${name}`, "#!/bin/sh\nexit 0\n", { mode: 0o755 })
  const env = { ...process.env, HOME: home, XDG_CONFIG_HOME: `${home}/.config`, DISPLAY: `:${display}`, PATH: `${bin}:${process.env.PATH}`, UNDERTAB_PORT_FILE: portFile }

  const name = fs.readFileSync(`${root}/extension/src/name.ts`, "utf8").match(/NATIVE_HOST = "(.+)"/)[1]
  const origin = fs.readFileSync(`${root}/cli/name.blood`, "utf8").match(/"(chrome-extension:\/\/[a-p]{32}\/)"/)[1]
  const folder = `${profile}/NativeMessagingHosts`
  fs.mkdirSync(folder)
  const hosts = { [name]: `${root}/build/undertab` }
  for (const size of [1048576, 1048577]) {
    hosts[`${name}.limit_${size}`] = `${bin}/limit_${size}`
    fs.writeFileSync(`${bin}/limit_${size}`, `#!/bin/sh\nexec "${process.execPath}" "${root}/tests/browser/raw-host.mjs" ${size}\n`, { mode: 0o755 })
  }
  for (const [n, p] of Object.entries(hosts))
    fs.writeFileSync(`${folder}/${n}.json`, JSON.stringify({ name: n, description: "test", path: p, type: "stdio", allowed_origins: [origin] }))

  // The extension as it is built, and beside it what only the tests need.
  const extension = `${dir}/extension`, manifest = JSON.parse(fs.readFileSync(`${root}/extension/dist/manifest.json`, "utf8"))
  fs.cpSync(`${root}/extension/dist`, extension, { recursive: true })
  fs.copyFileSync(`${root}/tests/browser/bench.js`, `${extension}/bench.js`)
  manifest.background.service_worker = "bench.js"
  fs.writeFileSync(`${extension}/manifest.json`, JSON.stringify(manifest))

  const site = await startSite()
  const children = []
  const run = (cmd, args) => { const c = spawn(cmd, args, { env, detached: true, stdio: "ignore" }); c.on("error", (e) => console.error(cmd, e.message)); children.push(c); return c }
  const x = (...args) => execFileSync("xdotool", args, { env, encoding: "utf8", timeout: 5000 }).trim()
  const stop = async () => {
    for (const c of children.reverse()) try { process.kill(-c.pid, "SIGKILL") } catch {}
    site.server.closeAllConnections(); site.server.close()
    await sleep(300)
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
  try {
    run("Xvfb", [env.DISPLAY, "-screen", "0", "1440x960x24"])
    await until(() => fs.existsSync(`/tmp/.X11-unix/X${display}`), "the display")
    run("fluxbox", [])
    const browser = run(program, [...(where === "home" ? [] : [`--user-data-dir=${profile}`]), `--load-extension=${extension}`, "--no-first-run", "--no-default-browser-check", "--password-store=basic", "--host-resolver-rules=MAP *.test 127.0.0.1", "--window-size=1400,900", `${site.url}/user`])
    const port = Number(await until(() => fs.existsSync(portFile) && fs.readFileSync(portFile, "utf8").trim(), "the host's port", 25_000))
    await until(() => site.user.loaded, "the user's page")
    await sleep(2500) // The browser's own start-up windows and focus changes.
    let agents = 0
    /** Another agent on a connection of its own. `ask` gives the value, or `error` with a code. */
    const agent = async () => {
      const c = await connect(port), id = `agent-${agents++}`, secret = createHash("sha256").update(`undertab browser test ${id}`).digest("base64url")
      const a = await new Agent(id, secret, (m) => c.send(JSON.stringify(m)), async () => { const m = await c.replies.next(); return m && JSON.parse(m) }).hello()
      const ask = async ({ do: action, timeoutMs, ...fields }) => { const r = await a.call(action, JSON.parse(JSON.stringify(fields)), { timeoutMs }); return r.ok ? r.value : { error: r.error.code, message: r.error.message } }
      const must = async (request) => { const r = await ask(request); if (r.error) throw new Error(`${request.do}: ${r.error}: ${r.message}`); return r }
      // The extension adds the agents while the browser starts.
      await until(async () => (await ask({ do: "list" })).error !== "not_signed_in", "the agent's key")
      return { id, secret, ask, must }
    }
    const screenshot = (file) => execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "x11grab", "-video_size", "1440x960", "-i", env.DISPLAY, "-frames:v", "1", file], { env })
    return { kind, site, x, env, port, portFile, agent, stop, browser, screenshot, version: execFileSync(program, ["--version"], { encoding: "utf8" }).trim() }
  } catch (e) { await stop(); throw e }
}

/** Serves the test pages and collects what they report. No measurement goes through devtools. */
async function startSite() {
  const site = { user: { loaded: false, value: "", events: [] }, forms: {}, hits: new Set() }, latest = {}
  const server = http.createServer(async (q, r) => {
    const url = new URL(q.url, "http://localhost")
    if (q.method === "POST") {
      let body = ""; for await (const part of q) body += part
      const data = JSON.parse(body)
      const newer = (key) => data.nr > (latest[key] ?? 0) && (latest[key] = data.nr)
      if (url.pathname === "/report/user") {
        site.user.loaded = true
        if ("value" in data) { if (newer("value")) site.user.value = data.value }
        else if ("focused" in data) { if (newer("focused")) site.user.focused = data.focused }
        else site.user.events.push(data.event)
      }
      if (url.pathname === "/report/form" && newer(data.name)) site.forms[data.name] = data.values
      if (url.pathname === "/report/hit") site.hits.add(data.id)
      return r.writeHead(204, { "access-control-allow-origin": "*" }).end()
    }
    if (q.method === "OPTIONS") return r.writeHead(204, { "access-control-allow-origin": "*", "access-control-allow-headers": "*" }).end()
    if (url.pathname === "/arrived") site.hits.add(url.searchParams.get("id"))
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
  return { stop: async () => { go = false; await done; return typed } }
}

export const load = () => os.loadavg()[0].toFixed(1)

/** Runs `body` with a time limit and always removes the browser and its profile. */
export async function withLab(kind, options, body) {
  const lab = await startLab(kind, options)
  const timer = setTimeout(async () => { console.error("time limit reached"); try { lab.screenshot(`/tmp/lab-${kind}-timeout.png`) } catch {} await lab.stop(); process.exit(2) }, 100_000)
  try { return await body(lab) } finally { clearTimeout(timer); await lab.stop() }
}
