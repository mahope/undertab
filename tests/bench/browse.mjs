// OpenCode Browse in the lab, in place of ours: the published extension and program, paired as its own benchmark does.
//   BROWSE_PROGRAM=/path/to/browse BROWSE_EXTENSION=/path/to/unpacked/extension
import { spawn, spawnSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { until } from "../browser/lab.mjs"
import { mcpClient } from "../browser/program.mjs"

export const PROGRAM = process.env.BROWSE_PROGRAM, EXTENSION = process.env.BROWSE_EXTENSION
/** Port 0 would tell pages that the browser is driven, which no user's is. */
export const DEBUG_PORT = 9481
const PORT = 19_731

/** Asks the browser itself. `into` is a part of the address of what to run the code in. */
export async function devtools(into, code) {
  const list = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`, { signal: AbortSignal.timeout(3000) })).json(), target = list.find((t) => t.url.includes(into))
  if (!target) return undefined
  const socket = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((ok, no) => { socket.onopen = ok; socket.onerror = () => no(new Error("no answer from the browser")) })
  try {
    return await new Promise((ok) => {
      socket.onmessage = ({ data }) => ok(JSON.parse(data).result?.result?.value)
      socket.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression: code, awaitPromise: true, returnByValue: true } }))
    })
  } finally { socket.close() }
}

/** `hand`: types and moves as a person would, which is how it comes. `tools`: "plain" or "execute". */
export async function startBrowse(lab, { hand, tools }) {
  const pages = async () => (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json()
  // The extension opens a page of its own the first time. That page can set what its settings page sets.
  const first = await until(async () => (await pages()).find((t) => t.url.includes("onboarding.html")), "the first page of the extension")
  const home = path.join(path.dirname(lab.portFile), "browse")
  fs.mkdirSync(home, { recursive: true })
  const env = { PATH: process.env.PATH, HOME: home, OPENCODE_BROWSER_HOME: home, OPENCODE_BROWSER_PORT: String(PORT), OPENCODE_BROWSER_UPDATE_CHECK: "0", OPENCODE_BROWSER_AUTO_UPDATE: "off", OPENCODE_BROWSER_HUMAN_INPUT: hand ? "on" : "off", OPENCODE_BROWSER_TOOLS: tools, OPENCODE_BROWSER_EXTENSION_ORIGINS: /^chrome-extension:\/\/[a-p]+/.exec(first.url)[0] }
  const relay = spawn(PROGRAM, ["serve"], { env, stdio: "ignore" })
  await until(async () => fetch(`http://127.0.0.1:${PORT}/version`).then((r) => r.ok, () => false), "the relay")
  const said = spawnSync(PROGRAM, ["pair", "--wait-seconds", "1"], { env, encoding: "utf8" }), code = /([0-9A-Z]{4}-[0-9A-Z]{4})/.exec(`${said.stdout}${said.stderr}`)?.[1]
  if (!code) throw new Error(`no code to pair with: ${said.stdout}${said.stderr}`)
  await until(async () => devtools("onboarding.html", `chrome.storage.local.set(${JSON.stringify({ agentRelayAddress: `127.0.0.1:${PORT}`, agentRelayPairingCode: code, browserName: "lab" })}).then(() => 1)`).catch(() => 0), "the first page of the extension")
  const token = fs.readFileSync(path.join(home, "relay-token"), "utf8").trim()
  await until(async () => (await (await fetch(`http://127.0.0.1:${PORT}/extension/status`, { headers: { authorization: `Bearer ${token}` } })).json()).connected, "the pairing")
  const user = (await pages()).find((t) => t.url.endsWith("/user"))
  await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/close/${first.id}`)
  await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/activate/${user.id}`)
  const child = spawn(PROGRAM, ["mcp"], { env, stdio: ["pipe", "pipe", "pipe"] }), ask = await mcpClient(child)
  const tool = async (name, args) => {
    const m = await ask("tools/call", { name, arguments: args })
    if (!m.result) throw new Error(`${name}: ${JSON.stringify(m.error)}`)
    return { text: m.result.content.map((c) => c.text ?? "").join("\n"), error: m.result.isError }
  }
  return { tool, about: async () => (await ask("tools/list", {})).result, processes: [relay.pid, child.pid], stop: () => { child.kill(); relay.kill() } }
}
