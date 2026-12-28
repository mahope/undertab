// Shared helpers: `undertab mcp` as a client starts it, spoken to in raw JSON-RPC.
import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { printed } from "./cli.mjs"
import { HOST, track } from "./host.mjs"

export const MODERN = "2026-07-28", LEGACY = ["2025-11-25", "2025-06-18"], VERSIONS = [MODERN, ...LEGACY]
export const meta = (more = {}) => ({ "io.modelcontextprotocol/protocolVersion": MODERN, "io.modelcontextprotocol/clientCapabilities": {}, ...more })

/** The surroundings of the program, with nothing of the real user's. */
export const envOf = ({ dir, env }) => ({ PATH: process.env.PATH, HOME: dir, ...env })

/** Starts the server for the browser `b`. Every line it writes must be a message. */
export function startServer(b, { args = ["mcp"], env = {}, version = MODERN } = {}) {
  const child = track(spawn(HOST, args, { env: { ...envOf(b), ...env }, stdio: ["pipe", "pipe", "pipe"] }))
  const lines = [], notes = [], stray = [], waiting = new Map()
  let rest = "", err = "", ids = 0
  child.stdin.on("error", () => {})
  child.stderr.setEncoding("utf8").on("data", (d) => (err += d))
  child.stdout.setEncoding("utf8").on("data", (d) => {
    const parts = (rest + d).split("\n")
    rest = parts.pop()
    for (const line of parts) {
      printed.push(line)
      const m = JSON.parse(line)
      assert.equal(m.jsonrpc, "2.0")
      lines.push(line)
      if (m.id === undefined) (m.method ? notes : stray).push(m)
      else { assert.ok(waiting.has(m.id), `nobody waits for ${line.slice(0, 200)}`); waiting.get(m.id)(m); waiting.delete(m.id) }
    }
  })
  const exit = new Promise((r) => child.on("close", (code) => { printed.push(err, rest); r({ code, err, rest }) }))
  const s = {
    child, exit, lines, notes, stray,
    raw: (text) => child.stdin.write(text),
    /** Sends `text` as it is, and gives the answer to `id`. */
    askRaw(id, text) { const answer = new Promise((r) => waiting.set(id, r)); child.stdin.write(`${text}\n`); return answer },
    /** The whole answer. `id` is returned on the promise, for cancelling. */
    ask(method, params = {}, id = ++ids) {
      const answer = new Promise((r) => waiting.set(id, r))
      const own = version === MODERN ? { ...params, _meta: { ...meta(), ...params._meta } } : params
      child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params: own })}\n`)
      return Object.assign(answer, { id })
    },
    tell: (method, params) => child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method, params })}\n`),
    call: (name, args = {}, more = {}) => s.ask("tools/call", { name, arguments: args, ...more }),
    /** Comes when the server has read all it was sent before: the blank line is more than a pipe has room for. */
    read: () => new Promise((r) => child.stdin.write(`${" ".repeat(4_000_000)}\n`, r)),
    stop: async () => { child.stdin.end(); return exit },
  }
  if (version !== MODERN) s.ready = s.ask("initialize", { protocolVersion: version, capabilities: {}, clientInfo: { name: "test", version: "1" } }).then((m) => { s.tell("notifications/initialized"); return m })
  return s
}

/** The text of a tool's result, split into our own words and a page's. */
export function words(result) {
  const text = result.content.filter((c) => c.type === "text").map((c) => c.text).join("\n"), lines = text.trimEnd().split("\n")
  return { text, ours: lines.filter((l) => !l.startsWith("| ")).join("\n"), page: lines.filter((l) => l.startsWith("| ")).join("\n"), code: /^error: ([a-z_]+)$/m.exec(lines[0])?.[1] }
}
export async function until(what, ms = 10_000) {
  for (const end = Date.now() + ms; !what(); ) { assert.ok(Date.now() < end, `never came: ${what}`); await new Promise((r) => setTimeout(r, 10)) }
}
